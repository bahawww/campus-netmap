# NOC tanpa SNMP

Status: ready-for-agent
Dibuat: 2026-11-28

## Tujuan
Membuat Campus Netmap layak dipakai sebagai NOC dan digital twin hanya dengan data yang sudah ada:
status up/down + RTT (ping/probe/LibreNMS di `server/monitor.ts`), riwayat `status_events` dan `rtt_hourly`,
dokumen peta Yjs (gedung, perangkat, kabel, `ports`, `model`), dan graf topologi (`src/analysis.ts`).
Polling SNMP tidak termasuk.

## Fakta kode yang harus diketahui setiap agen
- Server: `server/*.ts`, Node 22 + `node:sqlite` (`server/db.ts`). Skema berubah HANYA lewat entri baru di akhir array `MIGRATIONS`. Jangan pernah mengubah entri lama.
- Image produksi (`Dockerfile`) hanya menyalin `server/`, `dist/`, `public/data`. Kode server DILARANG import runtime dari `src/` (boleh `import type`). Logika yang dipakai server dan klien diletakkan di `server/` lalu di-import dari klien, atau diduplikasi kecil dengan tes.
- Auth: `server/auth.ts`. `reqUser(req)` dan `can(user, 'editor')`. Semua `/api` sudah di balik login. Aksi tulis minimal `editor`, aksi admin minimal `admin`.
- Notifikasi: `notify(line, log)` di `server/monitor.ts` (Telegram, dibatch 30 detik).
- Retensi: `rtt_hourly` 30 hari (`KEEP_HOURS`), `status_events` dipangkas ke `MAX_EVENTS`.
- Analisis graf: `buildGraph`, `impactOf`, `shortestPath` di `src/analysis.ts` (graphology). Sorotan peta lewat `useAnalysis().set({ kind, devices, links })`.
- UI shell: `src/shell/Shell.tsx` (menu `NAV`), router `src/router.ts`, rute di `src/App.tsx`, komponen formwork di `src/formwork/`.
- Halaman metrik di `src/pages/*` membaca `/api/twin/*` (provider dummy). Fitur baru di sini memakai data ASLI, bukan dummy.
- Tes: `tests/*.test.ts` (vitest). Perintah verifikasi: `npm run typecheck && npm run lint && npm test`.
- Build/test butuh Node 22. Bila Node host tidak cocok, jalankan lewat docker `node:22`.

## Aturan bersama (berlaku untuk setiap tiket)
1. Kerjakan di worktree beta/fitur, bukan `main`. Jangan deploy ke prod.
2. Perubahan sekecil mungkin. Pakai pola dan komponen yang sudah ada. Tanpa dependency baru kecuali tiket menyebutnya.
3. Logika baru yang tidak sepele (parser, graf, agregasi, izin) wajib punya tes di `tests/`.
4. Validasi input di setiap endpoint (tipe, panjang, rentang waktu). Cek izin di server, bukan hanya menyembunyikan tombol.
5. Teks UI berbahasa Indonesia, gaya sama dengan halaman sekitar.
6. Selesai = typecheck, lint, dan tes lulus, plus satu cek di browser pada halaman yang disentuh.
7. Commit kecil per tiket, pesan Indonesia gaya repo (`feat(alarm): ...`). Tanpa trailer Co-Authored-By atau atribusi AI.
8. Di akhir, tambahkan `## Comments` di file tiket: ringkasan perubahan, file disentuh, hasil verifikasi, dan yang belum dicek.

## Urutan dan ketergantungan
Tiket yang menyentuh `server/db.ts` + `server/monitor.ts` (01, 02, 03, 04, 10) dikerjakan BERURUTAN, karena migrasi memakai nomor urut.

| Gelombang | Tiket | Catatan |
|---|---|---|
| 1 | 01 Alarm inti | fondasi 02, 03, 04 |
| 1 (paralel, hanya klien) | 05 SPOF, 06 Simulasi, 09 Kiosk, 11 Kapasitas port | tidak menyentuh DB |
| 2 | 02 Maintenance, lalu 04 Root cause | setelah 01 |
| 2 (paralel) | 07 Time travel, 08 SLA | baca saja, tanpa migrasi (07 boleh menaikkan retensi) |
| 3 | 03 Eskalasi, lalu 10 Audit log | 03 butuh 01 + 02 |

## Di luar cakupan
Polling SNMP, syslog/trap, klien WiFi, sensor lingkungan, discovery LLDP.
