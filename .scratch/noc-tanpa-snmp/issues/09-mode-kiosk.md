# 09 Mode layar dinding (kiosk)

Status: resolved
Blocked by: -

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu. Hanya klien.

- Rute `/dinding`: tanpa sidebar dan header (bypass `Shell`), font besar, tema gelap paksa. Isinya bergilir tiap N detik (`?rotasi=30`) antara Ringkasan kesehatan per gedung, peta digital twin (read-only), dan daftar alarm aktif (bila tiket 01 sudah ada; bila belum, kejadian terbaru).
- Tombol layar penuh (Fullscreen API). Kursor disembunyikan setelah diam. Jam dan "terakhir diperbarui". Indikator merah besar bila data basi lebih dari 3x interval polling.
- KEAMANAN: tetap di balik login biasa. Jangan membuat bypass auth atau token di URL. Cukup login sekali dengan akun viewer di PC dinding.
- Tidak ada aksi tulis di layar ini.

Verifikasi: buka `/dinding` di browser, rotasi jalan, tidak ada error konsol, dan tidak memicu render ulang berat (cek memori setelah beberapa putaran).

## Comments

**Ringkasan.** Rute `/dinding` (lazy, tanpa `Shell`, juga saat fallback Suspense). Tema gelap dipaksa lewat state `useTheme` tanpa menulis localStorage; mode asal dipulihkan saat keluar. Tiga panel bergilir tiap `?rotasi=N` detik (bawaan 30, dibatasi 5..3600): Kesehatan gedung (status live asli per gedung), Peta digital twin (`MapView` mode `preview`, editor dimatikan), Kejadian terbaru (perangkat down sekarang + `events` dari `/api/status`). Semua panel tetap terpasang dan hanya disembunyikan (opacity + `inert`), jadi peta WebGL tidak dibuat ulang tiap putaran. Tombol layar penuh (Fullscreen API), kursor dan tombol disembunyikan setelah 3 detik diam, jam + "Terakhir diperbarui", badge merah besar "DATA BASI" bila poll terakhir lebih tua dari 3x interval (10 dtk live, 30 dtk bila metrik dummy), server menandai `stale`, atau poll gagal. `useLive` kini menyimpan `at` (waktu poll terakhir yang berhasil). Tanpa aksi tulis, tanpa token di URL; tetap di balik login biasa.

**Titik sambung tiket 01.** Komponen `Events` di `src/pages/Kiosk.tsx` diberi komentar penanda: setelah `/api/alarms` ada, ganti daftar "Down sekarang" dengan alarm aktif.

**File.** `src/pages/Kiosk.tsx` (baru), `src/kiosk.ts` (baru: `rotasiDetik`, `dataBasi`), `tests/kiosk.test.ts` (baru), `src/App.tsx`, `src/live.ts` (`at`, `LIVE_POLL_MS`), `src/metrics/client.ts` (`at` saat mirror dummy).

**Verifikasi.** typecheck, lint (tanpa warning baru), test 17 file / 106 tes lulus. Chrome headless 1600x900 di `/dinding?rotasi=5`: ketiga panel bergilir, kelas `dark` aktif, kursor tersembunyi setelah diam, hanya 1 canvas, heap setelah GC stabil 15,8 sampai 16,0 MB selama 6 putaran. Konsol: hanya 403 font `@fs` karena `node_modules` worktree berupa symlink di luar root Vite (artefak lingkungan, bukan kode).

**Belum dicek.** Badge "DATA BASI" belum dipicu di browser (logikanya dites unit). Fullscreen belum dicoba di layar fisik. Setelah login, server mengarahkan ke `/`, bukan kembali ke `/dinding`. Belum ada tautan menu ke `/dinding` (dibuka lewat URL).
