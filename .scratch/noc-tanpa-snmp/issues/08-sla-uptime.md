# 08 Laporan SLA dan uptime

Status: resolved
Blocked by: -

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu. Tanpa migrasi.

- `GET /api/sla?days=7|30&by=device|building` (viewer): uptime % = sum(up)/sum(n) dari `rtt_hourly` (retensi 30 hari), RTT rata-rata, jumlah insiden (transisi ke down dari `status_events`), dan durasi down terlama. Gedung dihitung sebagai rata-rata berbobot sampel perangkatnya (ambil gedung dari `readTopo()`). Jam tanpa sampel tidak dihitung sebagai down. Tampilkan "cakupan data %".
- Halaman `/laporan` (tambah di NAV): tabel per gedung, bisa diperluas per perangkat, dengan pemilih 7/30 hari. Target SLA dari env `NETMAP_SLA_TARGET` (bawaan 99.5). Baris di bawah target diberi warna peringatan.
- Ekspor CSV memakai `csvCell` di `src/report.ts` (sudah aman terhadap formula injection). Cetak/PDF cukup lewat `@media print` yang rapi, tanpa library PDF.

Tes: agregasi uptime, bobot gedung, jam kosong, validasi parameter.

## Comments
Selesai, tanpa migrasi. `server/db.ts` dan `server/monitor.ts` tidak disentuh.

- `server/sla.ts` (baru): plugin `GET /api/sla?days=7|30&by=device|building` (viewer, di balik gerbang login). Uptime = SUM(up)/SUM(n) dari `rtt_hourly` (jam tanpa sampel tidak ikut, bukan down). RTT rata-rata = SUM(rtt_sum)/SUM(rtt_n). Insiden = transisi ke down di `status_events`, memperhitungkan status terakhir sebelum jendela. Down terlama: down yang belum pulih dihitung sampai sekarang, down sejak sebelum jendela dihitung dari awal jendela. Cakupan data = jam bersampel / jam jendela. Gedung = rata-rata berbobot sampel perangkatnya (gedung dari `readTopo()`); perangkat yang tak ada di peta masuk "Tanpa gedung". Parameter lain ditolak 400. Target dari `NETMAP_SLA_TARGET` (bawaan 99.5, nilai tidak valid jatuh ke bawaan), dikirim di respons.
- `server/plugins.ts`: daftarkan `sla()`.
- `src/pages/Laporan.tsx` (baru), rute `/laporan` di `src/App.tsx`, menu "Laporan" di `src/shell/Shell.tsx`: tabel per gedung, bisa diperluas per perangkat (tautan ke detail), pemilih 7/30 hari, baris di bawah target berlatar peringatan, tombol Ekspor CSV dan Cetak.
- `src/report.ts`: `exportSlaCsv` memakai `csvCell`.
- Cetak: varian `print:` Tailwind (rail, header, tombol disembunyikan; main tanpa overflow) di Shell dan halaman, tanpa library PDF.
- `tests/sla.test.ts`: agregasi uptime, bobot gedung, jam kosong + down sebelum jendela, validasi parameter dan target.

Verifikasi: `npm run typecheck && npm run lint && npm test` lulus (129 tes, tanpa warning lint baru). Browser (Chrome headless, data seed di direktori scratch): /laporan 7 dan 30 hari, perluas gedung, emulasi media print, viewport 390px. `/api/sla?days=14` dan `?by=x` membalas 400.

Belum dicek: klik Ekspor CSV di browser (unduhan) dan cetak sungguhan ke kertas/PDF. Insiden bisa kurang dari sebenarnya bila `status_events` sudah dipangkas `MAX_EVENTS`.
