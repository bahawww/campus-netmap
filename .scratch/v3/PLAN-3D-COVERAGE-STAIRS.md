# Plan: coverage WiFi + tangga di mode 3D

Base: `feat/v3` @ `954461c` (`/opt/campus-netmap-v3`). Orkestrator: Claude (plan + merge + review loop). Worker + reviewer: Agy.

## Masalah (akar)

- Semua layer lantai 2D (`rooms-fill`, `coverage-fill`, `stairs-steps`) adalah `fill`/`line` MapLibre → selalu di z = 0 (tanah). Di 3D mereka tertimbun di bawah pelat `bld-3d` / balok massing, atau bocor di tanah. Itu sebabnya coverage "tidak muncul" dan tangga terlihat jelek (garis datar di tanah, tanpa volume).
- `buildStoreys3d` (`src/components/storeys3d.ts`) hanya mengambil ruangan `room`/`corridor`; tangga (`kind: 'stair'`) tidak punya geometri 3D sama sekali.

## Prinsip (berlaku dua worker)

- Ikuti pipa 3D yang sudah ada: fitur dengan properti `z0/off/offTop/fh`, digambar dengan `BASE_EXPR`/`TOP_EXPR` dari `src/components/twin3d.ts`. Jadi slider "Terurai" (global-state `explode`) dan mode Terurai/Tembus/Potong (`floorTier`) ikut otomatis, tanpa `setData` per frame.
- Tanpa library baru, tanpa custom layer WebGL, tanpa three.js.
- Geometri dihitung di fungsi murni + `useMemo`; hanya dihitung ulang saat data berubah, bukan saat kamera bergerak.
- Anggaran fitur: coverage 3D ≤ ~600 poligon untuk satu lantai (gabung sel sebaris), tangga ≤ ~40 balok per lajur.
- Layer 3D baru: `minzoom={LOD_ZOOM}` (di bawahnya gedung = balok massing), `visibility` mengikuti `show3d`.
- Layer 2D lama yang bocor di tanah disembunyikan saat `show3d` (`coverage-fill`, `stairs-steps`), 2D tidak berubah.
- Komentar hanya "kenapa", bahasa Indonesia, gaya file sekitar. Tanpa refactor di luar slice.

## W1 — Coverage WiFi 3D (Agy Bahar, `gemini-4-neon`, thought_level high)

Branch `swarm/3d-coverage`.

1. `src/coverage.ts`: fungsi murni `coverage3d(cov: Coverage, z0: number): FeatureCollection` (atau versi yang menerima grid + `best`). Kuantisasi RSSI ke 4 pita yang sama dengan layer 2D (≥ −60, ≥ −70, ≥ −75, sisanya). Gabung sel bersebelahan di satu baris grid yang pitanya sama jadi satu persegi panjang (run-length per baris) → jauh lebih sedikit poligon. Properti: `band` (0–3), `z0`, `off = SLAB_H + 0.02`, `offTop = SLAB_H + 0.08`, `fh = 0` (lapisan tipis tepat di atas pelat, tanpa z-fighting).
   - `Coverage` perlu menyimpan apa yang dibutuhkan untuk run-length (indeks baris/kolom sel); ubah minimal, `computeCoverage` tetap dipakai panel tanpa perubahan perilaku.
2. `MapView.tsx`: `useMemo` → source `coverage-3d` + layer `coverage-3d` `fill-extrusion`, warna `pal.rssi[band]`, opacity ~0.6, `minzoom={LOD_ZOOM}`, tampil hanya `show3d && coverage`. Elevasi = `elevation(building.id, level)`. `coverage-fill` 2D: `visibility: show3d ? 'none' : 'visible'`.
   - Saat mode Potong/Tembus lantai aktif selalu tier 1, jadi coverage selalu terlihat; tidak perlu filter tier.
3. Tes `tests/coverage.test.ts` (baru) atau tambah ke yang ada: (a) jumlah poligon hasil gabung < jumlah sel untuk grid nyata; (b) luas total gabungan = luas total sel (tidak ada sel hilang/dobel); (c) `off/offTop` di atas `SLAB_H`.

## W2 — Tangga 3D (Agy Nadhif, `gemini-4-hydrogen`, thought_level xhigh)

Branch `swarm/3d-stairs`.

