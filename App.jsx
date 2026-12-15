import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Viewer3D from './components/Viewer3D.jsx';
import { PROCESS_STEPS, compatibility, processSwap } from './lib/processor.js';

const COPY = {
  id: {
    nav: ['Editor', 'Panduan', 'FAQ'],
    pill: 'Proses bundle asli di browser',
    h1a: 'Ganti skin pet', h1b: 'jadi skin lain.',
    lede: 'Pilih skin target, pilih skin pengganti, lihat hasilnya langsung dalam 3D, lalu proses bundle skin-nya. Semua berjalan di perangkat kamu — file tidak dikirim ke mana-mana.',
    stats: [['Pet tersedia', 'pets'], ['Skin', 'skins'], ['Animasi', 'clips']],
    step1: 'Skin target', step1hint: 'yang mau diganti',
    step2: 'Skin pengganti', step2hint: 'tampilan baru',
    step3: 'Preview 3D', step3hint: 'mesh + idle + efek',
    step4: 'Proses', step4hint: 'buat file bundle',
    pickPet: 'Pilih pet',
    pickSkin: 'Pilih skin',
    pickDonor: 'Pilih skin pengganti',
    searchPh: 'Cari pet atau skin…',
    scopeSame: 'Pet sama', scopeAll: 'Semua pet',
    compatibleOnly: 'Hanya yang cocok',
    result: 'Hasil', original: 'Asli',
    effects: 'Efek', rotate: 'Putar',
    anim: 'Animasi',
    clipsEmpty: 'Idle halus (tanpa klip)',
    loading: 'Menyiapkan model',
    loadError: 'Model gagal dimuat',
    previewTarget: 'Target', previewDonor: 'Pengganti',
    processCta: 'Proses skin sekarang',
    processCtaBusy: 'Memproses…',
    needDonor: 'Pilih skin pengganti dulu untuk mulai memproses.',
    incompatible: 'Skin ini tidak bisa dipakai: ukuran data texture-nya beda dengan skin target.',
    compatible: 'Cocok — ukuran data texture sama, penukaran bisa dilakukan tanpa merusak bundle.',
    download: 'Unduh ZIP',
    downloadHint: 'ZIP berisi bundle hasil + catatan proses.',
    verified: 'Terverifikasi',
    reset: 'Ulangi',
    guideTitle: 'Cara kerjanya',
    guideLede: 'Empat langkah, tanpa upload, tanpa server perantara.',
    guide: [
      ['Pilih target', 'Tentukan pet dan skin yang mau diganti. Ini texture yang nanti ditimpa.'],
      ['Pilih pengganti', 'Tentukan skin sumber. Texture-nya harus berukuran byte sama supaya struktur bundle tetap utuh.'],
      ['Cek 3D', 'Preview memakai mesh, skeleton, animasi, dan efek asli dari bundle — teksturnya diganti sesuai pilihan kamu.'],
      ['Proses', 'Bundle dibaca, texture ditukar, lalu ditulis ulang dan diverifikasi byte-per-byte sebelum dijadikan ZIP.'],
    ],
    faqTitle: 'Pertanyaan singkat',
    faq: [
      ['Apakah file saya diunggah ke server?', 'Tidak. Semua pembacaan dan penulisan bundle terjadi di browser kamu. Halaman ini hanya mengambil file aset dari folder situs.'],
      ['Kenapa sebagian skin tidak bisa dipilih?', 'Penukaran texture hanya sah kalau ukuran datanya identik. Skin dengan ukuran beda ditandai dan tidak bisa dipakai sebagai pengganti.'],
      ['Apakah ada pet yang tidak tersedia?', 'Ada. Sebagian bundle pet terkunci enkripsi sehingga isinya tidak bisa dibaca tanpa kunci. Pet itu ditandai dan tidak bisa dipakai.'],
      ['Bagaimana cara memakai hasilnya?', 'ZIP berisi file bundle dengan nama aslinya. Ganti file bundle lama dengan file itu di folder aset permainan atau di paket mod yang kamu pakai.'],
    ],
    foot: 'Semua aset berasal dari bundle yang kamu sediakan. Simpan repository sebagai privat selama hak pakai aset belum jelas.',
    checksOk: 'Semua pemeriksaan lolos',
    bytes: 'byte',
    bundleLabel: 'Bundle',
    sizeLabel: 'Ukuran',
    hashLabel: 'SHA-256',
    stepsTitle: 'Tahapan proses',
    failed: 'Gagal',
    locked: 'Terkunci',
    lockedNote: 'Bundle pet ini terenkripsi, isinya tidak bisa dibaca.',
  },
  en: {
    nav: ['Editor', 'Guide', 'FAQ'],
    pill: 'Real bundle processing in your browser',
    h1a: 'Swap a pet skin', h1b: 'for another one.',
    lede: 'Pick the target skin, pick the replacement, see it live in 3D, then process the skin bundle. Everything runs on your device — nothing is uploaded.',
    stats: [['Pets', 'pets'], ['Skins', 'skins'], ['Clips', 'clips']],
    step1: 'Target skin', step1hint: 'to be replaced',
    step2: 'Replacement skin', step2hint: 'new look',
    step3: '3D preview', step3hint: 'mesh + idle + effects',
    step4: 'Process', step4hint: 'build the bundle',
    pickPet: 'Pick a pet',
    pickSkin: 'Pick a skin',
    pickDonor: 'Pick replacement skin',
    searchPh: 'Search pet or skin…',
    scopeSame: 'Same pet', scopeAll: 'All pets',
    compatibleOnly: 'Compatible only',
    result: 'Result', original: 'Original',
    effects: 'Effects', rotate: 'Rotate',
    anim: 'Animation',
    clipsEmpty: 'Soft idle (no clip)',
    loading: 'Loading model',
    loadError: 'Model failed to load',
    previewTarget: 'Target', previewDonor: 'Replacement',
    processCta: 'Process the swap',
    processCtaBusy: 'Processing…',
    needDonor: 'Pick a replacement skin first.',
    incompatible: 'This skin cannot be used: its texture data size differs from the target.',
    compatible: 'Compatible — identical texture data size, the swap keeps the bundle intact.',
    download: 'Download ZIP',
    downloadHint: 'The ZIP contains the rebuilt bundle plus a process report.',
    verified: 'Verified',
    reset: 'Reset',
    guideTitle: 'How it works',
    guideLede: 'Four steps, no uploads, no middleman server.',
    guide: [
      ['Pick a target', 'Choose the pet and skin to replace. Its texture is what gets overwritten.'],
      ['Pick a replacement', 'Choose the source skin. Its texture must have the same byte size so the bundle stays valid.'],
      ['Check in 3D', 'The preview uses the real mesh, skeleton, animations and effects from the bundle — with your chosen texture applied.'],
      ['Process', 'The bundle is read, the texture is spliced, then rebuilt and verified byte by byte before zipping.'],
    ],
    faqTitle: 'Quick answers',
    faq: [
      ['Are my files uploaded anywhere?', 'No. Bundle reading and rebuilding happen in your browser. The page only downloads the asset files that ship with the site.'],
      ['Why are some skins not selectable?', 'A swap is only valid when the texture data size matches exactly. Mismatched skins are marked and cannot be used.'],
      ['Are all pets available?', 'Some pet bundles are encrypted and cannot be read without a key. Those pets are marked and disabled.'],
      ['How do I use the result?', 'The ZIP contains the bundle under its original filename. Replace the old bundle with it in your game asset folder or mod package.'],
    ],
    foot: 'All assets come from the bundle set you provided. Keep the repository private while redistribution rights are unclear.',
    checksOk: 'All checks passed',
    bytes: 'bytes',
    bundleLabel: 'Bundle',
    sizeLabel: 'Size',
    hashLabel: 'SHA-256',
    stepsTitle: 'Process stages',
    failed: 'Failed',
    locked: 'Locked',
    lockedNote: 'This pet bundle is encrypted and cannot be read.',
  },
};

