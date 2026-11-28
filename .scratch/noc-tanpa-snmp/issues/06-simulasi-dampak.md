# 06 Simulasi "bagaimana jika" di peta

Status: ready-for-agent
Blocked by: -

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu. Hanya klien. Dampak satu perangkat sudah ada (`impactOf`, `Insights.tsx:224`, `DeviceDetail.tsx`, `Topology.tsx`). Tiket ini memperluasnya, tidak membuat ulang.

- Perluas `impactOf(g, devices, dead, deadLinks = [])`: kabel di `deadLinks` dianggap putus. Pemanggil lama tetap jalan.
- Mode "Simulasi" di Digital twin (tombol di header shell, dekat switch Peta/Topologi): klik perangkat atau kabel di peta/topologi untuk toggle "mati". Pilihan disimpan di state `useAnalysis` (`simDevices`, `simLinks`), bukan di dokumen Yjs. Simulasi TIDAK boleh mengubah data peta atau tersinkron ke pengguna lain.
- Hasil: perangkat terdampak disorot, panel kecil menampilkan jumlah perangkat, gedung terdampak, dan kabel hilang. Tombol "Reset". Keluar dari mode simulasi = bersihkan sorotan.
- Penanda jelas "MODE SIMULASI" agar tidak dikira insiden nyata.

Tes: `impactOf` dengan deadLinks (putus satu dari dua kabel paralel tidak memberi dampak, putus bridge memberi dampak).
