# 08 Laporan SLA dan uptime

Status: ready-for-agent
Blocked by: -

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu. Tanpa migrasi.

- `GET /api/sla?days=7|30&by=device|building` (viewer): uptime % = sum(up)/sum(n) dari `rtt_hourly` (retensi 30 hari), RTT rata-rata, jumlah insiden (transisi ke down dari `status_events`), dan durasi down terlama. Gedung dihitung sebagai rata-rata berbobot sampel perangkatnya (ambil gedung dari `readTopo()`). Jam tanpa sampel tidak dihitung sebagai down. Tampilkan "cakupan data %".
- Halaman `/laporan` (tambah di NAV): tabel per gedung, bisa diperluas per perangkat, dengan pemilih 7/30 hari. Target SLA dari env `NETMAP_SLA_TARGET` (bawaan 99.5). Baris di bawah target diberi warna peringatan.
- Ekspor CSV memakai `csvCell` di `src/report.ts` (sudah aman terhadap formula injection). Cetak/PDF cukup lewat `@media print` yang rapi, tanpa library PDF.

Tes: agregasi uptime, bobot gedung, jam kosong, validasi parameter.
