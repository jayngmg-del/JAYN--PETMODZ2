import LZ4 from 'lz4js';
import { parseBundle, readStream, spliceStream, rebuildBundle } from './unityfs.js';
import { makeZip } from './zip.js';

if (!globalThis.LZ4) globalThis.LZ4 = LZ4;

export const PROCESS_STEPS = [
  { id: 'target', label: 'Ambil bundle skin target' },
  { id: 'donor', label: 'Ambil bundle skin pengganti' },
  { id: 'parse', label: 'Baca struktur UnityFS' },
  { id: 'splice', label: 'Tukar data texture' },
  { id: 'rebuild', label: 'Tulis ulang bundle' },
  { id: 'verify', label: 'Verifikasi hasil' },
  { id: 'zip', label: 'Buat file ZIP' },
];

async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Gagal mengunduh aset (${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

function resNodeOf(bundle, nodePath) {
  if (nodePath) {
    const found = bundle.nodes.find((n) => n.path === nodePath || n.path.endsWith(nodePath));
    if (found) return found;
  }
  const fallback = bundle.nodes.find((n) => n.path.toLowerCase().endsWith('.ress'));
  if (!fallback) throw new Error('Node texture (.resS) tidak ditemukan');
  return fallback;
}

async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function compatibility(target, donor) {
  if (!target || !donor) return { ok: false, reason: 'missing' };
  if (target.size !== donor.size) {
    return {
      ok: false,
      reason: 'size',
      detail: `Ukuran data texture beda (${target.size} vs ${donor.size} byte)`,
    };
  }
  if (target.w !== donor.w || target.h !== donor.h) {
    return { ok: false, reason: 'dims', detail: `Dimensi beda (${target.w}×${target.h} vs ${donor.w}×${donor.h})` };
  }
  return { ok: true };
}

export async function processSwap({ targetPet, targetSkin, donorPet, donorSkin, onProgress }) {
  const report = { checks: [] };
  const step = (id, pct) => onProgress && onProgress(id, pct);

  const compat = compatibility(targetSkin, donorSkin);
  if (!compat.ok) throw new Error(compat.detail || 'Skin tidak kompatibel');

  step('target', 8);
  const targetBytes = await fetchBytes(targetPet.bundle);

  step('donor', 20);
  const sameBundle = donorPet.id === targetPet.id;
  const donorBytes = sameBundle ? targetBytes : await fetchBytes(donorPet.bundle);

  step('parse', 34);
  const targetBundle = parseBundle(targetBytes);
  const donorBundle = sameBundle ? targetBundle : parseBundle(donorBytes);
  const targetNode = resNodeOf(targetBundle, targetSkin.node);
  const donorNode = resNodeOf(donorBundle, donorSkin.node);

  const targetAbs = targetNode.offset + targetSkin.offset;
  const donorAbs = donorNode.offset + donorSkin.offset;
  const payload = readStream(donorBundle, donorAbs, donorSkin.size);
  if (payload.length !== targetSkin.size) throw new Error('Data texture pengganti tidak utuh');

  step('splice', 50);
  const originalStream = targetBundle.data.slice();
  spliceStream(targetBundle, targetAbs, payload);

  step('rebuild', 64);
  const rebuilt = rebuildBundle(targetBundle, [[targetAbs, targetAbs + payload.length]]);

  step('verify', 80);
  const check = parseBundle(rebuilt);
  const outNode = resNodeOf(check, targetSkin.node);
  const outAbs = outNode.offset + targetSkin.offset;
  const outPayload = readStream(check, outAbs, targetSkin.size);

  const sameNodes =
    check.nodes.length === targetBundle.nodes.length &&
    check.nodes.every((n, i) => n.path === targetBundle.nodes[i].path &&
      n.offset === targetBundle.nodes[i].offset && n.size === targetBundle.nodes[i].size);
  const sameStreamSize = check.data.length === originalStream.length;
  const samePayload = outPayload.length === payload.length &&
    outPayload.every((b, i) => b === payload[i]);

  let outsideChanged = 0;
  for (let i = 0; i < check.data.length; i += 1) {
    const inTarget = i >= targetAbs && i < targetAbs + payload.length;
    if (!inTarget && check.data[i] !== originalStream[i]) outsideChanged += 1;
  }

  report.checks = [
    { ok: sameNodes, label: 'Struktur directory & offset node utuh' },
    { ok: sameStreamSize, label: 'Ukuran stream data tidak berubah' },
    { ok: samePayload, label: 'Texture target sekarang identik dengan texture pengganti' },
    { ok: outsideChanged === 0, label: 'Tidak ada byte lain yang ikut berubah' },
  ];
  if (!report.checks.every((c) => c.ok)) {
    throw new Error('Verifikasi gagal, file tidak dibuat');
  }

  step('zip', 92);
  const hash = await sha256(rebuilt);
  const manifest = [
    'PET MOD — HASIL PROSES',
    '======================',
    '',
    `Pet target      : ${targetPet.name} (${targetPet.id})`,
    `Skin target     : ${targetSkin.slug}`,
    `Texture target  : ${targetSkin.tex} (${targetSkin.w}x${targetSkin.h}, ${targetSkin.size} byte)`,
    '',
    `Pet pengganti   : ${donorPet.name} (${donorPet.id})`,
    `Skin pengganti  : ${donorSkin.slug}`,
    `Texture sumber  : ${donorSkin.tex} (${donorSkin.w}x${donorSkin.h}, ${donorSkin.size} byte)`,
    '',
    `File bundle     : ${targetPet.bundleOriginal}`,
    `Ukuran asli     : ${targetBytes.length} byte`,
    `Ukuran hasil    : ${rebuilt.length} byte`,
    `SHA-256 hasil   : ${hash}`,
    '',
    'Status verifikasi:',
    ...report.checks.map((c) => `  [${c.ok ? 'OK' : 'GAGAL'}] ${c.label}`),
    '',
    'Cara pakai:',
    '1. Simpan file bundle di dalam ZIP ini.',
    '2. Ganti file bundle asli dengan nama yang sama di folder aset permainan',
    '   (atau di dalam paket mod yang biasa kamu pakai).',
    '3. Jangan ubah nama file — nama harus sama persis dengan aslinya.',
    '',
    `Dibuat: ${new Date().toISOString()}`,
  ].join('\n');

  const zipBytes = makeZip([
    { name: targetPet.bundleOriginal, data: rebuilt },
    { name: 'PET-MOD-INFO.txt', data: manifest },
  ]);

  Object.assign(report, {
    bundleName: targetPet.bundleOriginal,
    bundleBytes: rebuilt.length,
    originalBytes: targetBytes.length,
    zipBytes: zipBytes.length,
    sha256: hash,
    blocks: check.blocks.length,
    streamBytes: check.data.length,
    targetTexture: targetSkin.tex,
    donorTexture: donorSkin.tex,
    fileName: `PETMOD_${targetSkin.slug}_dari_${donorSkin.slug}.zip`,
  });

  step('zip', 100);
  return { zip: zipBytes, report };
}
