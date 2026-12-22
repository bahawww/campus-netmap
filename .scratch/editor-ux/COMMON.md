# Aturan bersama worker editor-ux (wajib dibaca utuh)

Plan: `/opt/campus-netmap/.scratch/editor-ux/PLAN.md` (baca §2–§4 dan slice kamu). Mockup: `/opt/campus-netmap/.scratch/editor-ux/editor-mockup.html` dan `mockup-*.png` di folder yang sama. Bukti lama: `evidence/*.png`.
Keputusan pemilik sudah final: tata letak A (Lapisan kiri, Properti kanan), sidebar aplikasi jadi rail ikon saat edit. Jangan diubah.

## Repo dan isolasi
- Kerja HANYA di worktree yang diberikan ke kamu. Perintah pertama: `cd <worktree>` lalu `git checkout -B <branch-kamu> editor-ux` (branch `editor-ux` = integrasi; worktree berbagi ref dengan repo utama).
- Jangan sentuh `/opt/campus-netmap` (checkout alpha), `/opt/campus-netmap-ux` (integrasi, milik orkestrator), `/opt/campus-netmap-beta`, atau container `campus-netmap`, `campus-netmap-alpha`, `campus-netmap-beta`, `netmap-uxlab`. Tanpa git push, PR, deploy.
- Jangan pernah build di `/opt/campus-netmap`.
- Commit di branch sendiri. Pesan gaya repo, Bahasa Indonesia: `feat(editor): ...` / `fix(editor): ...`. DILARANG trailer Co-Authored-By, "Generated with", atau atribusi AI apa pun. `git add` path eksplisit saja (jangan `-A`, jangan `public/data`, jangan `.scratch`, jangan `graphify-out`).

## Proyek
- React 19 + TS + Vite 8, MapLibre (react-map-gl), zustand, Yjs, Tailwind v4, desain sistem Astryx `@astryxdesign/core@0.7.17`. Teks UI Bahasa Indonesia, singkat dan spesifik. Komentar kode pendek, Bahasa Indonesia, hanya "kenapa".
- Graph: jalankan `graphify query "<pertanyaan>"` sebelum grep/baca file pertama; `graphify explain`/`graphify path` untuk relasi. Baca file mentah hanya baris yang sudah ditunjuk.
- Satu aksi pengguna = satu langkah undo (lihat `src/dataStore.ts` `edit()`), sama seperti sekarang.
- Hanya UI. DILARANG field data baru, kind Y.Map baru, migrasi. Preferensi per pengguna di `localStorage` dalam try/catch.
- API Astryx: baca tipe di `node_modules/@astryxdesign/core/dist/<Komponen>/*.d.ts` setelah `npm ci` di docker (lihat Gate), atau pakai skill `astryx`. Jangan menebak prop.
- Warna hanya token `--color-*`. Radius ikut `docs/ui-radius.md`. Ikon hanya dari `src/icons.ts` (Solar linear; tambah ekspor di sana kalau perlu, pola sama).
- Tanpa halaman baru, modal, atau overlay bertumpuk. Popover yang boleh hanya yang sudah ada: menu klik kanan, palette Ctrl+K, tooltip, daftar pilihan Selector. Varian alat tampil sebaris.
- Aksesibel: label/aria, bisa keyboard, focus-visible, `pointer-coarse:min-h-11`.
- Anti slop: tanpa gradien, emoji, glow, label generik, placeholder/TODO, ekspor tak terpakai, kode mati. Jangan tinggalkan kode lama yang sudah digantikan: hapus.

## Gate (hijau sebelum commit; host Node 18 rusak, selalu docker)
```
docker run --rm --user 1000:1000 -e HOME=/tmp -e npm_config_cache=/npmc -e NETMAP_USER=x -e NETMAP_PASS=x \
  -v /tmp/claude-1000/npmcache:/npmc -v "$PWD":/w -w /w node:22 \
  sh -c 'npm ci --no-audit --no-fund >/dev/null 2>&1 && npm run typecheck && npm run lint && npm test'
```
Baseline: typecheck bersih, lint 0 error (38 warning), 168 file / 1190 tes lulus. Jumlah tes boleh naik, tidak boleh ada yang gagal. Tes yang memakai label/role lama diperbarui, bukan dihapus. Tambah tes untuk logika baru.

## Lab browser (kalau slice kamu butuh cek visual)
- Build image dari worktree kamu: `docker build -t campus-netmap:ux-<w> .` (beberapa menit).
- Data: `cp -a /tmp/claude-1000/-opt-campus-netmap/4bca7dc3-1675-42ed-b1e7-8dd08bf1c698/scratchpad/lab /tmp/claude-1000/uxlab-<w>` (salinan alpha; jangan pernah pakai data live).
- Jalankan: `docker run -d --name uxlab-<w> -p 127.0.0.1:<port>:5173 -e NETMAP_DATA=/data -v /tmp/claude-1000/uxlab-<w>:/data campus-netmap:ux-<w>`. Login `uilab`, password ada di file `/tmp/claude-1000/-opt-campus-netmap/4bca7dc3-1675-42ed-b1e7-8dd08bf1c698/scratchpad/tools/labpass` (mount read-only ke container Playwright; jangan cetak, jangan salin ke repo).
- Playwright: contoh lengkap di `/opt/campus-netmap/.scratch/editor-ux/tools/ed.mjs` (login, masuk edit, screenshot) dan `perf.mjs`; jalankan dengan image `mcr.microsoft.com/playwright:v1.56.1-noble` seperti baris docker di bawah. Detektor tata letak: `/opt/campus-netmap/.scratch/layout-polish/tools/detect.js` (fungsi in-page, kembalikan array temuan).
```
docker run --rm --network host --ipc host --user 1000:1000 -e HOME=/tmp -e BASE_URL=http://127.0.0.1:<port> \
  -v <outdir>:/out -v <dir-skrip>:/tools:ro -v /tmp/claude-1000/-opt-campus-netmap/4bca7dc3-1675-42ed-b1e7-8dd08bf1c698/scratchpad/tools/labpass:/secret/labpass:ro \
  -v /tmp/claude-1000/-opt-campus-netmap/4bca7dc3-1675-42ed-b1e7-8dd08bf1c698/scratchpad/pwcache:/tmp/w \
  mcr.microsoft.com/playwright:v1.56.1-noble sh -c 'cd /tmp/w && cp /tools/<skrip>.mjs . && node <skrip>.mjs'
```
- Lihat screenshot kamu sendiri (Read file PNG) dan perbaiki sebelum lapor. Hapus container lab kamu (`docker rm -f uxlab-<w>`) dan image-nya sebelum selesai.

## Laporan akhir (pesan terakhir kamu)
`PASS` / `ISSUES` / `BLOCKED`, branch + SHA commit, file yang diubah, hunk di file bersama (file:baris + tujuan), hasil gate (angka tes), screenshot yang kamu lihat (path), keputusan yang kamu ambil, dan apa yang TIDAK bisa kamu verifikasi.
