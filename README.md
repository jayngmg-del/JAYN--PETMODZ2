# PET MOD — Skin Swap Studio

Situs statis untuk menukar tampilan skin pet: pilih **skin target**, pilih **skin pengganti**, lihat hasilnya di **preview 3D** (mesh, skeleton, animasi, dan efek asli dari bundle), lalu **proses bundle**-nya dan unduh hasilnya sebagai ZIP.

Semua proses berjalan di browser pengunjung. Tidak ada unggahan file ke server, tidak ada backend.

---

## 1. Cara memasang (GitHub Pages)

1. Ekstrak isi ZIP ini.
2. Unggah **semua isi** ke root repository (jangan masukkan foldernya, isinya saja):

```
index.html
assets/            <- bundle asli, model 3D, texture skin
catalog.json       <- katalog pet & skin
.nojekyll          <- supaya GitHub Pages tidak memproses ulang
README.md
source/            <- kode sumber aplikasi (opsional, untuk rebuild)
```

3. Repository → **Settings** → **Pages** → *Build and deployment*:
   - Source: **Deploy from a branch**
   - Branch: **main** (atau `master`), folder: **/ (root)**
4. Simpan, tunggu 1–2 menit, buka alamat `https://<user>.github.io/<repo>/`.

Situs memakai path relatif, jadi tetap jalan di sub-folder repository mana pun.
Kalau repository dibuat **private**, GitHub Pages butuh paket berbayar; untuk Pages gratis pakai repository publik (lihat bagian Hak Aset di bawah).

### Menjalankan lokal

```bash
# dari folder hasil ekstrak
python3 -m http.server 8080
# buka http://127.0.0.1:8080
```

Jangan dibuka lewat `file://` — browser memblokir `fetch` untuk aset lokal.

---

## 2. Isi aplikasi

| Bagian | Fungsi |
| --- | --- |
| **Langkah 1 — Skin target** | Pilih pet (rail horizontal) lalu pilih skin yang mau diganti. |
| **Langkah 2 — Skin pengganti** | Pilih skin sumber. Bisa dibatasi ke pet yang sama atau semua pet, ada pencarian dan filter "hanya yang cocok". |
| **Langkah 3 — Preview 3D** | Model dari bundle asli: mesh, 43-an joint, 10–14 klip animasi (Idle, Dance, Showoff, Run, Eat, …), efek partikel dari data ParticleSystem bundle. Tombol **Hasil / Asli** membandingkan tekstur. |
| **Langkah 4 — Proses** | Membaca dua bundle, menukar data texture, menulis ulang bundle, memverifikasi, lalu mengunduh ZIP. |

Hasil unduhan:

```
PETMOD_<skin_target>_dari_<skin_pengganti>.zip
├── optionalab_petskin_XXX.<hash>~3D   <- bundle hasil, nama sama seperti aslinya
└── PET-MOD-INFO.txt                   <- detail proses + SHA-256 + status verifikasi
```

Ganti file bundle lama di folder aset permainan / paket mod dengan file di dalam ZIP (nama file harus tetap sama).

---

## 3. Cara kerja pemrosesan (teknis)

1. **Baca container UnityFS** — header, tabel blok (LZ4/LZ4HC/none), directory node (`CAB-…` dan `CAB-….resS`).
2. **Dekompres blok** ke satu stream data; texture hidup di node `.resS` pada offset yang tercatat di objek `Texture2D`.
3. **Tukar byte** — payload texture sumber disalin persis ke rentang byte texture target. Karena ukuran byte kedua texture identik, layout stream tidak bergeser.
4. **Tulis ulang bundle** — hanya blok yang tersentuh yang ditulis ulang (disimpan tanpa kompresi, tetap sah menurut format); blok lain disalin apa adanya beserta payload terkompresinya.
5. **Verifikasi** sebelum ZIP dibuat:
   - struktur directory & offset node utuh,
   - ukuran stream data tidak berubah,
   - texture target byte-identik dengan texture pengganti,
   - tidak ada byte lain yang ikut berubah.
6. **ZIP** dibuat langsung di browser (store-only), berisi bundle hasil + catatan proses.

---

## 4. Yang sudah diuji dan yang belum

**Diuji (nyata, bukan asumsi):**

- 22 dari 24 bundle pet terbaca; 115 skin ter-indeks (nama texture, ukuran, offset stream).
- 22 model 3D dihasilkan dari mesh asli bundle: vertex, UV, skin weight, 13–76 joint, 10–14 klip animasi per pet.
- Preview dirender di Chromium headless (desktop 1440px dan mobile 390/360px) tanpa error console.
- Hasil proses diuji dua arah: menukar texture dalam satu bundle, dan menukar texture antar-pet (Cat ← Panther). ZIP hasil unduhan dibuka kembali dengan parser Unity independen:
  - bundle tetap valid (2.784 objek terbaca),
  - `Cat_Anniversary_D` sekarang identik dengan `Panther_Captain_D`,
  - texture lain (mis. `Cat_Ocelot_D`) tidak berubah.

**Belum diuji:**

- Penerimaan file oleh game (apakah loader/klien game mau memuat bundle hasil). Ini di luar lingkungan pengujian ini.
- Efek partikel adalah simulasi dari parameter ParticleSystem sumber, bukan reproduksi shader Unity yang identik.
- Untuk varian skin yang mesh-nya berbeda jauh dari mesh default pet (mis. aksesori khusus), preview memakai mesh dasar pet dengan texture skin terpilih.

---

## 5. Batasan yang perlu diketahui

1. **Dua pet tidak bisa dipakai**: Fox (`051`) dan Duck (`151`) — bundle-nya terenkripsi (flag `UsesAssetBundleEncryption`) dan tidak bisa dibaca tanpa kunci. Keduanya tampil sebagai "Terkunci".
2. **Skin hanya bisa ditukar bila ukuran data texture sama** (dimensi + format + jumlah mip). Skin yang tidak cocok ditandai "beda ukuran" dan tidak bisa dipilih sebagai pengganti.
3. Penukaran bersifat **texture-level**: mesh, rig, animasi, dan material milik pet target tetap dipakai; hanya pixel texture yang diganti.
4. Jangan mengubah nama file bundle hasil — game mencarinya berdasarkan nama.

---

## 6. Struktur teknis

```
index.html               entry (Vite build)
assets/index-*.js|css    bundel aplikasi (React + three.js + lz4js)
catalog.json             katalog pet, skin, offset texture, klip animasi, efek
assets/bundles/          bundle asli (dipakai saat memproses)
assets/models/*.glb      model preview hasil konversi mesh Unity
assets/skins/*.webp      texture skin (thumbnail + 512px)
source/                  kode sumber: src/, package.json, vite.config.js
```

Rebuild dari sumber:

```bash
cd source
npm install
npm run dev      # http://127.0.0.1:5199
npm run build    # hasil di source/dist
```

File sumber pemrosesan:

- `source/src/lib/unityfs.js` — parser & repacker UnityFS
- `source/src/lib/processor.js` — alur tukar texture + verifikasi + ZIP
- `source/src/lib/zip.js` — penulis ZIP store-only
- `source/src/components/Viewer3D.jsx` — viewer three.js (mesh, animasi, efek, ganti tekstur)
- `source/src/App.jsx` — UI, pemilihan skin, alur proses

---

## 7. Hak aset

Seluruh bundle, texture, dan turunan model 3D berasal dari arsip bundle yang kamu sediakan. Hak pakai/redistribusi aset game tidak tercantum di arsip sumber — **simpan repository sebagai privat** selama status haknya belum jelas, atau pastikan kamu punya izin sebelum mempublikasikannya.