1. `src/components/storeys3d.ts`: tambah `StoreyKind` `'step'`. Untuk tiap salinan tangga di lantai L yang punya lantai atas (`stairInfo(...).above`), bangun lajur dari `elevation(L)` ke `elevation(above)`:
   - Bagian dari `stairParts(ring, props)` (`src/stairs.ts`): lajur → anak tangga; `flat` (bordes) → satu balok datar di tinggi tengah (landing/U: lajur 1 naik setengah, bordes, lajur 2 naik setengah sisanya).
   - Jumlah anak tangga = `stairSpec(...).risers` (sudah ada); `ramp` → ≤ 8 irisan miring bertingkat.
   - Tiap anak tangga = balok pejal dari z0 ke tinggi anak tangga itu: `z0 = elevation(L)`, `off = SLAB_H`, `offTop = SLAB_H`, `fh = tinggi_i` (supaya ikut faktor terurai; puncak lajur tepat menyentuh pelat lantai atas pada semua nilai slider). Cek rumus terhadap `TOP_EXPR`, jangan menebak.
   - Salinan lantai teratas (tanpa `above`) tidak menghasilkan balok (lajurnya milik salinan bawah).
   - Pakai `stairRails`/`stairParts` untuk arah (axis/rev); jangan menulis ulang geometri tangga.
2. `MapView.tsx`: layer `bld-3d-stairs` (`fill-extrusion`, `kind == 'step'`, `tier <= 1`) dan `bld-3d-stairs-ghost` (`tier == 2`, opacity rendah) di urutan setelah `bld-3d` dan sebelum dinding. Fitur `step` lewat pipa tier/health yang sudah ada (baris `storeys.map(...)` sekitar line 319) tanpa jalur baru. `stairs-steps` 2D disembunyikan saat `show3d`.
3. `src/mapPalette.ts`: tambah `b3d.step` (+ `curStep` bila perlu) light & dark, sesuai palet Kertas & Kobalt; tidak ada warna mentah di komponen.
4. Tes `tests/storeys3d.test.ts`: tangga lurus 2 lantai → jumlah balok = risers, tinggi naik monoton, puncak = `riseBetween`; landing/U → ada balok bordes di tengah tinggi; salinan teratas → 0 balok; ramp → ≤ 8 balok.

## Gate per worker (wajib, bukti di laporan)

- `npm run typecheck`, `npm run lint` (0 error baru), `npx vitest run` semua lolos. Node host 18 tidak bisa: jalankan di `node:22-alpine` lewat docker bila perlu.
- Screenshot browser 3D (light + dark, 1440 px) gedung yang punya AP dan tangga, slider terurai 0 dan maks, mode Potong. Simpan ke `/tmp/v3-3d-<slice>/`.
- Perf: FPS/frame-time saat orbit 5 detik sebelum vs sesudah (Chrome performance / `requestAnimationFrame` counter) + jumlah fitur source baru. Tidak boleh turun > 10%.
- Satu commit `feat(3d): ...` per slice, tanpa trailer AI. Tidak push, tidak deploy.
- Laporan: `PASS | ISSUES | BLOCKED`, SHA commit, angka fitur, angka FPS, path screenshot.

## Orkestrasi

1. W1 + W2 jalan paralel (worktree terpisah).
2. Merge dua branch ke `feat/v3` (konflik hanya di `MapView.tsx`, hunk berbeda) → gate ulang di hasil merge.
3. Review: Agy Bahar `gemini-4-hydrogen` high (silang model dari W1, silang akun dari W2) atas diff `954461c..HEAD`: bug, perf, slop, konsistensi palet. Semua perbaikan (kecil/besar) → worker fix Agy baru; orkestrator tidak menulis kode. Konflik merge yang butuh kode → Agy.
   - Dropout: worker Agy yang gagal/tanpa hasil di-respawn sekali di akun/model lain, lalu dicatat sebagai gap. Tidak fallback ke Claude.
   - Sebelum merge: cek `git log` body tanpa trailer AI, diff hanya `src/` + `tests/`.
   - Fakta seed: tidak ada gedung yang punya AP sekaligus tangga. Coverage diuji di LTT (`gedung-a`), tangga di MST (`r-mv3gcq4lpdti`) + GKS (`r-mv54sqegoh97`). Port uji: W1 5191, W2 5192, reviewer 5193.
   - Gate perf deterministik = jumlah fitur; FPS opsional (box tanpa GPU).

Status: branch `swarm/3d-coverage` + `swarm/3d-stairs` dibuat di `954461c`; W1 + W2 dikirim 2026-12-02 ~16:50.
4. Deploy alpha/beta, push, PR: tunggu persetujuan bahar.
