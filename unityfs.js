/**
 * UnityFS (AssetBundle) reader / repacker used by the PET MOD processor.
 *
 * Only the container layer is handled: header, block table, directory nodes and
 * the decompressed data stream. Texture payloads live inside the `.resS` node,
 * so a skin swap is a byte splice at a known offset. Modified blocks are stored
 * uncompressed (block flag 0) which keeps the whole file spec-valid without
 * needing an LZ4 encoder in the browser.
 */

const HEADER_FLAG_BLOCKS_INFO_AT_END = 0x80;
const HEADER_FLAG_ENCRYPTED = 0x200;
const COMP_NONE = 0;
const COMP_LZMA = 1;
const COMP_LZ4 = 2;
const COMP_LZ4HC = 3;

function lz4Decompress(src, size) {
  // lz4js is loaded as a global by the caller (window.LZ4 / globalThis.LZ4)
  const LZ4 = globalThis.LZ4;
  if (!LZ4 || typeof LZ4.decompressBlock !== 'function') {
    throw new Error('LZ4 codec tidak tersedia');
  }
  const dst = new Uint8Array(size);
  const written = LZ4.decompressBlock(src, dst, 0, src.length, 0);
  if (written !== size) throw new Error(`LZ4 ukuran tidak cocok (${written} vs ${size})`);
  return dst;
}

class Cursor {
  constructor(bytes) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.pos = 0;
  }
  u8() { const v = this.view.getUint8(this.pos); this.pos += 1; return v; }
  u16() { const v = this.view.getUint16(this.pos, false); this.pos += 2; return v; }
  u32() { const v = this.view.getUint32(this.pos, false); this.pos += 4; return v; }
  i32() { const v = this.view.getInt32(this.pos, false); this.pos += 4; return v; }
  i64() {
    const hi = this.view.getUint32(this.pos, false);
    const lo = this.view.getUint32(this.pos + 4, false);
    this.pos += 8;
    return hi * 4294967296 + lo;
  }
  u64() {
    const hi = this.view.getUint32(this.pos, false);
    const lo = this.view.getUint32(this.pos + 4, false);
    this.pos += 8;
    return hi * 4294967296 + lo;
  }
  cstr() {
    const start = this.pos;
    let end = start;
    while (end < this.bytes.length && this.bytes[end] !== 0) end += 1;
    const s = new TextDecoder().decode(this.bytes.subarray(start, end));
    this.pos = end + 1;
    return s;
  }
  align(n) {
    const rem = this.pos % n;
    if (rem) this.pos += n - rem;
  }
}

export function parseBundle(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const cur = new Cursor(bytes);
  const sig = new TextDecoder().decode(bytes.subarray(0, 7));
  if (sig !== 'UnityFS') throw new Error('Bukan file UnityFS');
  cur.pos = 7;
  if (cur.u8() !== 0) throw new Error('Header UnityFS tidak valid');
  const version = cur.u32();
  const unityVersion = cur.cstr();
  const unityRevision = cur.cstr();
  const declaredSize = cur.i64();
  const compressedBlocksInfoSize = cur.u32();
  const uncompressedBlocksInfoSize = cur.u32();
  const headerFlags = cur.u32();
  const headerEnd = cur.pos;
  const compression = headerFlags & 0x3f;
  const encrypted = (headerFlags & HEADER_FLAG_ENCRYPTED) !== 0;

  if (encrypted) {
    throw new Error('ENCRYPTED');
  }

  const infoAtEnd = (headerFlags & HEADER_FLAG_BLOCKS_INFO_AT_END) !== 0;
  let infoBytes;
  if (infoAtEnd) {
    const start = declaredSize - compressedBlocksInfoSize;
    const raw = bytes.subarray(start, start + compressedBlocksInfoSize);
    infoBytes = compression === COMP_NONE ? raw : lz4Decompress(raw, uncompressedBlocksInfoSize);
  } else {
    const raw = bytes.subarray(headerEnd, headerEnd + compressedBlocksInfoSize);
    infoBytes = compression === COMP_NONE ? raw : lz4Decompress(raw, uncompressedBlocksInfoSize);
  }
  if (infoBytes.length !== uncompressedBlocksInfoSize) {
    throw new Error('Block info tidak sesuai (ukuran)');
  }

  const ic = new Cursor(infoBytes);
  ic.pos = 16; // md5 hash of the uncompressed data
  const blockCount = ic.i32();
  if (blockCount <= 0 || blockCount > 100000) throw new Error('Jumlah blok tidak wajar');
  const blocks = [];
  for (let i = 0; i < blockCount; i += 1) {
    blocks.push({ uSize: ic.u32(), cSize: ic.u32(), flags: ic.u16() });
  }
  const nodeCount = ic.i32();
  if (nodeCount <= 0 || nodeCount > 100000) throw new Error('Jumlah node tidak wajar');
  const nodes = [];
  for (let i = 0; i < nodeCount; i += 1) {
    nodes.push({ offset: ic.i64(), size: ic.i64(), flags: ic.u32(), path: ic.cstr() });
  }

  // data blocks start: after block info, aligned to 16 for newer headers
  let dataStart = infoAtEnd ? headerEnd : headerEnd + compressedBlocksInfoSize;
  if (version >= 7) dataStart = dataStart + ((16 - (dataStart % 16)) % 16);

  const chunks = [];
  let cursor = dataStart;
  let total = 0;
  const blockPayloads = [];
  for (const block of blocks) {
    const raw = bytes.subarray(cursor, cursor + block.cSize);
    if (raw.length !== block.cSize) throw new Error('Blok terpotong');
    let out;
    const type = block.flags & 0x3f;
    if (type === COMP_NONE) {
      out = raw.slice();
    } else if (type === COMP_LZ4 || type === COMP_LZ4HC) {
      out = lz4Decompress(raw, block.uSize);
    } else if (type === COMP_LZMA) {
      throw new Error('Blok LZMA tidak didukung');
    } else {
      throw new Error('Tipe kompresi blok tidak dikenal');
    }
    if (out.length !== block.uSize) throw new Error('Ukuran blok tidak cocok');
    blockPayloads.push({ raw: raw.slice(), type });
    chunks.push(out);
    cursor += block.cSize;
    total += block.uSize;
  }

  const data = new Uint8Array(total);
  let off = 0;
  for (const chunk of chunks) {
    data.set(chunk, off);
    off += chunk.length;
  }

  return {
    version,
    unityVersion,
    unityRevision,
    headerFlags,
    headerEnd,
    infoAtEnd,
    blocks,
    blockPayloads,
    nodes,
    data,
    declaredSize,
  };
}

