# 06 Simulasi "bagaimana jika" di peta

Status: resolved
Blocked by: -

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu. Hanya klien. Dampak satu perangkat sudah ada (`impactOf`, `Insights.tsx:224`, `DeviceDetail.tsx`, `Topology.tsx`). Tiket ini memperluasnya, tidak membuat ulang.

- Perluas `impactOf(g, devices, dead, deadLinks = [])`: kabel di `deadLinks` dianggap putus. Pemanggil lama tetap jalan.
- Mode "Simulasi" di Digital twin (tombol di header shell, dekat switch Peta/Topologi): klik perangkat atau kabel di peta/topologi untuk toggle "mati". Pilihan disimpan di state `useAnalysis` (`simDevices`, `simLinks`), bukan di dokumen Yjs. Simulasi TIDAK boleh mengubah data peta atau tersinkron ke pengguna lain.
- Hasil: perangkat terdampak disorot, panel kecil menampilkan jumlah perangkat, gedung terdampak, dan kabel hilang. Tombol "Reset". Keluar dari mode simulasi = bersihkan sorotan.
- Penanda jelas "MODE SIMULASI" agar tidak dikira insiden nyata.

Tes: `impactOf` dengan deadLinks (putus satu dari dua kabel paralel tidak memberi dampak, putus bridge memberi dampak).

## Comments
- `impactOf(g, devices, dead, deadLinks = [])` sudah masuk di commit tiket 05 (dampak bridge membutuhkannya). Traversal per kabel, jadi putus satu dari dua kabel paralel tidak memutus jalur. Pemanggil lama tidak berubah.
- `src/analysis.ts`: state lokal `useAnalysis` `sim`, `simDevices`, `simLinks`, `setSim`, `toggleSimDevice`, `toggleSimLink`, `resetSim`. Tidak menyentuh dokumen Yjs maupun `useMapStore.select`, jadi tidak tersinkron ke pengguna lain. `setSim` (masuk/keluar) dan `resetSim` membersihkan sorotan.
- `src/pages/DigitalTwin.tsx`: tombol "Simulasi" di header di samping Peta/Topologi (disembunyikan saat mengedit). Panel "MODE SIMULASI" (kuning, di bawah tengah) berisi jumlah perangkat mati/kabel putus, perangkat terdampak, gedung terdampak, kabel hilang, tombol Reset dan Keluar. Sorotan dampak lewat `useAnalysis().set`. Masuk mode edit atau meninggalkan halaman = keluar simulasi.
- `src/components/MapView.tsx`: dalam simulasi, klik perangkat/kabel = toggle mati (layer `links-hit` ikut interaktif), tanpa memilih perangkat atau pindah gedung. `src/components/Topology.tsx`: klik node/edge = toggle mati dalam simulasi.
- Tes `tests/spof.test.ts`: deadLinks kabel paralel (tanpa dampak), deadLinks bridge (berdampak), pemanggil lama, toggle/reset/keluar state simulasi.
- Verifikasi: typecheck, lint (hanya warning lama), `npm test` 17 file / 112 tes lulus. Browser (data uji data-0506): Simulasi aktif, klik Switch 2 di topologi = "1 mati · 7 perangkat terdampak · 1 gedung · 9 kabel hilang", sorotan tampil di topologi dan peta, Reset mengosongkan, Keluar menghapus panel.
- Belum dicek di browser: klik perangkat/kabel langsung di kanvas peta MapLibre (headless tidak punya koordinat piksel perangkat; jalurnya sama dengan klik topologi via `useAnalysis`), dan klik edge di topologi. Tidak dicek dengan dua pengguna bersamaan, tetapi simulasi tidak menulis ke Yjs/awareness.
