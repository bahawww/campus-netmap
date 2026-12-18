# Fase 3 — port gaya: StyleX → Tailwind, Astryx → src/ui (brief bersama 7 slice)

Baca dulu `/opt/campus-netmap/.scratch/next-tailwind/WORKER-RULES.md` (wajib). Rencana: `PLAN.md` Fase 3.

## Tujuan
Setiap berkas di slice kamu berhenti memakai `@stylexjs/*` dan `@astryxdesign/*`. Tampilan dan perilaku SAMA dengan alpha sekarang (`fd82903d`). Router TIDAK diubah di ronde ini (`src/router.ts` tetap; rute Next datang di ronde berikut).

## Alat (pakai, jangan bikin ulang)
- Resep + tabel token: `docs/migration/PORTING.md`. Peta token: `docs/tailwind-tokens.md`.
- Codemod: `node scripts/migrate/stylex-to-tw.ts --write --components <berkas...>` (Node 22 via Docker). Lalu selesaikan setiap `// TODO(tw):` dengan tangan. Tidak boleh ada `TODO(tw)` atau impor StyleX/Astryx tersisa di slice kamu.
- API primitif pengganti Astryx: `docs/migration/primitives-api*.md` (rename mekanis tercantum: `xstyle`→`className`, `controlXstyle`→`controlClassName`, dll.). Primitif: `src/ui/index.ts`.
- Paritas piksel: `scripts/parity/run.sh fd82903d <outDir> [rute...]` (baca kepala skrip; `HOOKS=file.cjs` untuk keadaan interaksi seperti panel terbuka, menu, editor). Jalankan untuk rute yang disentuh slice kamu, plus keadaan interaksi penting.

## Aturan transisi (supaya 7 slice bisa paralel)
- Komponen yang diekspor dan dulu menerima prop `xstyle` (StyleX) dari berkas di slice LAIN: tetap terima `xstyle` sementara (terapkan lewat `stylex.props` digabung dengan className) DAN tambahkan `className`. Tandai baris itu `// transisi Fase 4: hapus xstyle`. Itu satu-satunya StyleX yang boleh tersisa. Kalau semua pemanggilnya ada di slice kamu, langsung `className` saja.
- Modul gaya bersama (`src/styles/*`, `src/shell/shell.stylex.ts`, `src/components/editor/kit/k*`, `src/formwork/*.stylex.ts`, `src/themes/**`, `src/astryx-*.ts`) JANGAN dihapus/diubah kecuali brief slice menyebutnya; Fase 4 yang mencabut.
- JANGAN edit `app/globals.css` atau `tests/tailwind/rules.ts` (dipegang integrator). Bila butuh token/utilitas baru: pakai yang ada; bila sungguh tidak ada, tulis di laporan (nama, nilai, alasan) dan sementara pakai `style={{}}` dengan `var(--token)` yang sudah ada.
- Selektor CSS lama yang menempel ke kelas Astryx (`.astryx-*` di `src/styles/astryx-pins.css`, `src/index.css`, `src/mapPhone.css`, dll.) dan dipakai elemen di slice kamu: ganti dengan kelas Tailwind di elemen, lalu hapus aturan CSS lama yang tidak lagi dipakai siapa pun (cek grep seluruh `src/`).
- Tes yang memeriksa StyleX/Astryx untuk berkas kamu: tulis ulang agar memeriksa perilaku/kelas baru, jangan dihapus tanpa pengganti.
- Kepemilikan berkas ketat: hanya berkas di daftar slice + tes yang khusus untuk berkas itu. Berkas lain perlu diubah? Tulis di laporan.

## Gerbang (wajib sebelum lapor)
typecheck, lint 0 error, vitest penuh hijau, `next build`, e2e penuh (`npx playwright test` di image playwright, kedua project), paritas piksel rute slice: desktop 1440 dan 390 sentuh, terang dan gelap, plus keadaan interaksi. Target: 0 px di luar derau base-vs-base; setiap selisih dijelaskan (dan diperbaiki bila nyata).
Laporan per WORKER-RULES + tabel paritas + daftar token yang dibutuhkan + sisa `xstyle` transisi (berkas:baris).