const fmt = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${Math.round(n / 1024)} KB`);

export default function App() {
  const [lang, setLang] = useState('id');
  const t = COPY[lang];
  const [catalog, setCatalog] = useState(null);
  const [petId, setPetId] = useState(null);
  const [targetSlug, setTargetSlug] = useState(null);
  const [donor, setDonor] = useState(null);
  const [scope, setScope] = useState('same');
  const [search, setSearch] = useState('');
  const [compatibleOnly, setCompatibleOnly] = useState(true);
  const [activeClip, setActiveClip] = useState(null);
  const [effectsOn, setEffectsOn] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);
  const [previewMode, setPreviewMode] = useState('result');
  const [busy, setBusy] = useState(false);
  const [stepIndex, setStepIndex] = useState(-1);
  const [pct, setPct] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const donorRef = useRef(null);

  useEffect(() => {
    fetch('catalog.json')
      .then((r) => r.json())
      .then((data) => {
        setCatalog(data);
        const first = data.pets.find((p) => !p.locked && p.skins.length);
        setPetId(first.id);
        setTargetSlug(first.skins[0].slug);
      })
      .catch(() => setError('catalog'));
  }, []);

  const pets = catalog?.pets || [];
  const pet = useMemo(() => pets.find((p) => p.id === petId) || null, [pets, petId]);
  const targetSkin = useMemo(() => pet?.skins.find((s) => s.slug === targetSlug) || null, [pet, targetSlug]);
  const donorPet = useMemo(() => (donor ? pets.find((p) => p.id === donor.petId) : null), [donor, pets]);
  const donorSkin = useMemo(
    () => (donorPet ? donorPet.skins.find((s) => s.slug === donor.slug) : null),
    [donorPet, donor],
  );
  const compat = useMemo(() => compatibility(targetSkin, donorSkin), [targetSkin, donorSkin]);

  const clips = useMemo(() => {
    if (!pet?.model?.clips?.length) return [{ name: '__procedural', label: t.clipsEmpty, duration: 0 }];
    const list = [...pet.model.clips];
    list.sort((a, b) => (a.label === 'Idle' ? -1 : b.label === 'Idle' ? 1 : a.label.localeCompare(b.label)));
    return list;
  }, [pet, t]);

  useEffect(() => {
    if (!clips.length) return;
    setActiveClip(clips[0].label);
  }, [clips]);

  useEffect(() => {
    setResult(null);
    setError(null);
    setStepIndex(-1);
    setPct(0);
  }, [targetSlug, donor]);

  useEffect(() => {
    if (!toast) return undefined;
    const id = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(id);
  }, [toast]);

  const donorList = useMemo(() => {
    if (!catalog || !targetSkin) return [];
    const q = search.trim().toLowerCase();
    const list = catalog.donors
      .filter((d) => (scope === 'same' ? d.petId === petId : true))
      .filter((d) => (q ? d.pet.toLowerCase().includes(q) || d.slug.toLowerCase().includes(q) : true))
      .map((d) => ({ ...d, compatible: compatibility(targetSkin, d).ok }))
      .sort((a, b) => {
        if (a.compatible !== b.compatible) return a.compatible ? -1 : 1;
        if (a.petId === petId && b.petId !== petId) return -1;
        if (b.petId === petId && a.petId !== petId) return 1;
        return a.pet.localeCompare(b.pet);
      });
    return compatibleOnly && scope === 'all' ? list.filter((d) => d.compatible) : list;
  }, [catalog, targetSkin, scope, petId, search, compatibleOnly]);

  const textureUrl = useMemo(() => {
    if (previewMode === 'result' && donorSkin && compat.ok) return donorSkin.full;
    return targetSkin?.full || null;
  }, [previewMode, donorSkin, compat.ok, targetSkin]);

  const pickPet = (p) => {
    if (p.locked || !p.skins.length) return;
    setPetId(p.id);
    setTargetSlug(p.skins[0].slug);
    if (scope === 'same') setDonor(null);
  };

  const onProcess = useCallback(async () => {
    if (!pet || !targetSkin || !donorPet || !donorSkin) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setStepIndex(0);
    setPct(0);
    try {
      const { zip, report } = await processSwap({
        targetPet: pet,
        targetSkin,
        donorPet,
        donorSkin,
        onProgress: (id, value) => {
          const idx = PROCESS_STEPS.findIndex((s) => s.id === id);
          setStepIndex(idx);
          setPct(value);
        },
      });
      const blob = new Blob([zip], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = report.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setResult({ ...report, size: zip.length });
      setTimeout(() => {
        document.querySelector('.result')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
      setStepIndex(PROCESS_STEPS.length);
      setPct(100);
      setToast(`${t.download} · ${report.fileName}`);
    } catch (e) {
      setError(e?.message || 'error');
      setStepIndex(-1);
      setPct(0);
    } finally {
      setBusy(false);
    }
  }, [pet, targetSkin, donorPet, donorSkin, t]);

  const totalClips = useMemo(
    () => pets.reduce((acc, p) => acc + (p.model?.clips?.length || 0), 0),
    [pets],
  );

  return (
    <>
      <div className="bg-layers">
        <div className="bg-glow g1" />
        <div className="bg-glow g2" />
        <div className="bg-glow g3" />
        <div className="bg-grid" />
      </div>

      <header className="topbar">
        <div className="shell topbar-inner">
          <a className="brand" href="#top">
            <span className="brand-mark">
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M5 16c0-3.4 2.6-6.6 7-6.6s7 3.2 7 6.6" stroke="#0b0b13" strokeWidth="2.2" strokeLinecap="round" />
                <circle cx="8.6" cy="7.4" r="1.9" fill="#0b0b13" />
                <circle cx="15.4" cy="7.4" r="1.9" fill="#0b0b13" />
              </svg>
            </span>
            <span>
              PET MOD
              <small>SKIN SWAP</small>
            </span>
          </a>
          <nav className="nav">
            <a href="#editor">{t.nav[0]}</a>
            <a href="#panduan">{t.nav[1]}</a>
            <a href="#faq">{t.nav[2]}</a>
          </nav>
          <button className="lang-btn" onClick={() => setLang(lang === 'id' ? 'en' : 'id')}>
            {lang === 'id' ? 'EN' : 'ID'}
          </button>
        </div>
      </header>

      <main className="shell" id="top">
        <section className="hero">
          <span className="pill">
            <i className="dot" />
            {t.pill}
          </span>
          <h1>
            {t.h1a} <span className="grad">{t.h1b}</span>
          </h1>
          <p>{t.lede}</p>
          <div className="hero-stats">
            <div className="stat"><b>{catalog?.totalPets ?? '—'}</b><span>{t.stats[0][0]}</span></div>
            <div className="stat"><b>{catalog?.totalSkins ?? '—'}</b><span>{t.stats[1][0]}</span></div>
            <div className="stat"><b>{totalClips || '—'}</b><span>{t.stats[2][0]}</span></div>
          </div>
        </section>

        <section className="work" id="editor">
          <div className="col-controls">
            {/* step 1 */}
            <div className="panel" id="p-target">
              <div className="panel-head">
                <span className="step-num">1</span>
                <h2>{t.step1}</h2>
                <span className="hint">{t.step1hint}</span>
              </div>
              <div className="panel-body">
                <div className="section-label">{t.pickPet}</div>
                <div className="rail">
                  {pets.map((p) => (
                    <button
                      key={p.id}
                      className={`pet-chip${p.id === petId ? ' active' : ''}${p.locked || !p.skins.length ? ' locked' : ''}`}
                      onClick={() => pickPet(p)}
                      title={p.locked ? t.lockedNote : p.name}
                      disabled={p.locked || !p.skins.length}
                    >
                      {p.skins.length ? (
                        <img src={p.skins[0].thumb} alt={p.name} loading="lazy" />
                      ) : (
                        <span style={{ display: 'grid', placeItems: 'center', aspectRatio: '1', fontSize: 10, color: '#fca5a5' }}>
                          {t.locked}
                        </span>
                      )}
                      <span>{p.name}</span>
                    </button>
                  ))}
                </div>

                <div className="section-label">{t.pickSkin} · {pet?.name || '—'}</div>
                <div className="skin-grid">
                  {pet?.skins.map((s) => (
                    <button
                      key={s.slug}
                      className={`skin-card${s.slug === targetSlug ? ' selected' : ''}`}
                      onClick={() => setTargetSlug(s.slug)}
                      title={`${s.label} · ${s.w}×${s.h}`}
                    >
                      <img src={s.thumb} alt={s.label} loading="lazy" />
                      {s.slug === targetSlug && <i className="check">✓</i>}
                      <span className="tag">{s.label}</span>
                    </button>
                  ))}
                </div>
                {pet?.locked && <div className="warn">{t.lockedNote}</div>}
              </div>
            </div>

            {/* step 2 */}
            <div className="panel" id="p-donor">
              <div className="panel-head">
                <span className="step-num">2</span>
                <h2>{t.step2}</h2>
                <span className="hint">{t.step2hint}</span>
              </div>
              <div className="panel-body">
                <div className="tools">
                  <label className="search">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
                      <circle cx="11" cy="11" r="7" stroke="#6d7288" strokeWidth="2" />
                      <path d="m16.5 16.5 4 4" stroke="#6d7288" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                    <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.searchPh} />
                  </label>
                  <button className={`toggle-mini${scope === 'same' ? ' on' : ''}`} onClick={() => setScope(scope === 'same' ? 'all' : 'same')}>
                    {scope === 'same' ? t.scopeSame : t.scopeAll}
                  </button>
                  <button
                    className={`toggle-mini${compatibleOnly ? ' on' : ''}`}
                    onClick={() => setCompatibleOnly(!compatibleOnly)}
                  >
                    {t.compatibleOnly}
                  </button>
                </div>

                <div className="donor-scroll" ref={donorRef}>
                  <div className="skin-grid">
                    {donorList.map((d) => {
                      const selected = donor?.petId === d.petId && donor?.slug === d.slug;
                      return (
                        <button
                          key={`${d.petId}-${d.slug}`}
                          className={`skin-card${selected ? ' selected' : ''}${d.compatible ? '' : ' incompatible'}`}
                          data-badge="beda ukuran"
                          onClick={() => setDonor({ petId: d.petId, slug: d.slug })}
                          title={`${d.pet} · ${d.label}`}
                        >
                          <img src={d.thumb} alt={`${d.pet} ${d.label}`} loading="lazy" />
                          {selected && <i className="check">✓</i>}
                          <span className="tag">{d.pet} · {d.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {!donorList.length && <div className="empty">—</div>}
                </div>
              </div>
            </div>

            {/* step 4 */}
            <div className="panel" id="p-process">
              <div className="panel-head">
                <span className="step-num">4</span>
                <h2>{t.step4}</h2>
                <span className="hint">{t.step4hint}</span>
              </div>
              <div className="panel-body">
                <div className="summary">
                  <div className="mini-card">
                    {targetSkin && <img src={targetSkin.thumb} alt="" />}
                    <div className="txt">
                      <small>{t.previewTarget}</small>
                      <b>{pet?.name} · {targetSkin?.label}</b>
                    </div>
                  </div>
                  <span className="arrow">→</span>
                  <div className="mini-card">
                    {donorSkin ? <img src={donorSkin.thumb} alt="" /> : <div style={{ width: 42, height: 42, borderRadius: 8, background: '#0d0d16', border: '1px dashed #2a2a3a' }} />}
                    <div className="txt">
                      <small>{t.previewDonor}</small>
                      <b>{donorSkin ? `${donorPet?.name} · ${donorSkin.label}` : '—'}</b>
                    </div>
                  </div>
                </div>

                {donorSkin && (
                  <div className={compat.ok ? 'ok-line' : 'warn'}>
                    {compat.ok ? t.compatible : (compat.detail || t.incompatible)}
                  </div>
                )}
                {!donorSkin && <div className="warn">{t.needDonor}</div>}

                <button
                  className="cta"
                  disabled={!donorSkin || !compat.ok || busy}
                  onClick={onProcess}
                >
                  {busy ? t.processCtaBusy : t.processCta}
                </button>

                {(busy || result) && (
                  <>
                    <div className="bar"><i style={{ width: `${pct}%` }} /></div>
                    <ul className="steps-list">
                      {PROCESS_STEPS.map((s, i) => (
                        <li key={s.id} className={`step-row${i < stepIndex ? ' done' : ''}${i === stepIndex && busy ? ' active' : ''}${result && i < PROCESS_STEPS.length ? ' done' : ''}`}>
                          <span className="bullet">{i < stepIndex || result ? '✓' : ''}</span>
                          {s.label}
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {error && <div className="warn">{error === 'catalog' ? 'Katalog gagal dimuat.' : error}</div>}

                {result && (
                  <div className="result">
                    <h3>✓ {t.verified}</h3>
                    <div className="fname">{result.fileName}</div>
                    <div className="meta">
                      <span>{t.sizeLabel}: {fmt(result.size)}</span>
                      <span>{t.bundleLabel}: {result.blocks} block</span>
                      <span>{result.originalBytes} → {result.bundleBytes} {t.bytes}</span>
                    </div>
                    <ul className="checks">
                      {result.checks.map((c) => (
                        <li key={c.label}><span>{c.ok ? '✓' : '✕'}</span>{c.label}</li>
                      ))}
                    </ul>
                    <div className="hash">{t.hashLabel}: {result.sha256}</div>
                    <div className="note">{t.downloadHint}</div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* viewer column */}
          <div className="col-view" id="p-view">
            <div className="panel view-panel" style={{ overflow: 'hidden' }}>
              <div className="panel-head">
                <span className="step-num">3</span>
                <h2>{t.step3}</h2>
                <span className="hint">{t.step3hint}</span>
              </div>
              <div className="panel-body" style={{ padding: 0 }}>
                <Viewer3D
                  modelUrl={pet?.model?.file}
                  textureUrl={textureUrl}
                  clips={clips}
                  activeClip={activeClip}
                  effects={pet?.effects}
                  effectsOn={effectsOn}
                  autoRotate={autoRotate}
                  labels={{ loading: t.loading, loadError: t.loadError }}
                />
                <div className="hud-bar">
                  <div className="seg">
                    <button className={previewMode === 'result' ? 'on' : ''} onClick={() => setPreviewMode('result')}>{t.result}</button>
                    <button className={previewMode === 'original' ? 'on' : ''} onClick={() => setPreviewMode('original')}>{t.original}</button>
                  </div>
                  <div className="seg">
                    <button className={effectsOn ? 'on' : ''} onClick={() => setEffectsOn(!effectsOn)}>{t.effects}</button>
                    <button className={autoRotate ? 'on' : ''} onClick={() => setAutoRotate(!autoRotate)}>{t.rotate}</button>
                  </div>
                </div>
                <div className="anim-bar">
                  {clips.map((c) => (
                    <button
                      key={c.label}
                      className={`anim-btn${activeClip === c.label ? ' on' : ''}`}
                      onClick={() => setActiveClip(c.label)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <div className="viewer-foot">
                  <span><b>{pet?.name}</b> {targetSkin?.label}</span>
                  <span>{pet?.model?.verts} v · {pet?.model?.tris} tri</span>
                  <span>{pet?.model?.joints} joint · {pet?.model?.clips?.length || 0} clip</span>
                  <span>{pet && fmt(pet.bundleBytes)}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="panduan">
          <h2>{t.guideTitle}</h2>
          <p className="lede">{t.guideLede}</p>
          <div className="guide-grid">
            {t.guide.map((g, i) => (
              <div className="guide-card" key={g[0]}>
                <div className="n">{i + 1}</div>
                <h3>{g[0]}</h3>
                <p>{g[1]}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="section" id="faq">
          <h2>{t.faqTitle}</h2>
          <div className="faq">
            {t.faq.map((f) => (
              <details key={f[0]}>
                <summary>{f[0]}</summary>
                <p>{f[1]}</p>
              </details>
            ))}
          </div>
        </section>

        <footer>
          <div className="foot-inner">
            <span>PET MOD</span>
            <span className="sep">·</span>
            <span>{t.foot}</span>
          </div>
        </footer>
      </main>

      <div className="mobile-bar">
        <div className="info">
          <small>{t.step4}</small>
          <b>{pet?.name} {targetSkin?.label} → {donorSkin ? `${donorPet?.name} ${donorSkin.label}` : '—'}</b>
        </div>
        <button className="cta" disabled={!donorSkin || !compat.ok || busy} onClick={onProcess}>
          {busy ? t.processCtaBusy : t.processCta}
        </button>
      </div>

      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