/** Splice `payload` into the decompressed stream at [offset, offset+payload.length). */
export function spliceStream(bundle, offset, payload) {
  if (offset < 0 || offset + payload.length > bundle.data.length) {
    throw new Error('Rentang texture di luar stream');
  }
  bundle.data.set(payload, offset);
}

/** Repack the bundle. Only blocks overlapping `dirty` ranges are re-stored;
 *  untouched blocks keep their original compressed payload byte for byte. */
export function rebuildBundle(bundle, dirty = []) {
  const data = bundle.data;
  const blocks = [];
  const payloads = [];
  let streamOffset = 0;
  for (let i = 0; i < bundle.blocks.length; i += 1) {
    const block = bundle.blocks[i];
    const blockStart = streamOffset;
    const blockEnd = streamOffset + block.uSize;
    streamOffset = blockEnd;
    const touched = dirty.some(([a, b2]) => a < blockEnd && b2 > blockStart);
    const original = bundle.blockPayloads[i];
    if (touched || !original) {
      const raw = data.subarray(blockStart, blockEnd);
      blocks.push({ uSize: raw.length, cSize: raw.length, flags: 0 });
      payloads.push(raw);
    } else {
      blocks.push({ uSize: block.uSize, cSize: original.raw.length, flags: original.type });
      payloads.push(original.raw);
    }
  }

  // block info: 16 byte hash + blocks + nodes
  let nodesSize = 4;
  const enc = new TextEncoder();
  for (const n of bundle.nodes) nodesSize += 8 + 8 + 4 + enc.encode(n.path).length + 1;
  const info = new Uint8Array(16 + 4 + blocks.length * 10 + nodesSize);
  const iv = new DataView(info.buffer);
  let p = 16;
  iv.setInt32(p, blocks.length, false); p += 4;
  for (const b of blocks) {
    iv.setUint32(p, b.uSize, false); p += 4;
    iv.setUint32(p, b.cSize, false); p += 4;
    iv.setUint16(p, b.flags, false); p += 2;
  }
  iv.setInt32(p, bundle.nodes.length, false); p += 4;
  for (const n of bundle.nodes) {
    iv.setUint32(p, Math.floor(n.offset / 4294967296), false);
    iv.setUint32(p + 4, n.offset >>> 0, false); p += 8;
    iv.setUint32(p, Math.floor(n.size / 4294967296), false);
    iv.setUint32(p + 4, n.size >>> 0, false); p += 8;
    iv.setUint32(p, n.flags, false); p += 4;
    const pathBytes = enc.encode(n.path);
    info.set(pathBytes, p); p += pathBytes.length;
    info[p] = 0; p += 1;
  }

  // header: keep every flag except the info compression bits (we store it raw)
  const headerFlags = bundle.headerFlags & ~0x3f;
  const uvBytes = enc.encode(bundle.unityVersion);
  const urBytes = enc.encode(bundle.unityRevision);
  const headerLen = 8 + 4 + uvBytes.length + 1 + urBytes.length + 1 + 20;
  const headPart = new Uint8Array(headerLen);
  headPart.set(enc.encode('UnityFS'), 0);
  headPart[7] = 0;
  const hv = new DataView(headPart.buffer);
  hv.setUint32(8, bundle.version, false);
  let hp = 12;
  headPart.set(uvBytes, hp); hp += uvBytes.length; headPart[hp] = 0; hp += 1;
  headPart.set(urBytes, hp); hp += urBytes.length; headPart[hp] = 0; hp += 1;

  let bodyLen = 0;
  for (const payload of payloads) bodyLen += payload.length;

  let blockStart;
  let totalSize;
  if (bundle.infoAtEnd) {
    blockStart = headerLen + ((16 - (headerLen % 16)) % 16);
    totalSize = blockStart + bodyLen + info.length;
  } else {
    blockStart = headerLen + info.length;
    totalSize = blockStart + bodyLen;
  }
  hv.setUint32(hp, Math.floor(totalSize / 4294967296), false);
  hv.setUint32(hp + 4, totalSize >>> 0, false);
  hv.setUint32(hp + 8, info.length, false);
  hv.setUint32(hp + 12, info.length, false);
  hv.setUint32(hp + 16, headerFlags, false);

  const out = new Uint8Array(totalSize);
  out.set(headPart, 0);
  if (!bundle.infoAtEnd) out.set(info, headerLen);
  let cursor = blockStart;
  for (const payload of payloads) {
    out.set(payload, cursor);
    cursor += payload.length;
  }
  if (bundle.infoAtEnd) out.set(info, cursor);
  return out;
}

/** Read a byte range from a bundle's data stream. */
export function readStream(bundle, offset, size) {
  if (offset < 0 || offset + size > bundle.data.length) {
    throw new Error('Rentang byte di luar stream');
  }
  return bundle.data.slice(offset, offset + size);
}
