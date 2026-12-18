# Brief untuk agent cloud: lanjutkan migrasi Next + Tailwind

Repo: `bahawww/campus-netmap`. Kerja di branch `feat/next-tailwind`. Baca dulu, berurutan:

1. `.scratch/next-tailwind/HANDOFF.md`: keadaan terakhir, apa yang selesai dan belum, tabel branch.
2. `.scratch/next-tailwind/PLAN.md`: rencana Fase 0–5.
3. `.scratch/next-tailwind/F3-BRIEF.md`: aturan port slice Fase 3.
4. `.scratch/next-tailwind/WORKER-RULES.md`: aturan worker. Bagian docker, path `/opt/...` dan `/tmp/f3-sN-*` khusus mesin lokal; di cloud, abaikan bagian itu dan pakai Node 22 langsung.
5. `docs/migration/` (PORTING, primitives-api), `docs/design-rules.md`, `docs/tailwind-tokens.md`, `docs/testing.md`.

Kalau `graphify-out/graph.json` ada dan `graphify` terpasang, jalankan `graphify query "<pertanyaan>"` sebelum grep atau membaca file sumber.

## Perbedaan cloud dengan mesin lokal

- Tidak ada akses ke VPS, container docker `campus-netmap*`, data live, atau alpha.louvre.my.id. **Jangan deploy.** Deploy alpha/beta/prod tetap dikerjakan owner di VPS (atau lewat workflow manual `Deploy (manual)`, hanya bila owner minta).
- Node 22 wajib (`node server/index.ts` butuh type stripping). Pasang deps dengan `npm ci`.
- Playwright: `npx playwright install --with-deps chromium` sebelum e2e.
- Harness paritas `scripts/parity/run.sh` butuh docker. Bila docker tidak ada, lewati paritas dan tulis itu di laporan. Jangan mengarang hasil paritas.
- Jangan baca isi `node_modules/**`. Untuk API library, pakai dokumentasi resmi (Context7 bila ada).

## Tugas, berurutan

1. Merge slice Fase 3 putaran 1 ke `feat/next-tailwind` dengan urutan `f3/s3`, `f3/s1`, `f3/s2`, `f3/s5`, `f3/s7`.
   - Konflik `tests/radius.test.ts`: ambil versi `feat/next-tailwind` (skala dibaca dari `@theme` di `app/globals.css`).
   - `f3/s7` commit teratas (50654e36) adalah WIP yang mengubah `src/ui/*`, `app/globals.css`, codemod dan penjaga di luar kepemilikan slice editor. Tinjau per file. Pertahankan hanya yang dibutuhkan editor dan tidak merusak slice lain.
   - Konflik `app/dev/ui/registry.tsx`: gabungkan kedua sisi.
2. Tambah token yang diminta: `--color-border-warning` dan `@utility` panah `summary` (pengganti `.nm-summary` di `src/components/mapChrome.css`). Satu blok `@theme static` saja; tes penjaga menegakkannya. Rapikan CSS dobel yang disebut di HANDOFF.
3. Gerbang, semua harus lolos:
   - `npm run typecheck`
   - `npm run lint` (0 error)
   - `npx vitest run --maxWorkers=4 --testTimeout=120000`
   - `npm run build`
   - `npm run test:e2e` (konkurensi rendah bila flaky: `--workers=2`)
   Cek dulu apakah 7 e2e yang gagal di HANDOFF juga gagal di base `origin/alpha`. Bila iya, catat sebagai sudah ada sebelumnya. Bila tidak, perbaiki.
4. Push `feat/next-tailwind`. Buka PR `feat/next-tailwind` ke `alpha`, **jangan merge**. Owner yang merge dan deploy.
5. Bila owner minta lanjut: Fase 3 putaran 2, lalu Fase 4, sesuai PLAN dan HANDOFF. Satu PR per langkah besar, ke `feat/next-tailwind`. Fase 5 (beta/prod) tidak dikerjakan agent cloud.

## Aturan keras

- Jangan push ke `alpha`, `beta`, atau `main`. Jangan force-push branch mana pun.
- Commit sebagai `bahawww <130915995+bahawww@users.noreply.github.com>`.
- Tanpa atribusi AI: tanpa `Co-Authored-By`, tanpa "Generated with", tanpa tautan sesi, di commit, merge maupun PR.
- Pesan commit dan PR dalam bahasa Indonesia, gaya Conventional Commits seperti riwayat repo.
- Tanpa rahasia di file atau commit.
- Desain: grid 4 px, tanpa nilai arbitrer Tailwind (`[...]`), tanpa hex di komponen, hanya token di `app/globals.css`. Gaya Apple putih/hitam bersih, tanpa glass. Semua layar di dalam Shell, tanpa halaman terpisah atau overlay bertumpuk.
- Komponen yang masih menerima `xstyle` dari slice lain: pertahankan `xstyle`, tambah `className`, tandai `// transisi Fase 4: hapus xstyle`.
- Ubah tes yang rusak karena port, jangan hapus.

## Laporan akhir

Format: `PASS`, `ISSUES`, atau `BLOCKED`. Sertakan SHA commit, URL PR, hasil tiap gerbang (angka lolos/gagal), dan apa yang dilewati beserta alasannya.
