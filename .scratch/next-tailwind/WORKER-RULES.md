# Aturan semua worker (Fase 2–4 migrasi Next + Tailwind)

Baca seluruh berkas ini sebelum kerja. Rencana induk: `/opt/campus-netmap/.scratch/next-tailwind/PLAN.md`.

## Lokasi
- Kerja HANYA di worktree yang disebut brief (`/opt/campus-netmap/.worktrees/<nama>`), di branch yang sudah di-checkout di sana. Jalankan `git rev-parse HEAD` di awal dan cantumkan di laporan.
- JANGAN build, checkout, atau edit di `/opt/campus-netmap` (checkout prod) atau worktree lain.
- JANGAN sentuh container/image Docker bernama `campus-netmap*` (alpha/beta/prod). JANGAN `pkill -f`. JANGAN push ke remote.
- JANGAN baca isi `node_modules/**` untuk dokumentasi. Untuk API pustaka (Tailwind v4, Next 16, Radix), pakai Context7 (`mcp__claude_ai_Context7__*`).
- Proyek punya graph: jalankan `graphify query "<pertanyaan>"` sebelum grep/baca berkas untuk pertanyaan kode; baca berkas mentah hanya pada baris yang sudah ditemukan.

## Node dan tes
- Node host 18 tidak cocok. Semua perintah node lewat Docker, TANPA `--network host` (tiap container punya jaringan sendiri, jadi port tidak bentrok dengan worker lain):
  `docker run --rm -u $(id -u):$(id -g) -e HOME=/tmp -v $PWD:/w -w /w node:22 npm run typecheck`
- Browser/Playwright: image `mcr.microsoft.com/playwright:v1.66.0-noble` (sudah ada lokal), cara yang sama: `docker run --rm -u $(id -u):$(id -g) -e HOME=/tmp -v $PWD:/w -w /w mcr.microsoft.com/playwright:v1.66.0-noble npx playwright test ...`.
- `node_modules` di worktree adalah hardlink bersama. JANGAN `npm install` kecuali brief mengizinkan; kalau harus, jalankan dulu `rm -rf node_modules && npm ci` di worktree sendiri.
- Gerbang sebelum lapor: `npm run typecheck`, `npm run lint` (0 error), `npx vitest run` (seluruhnya hijau), `npx next build` sukses. e2e penuh: `npx playwright test` di image playwright (opsional per worker; wajib bila brief menyebut).
- Server lokal untuk screenshot: `npx next build` lalu `NODE_ENV=production NETMAP_DATA=/tmp/nmdata PORT=5173 node server/index.ts` di container yang sama dengan Playwright (data kosong otomatis di-seed demo). Login demo: lihat `e2e/fixtures` dan `e2e/serve.ts` (field form `user`/`pass`, header Origin harus cocok host).

## Aturan desain (wajib)
- `docs/design-rules.md`: kelipatan 4 px, skala tipe/ketebalan/radius tertutup, target sentuh 44 px di `coarse`, satu h1 per halaman, tanpa overlay bertumpuk, tanpa glass. Paritas dulu: tampilan harus sama dengan sekarang.
- Tema Tailwind: `app/globals.css` (`@theme`, skala bawaan dibuang). Peta token lama ke kelas: `docs/tailwind-tokens.md`. Tanpa nilai arbitrer (`[13px]`, `[#abc]`), tanpa hex/rgb di komponen. Tes penjaga: `tests/tailwind/`.

## Git
- Commit sering, pesan gaya repo (Indonesia, conventional: `style(ui): ...`, `feat(ui): ...`, `test: ...`).
- Commit sebagai: `git -c user.name=bahawww -c user.email=130915995+bahawww@users.noreply.github.com commit ...`
- DILARANG trailer `Co-Authored-By`, baris "Generated with", atau atribusi AI apa pun.
- Tes penjaga yang dihapus harus diganti tes setara di commit yang sama; sebut keduanya di laporan.

## Laporan akhir (singkat, tanpa dump)
- Status `PASS` / `ISSUES` / `BLOCKED`.
- `HEAD` awal dan akhir (SHA), daftar commit.
- Angka gerbang: typecheck, lint (error/warning), vitest (file/tes), next build, e2e bila dijalankan, diff piksel bila diukur (metode: viewport, tema, rute, ambang).
- Berkas yang disentuh di luar kepemilikan brief (seharusnya nol) dan alasannya.
- Masalah yang bisa dibuktikan: semua, bukan hanya yang pertama. Yang tidak diverifikasi: sebut terang.
