# NetTwin v3: editor peta, digital twin 3D, UI baru

Status: ready-for-agent. Base: `feat/v3` (dari `origin/beta` 48f767d). PR akhir ke `beta`.

## Keputusan owner (2026-12-02, grill + mockup)
- Layout workspace: **A. Kanvas penuh**. Peta penuh layar; panel lapisan kiri (mengambang, bisa diciutkan), inspektur kanan hanya saat ada pilihan, dok alat bawah tengah, tumpukan lantai di tepi kanan. Tanpa overlay bertumpuk, tanpa halaman terpisah.
- 3D: **Lantai terurai** sebagai bawaan (celah antar lantai bisa diatur, dinding ruangan berdiri, lantai aktif paling tegas, kabel naik antar lantai). Tembus pandang dan potong lantai boleh jadi toggle.
- Login: **kartu tengah di atas garis kontur** (CSS/SVG murni, tanpa data kampus sebelum login).
- Palet: **Kertas & Kobalt**. Terang: dasar putih kertas `#FBFAF6`, permukaan `#ECEBE4`, tinta `#191C24`, aksen kobalt tua `#2B4FD6`, bahaya `#C2413A`. Gelap: turunan yang sama (tinta jadi dasar, kobalt lebih terang untuk kontras).

## Gelombang kerja (pemilik file eksklusif per worker)
### Gelombang 1
- W1 3D dasar (Sonnet): lantai bertebal + dinding ruangan + eksagerasi vertikal lewat `elevation()` + kontras light mode. Pemilik: `MapView.tsx` (bagian 3D), `links.ts`, blok 3D `mapPalette.ts`. Branch `feat/v3-3d`.
- W2 Token + login (Sonnet): palet Kertas & Kobalt di `src/formwork/tokens.css` (terang+gelap), warna dasar `mapPalette.ts` (bukan blok 3D), halaman login `server/auth.ts`. Branch `feat/v3-tokens`.
- R1 Riset (Agy Bahar, Neon medium): selesai, `/tmp/netmap-research/REPORT.md`.

### Gelombang 2 (setelah W1+W2 masuk `feat/v3`)
- W3 Layout A (Sonnet): `DigitalTwin.tsx`, `Toolbar.tsx`, `EditorPanel.tsx`, `FloorSwitcher.tsx`, `src/shell/*`. Tidak menyentuh `MapView.tsx`.
- W4 Twin 3D lanjutan (Sonnet): slider urai (E), jejak jalur kabel + animasi aliran, kartu hover perangkat 3D, bookmark kamera. Pemilik `MapView.tsx`, `cables3d.ts`, `labels3d.ts`, file baru `twin3d*`.
- W5 Editor lanjutan (Sonnet): denah latar (gambar) dengan 4 pin sudut + opasitas, panduan pintar saat seret. Komponen baru `UnderlayLayer.tsx`, satu baris mount di MapView (koordinasi dengan W4).
- W6 Halaman lain (Haiku): terapkan token baru ke halaman non-peta, state kosong/galat/skeleton, fokus, target 44px.
- W7 Performa (Agy Nadhif, Hydrogen medium): ukur payload awal + chunk, pastikan three.js hanya dimuat saat 3D, laporan angka sebelum/sesudah.

### Gelombang 3
- Review anti-slop + thermo-nuclear, deslop, gerbang `scripts/ui-gate.sh`, screenshot terang/gelap/390px, deploy alpha :5175 lalu beta :5174 dengan backup. Prod :5173 tidak disentuh.

## Aturan semua worker
- Jangan build/checkout di `/opt/campus-netmap` (prod). Jangan sentuh container.
- Commit tanpa Co-Authored-By atau atribusi AI.
- Bukti: typecheck, lint, vitest, screenshot. Laporkan yang tidak diverifikasi.

## Baseline performa
- Payload awal terakhir tercatat 527 KB (2026-12-01). Angka baru diukur W7.
