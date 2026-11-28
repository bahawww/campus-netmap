# 05 Deteksi SPOF dan redundansi

Status: ready-for-agent
Blocked by: -

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu. Hanya klien, tanpa perubahan DB.

- Fungsi murni `findSpof(g)` di `src/analysis.ts`: articulation points (perangkat) dan bridges (kabel) pada graf dari `buildGraph`. Algoritma Tarjan iteratif (hindari rekursi dalam). Graf multi: dua kabel paralel antara dua perangkat BUKAN bridge.
- Untuk setiap SPOF, hitung dampaknya dengan `impactOf` yang sudah ada, lalu urutkan dari dampak terbesar.
- UI: panel "Risiko redundansi" di halaman Digital twin (`src/pages/DigitalTwin.tsx` atau panel `Insights.tsx`, ikuti pola yang ada). Isinya daftar "Gedung X hanya punya 1 uplink (kabel L)" dan "sw-Y titik tunggal: 14 perangkat". Klik item = sorot di peta lewat `useAnalysis().set`.
- Ringkasan angka di Ringkasan (`Overview.tsx`): jumlah SPOF.

Tes: rantai linear (semua node tengah SPOF), cincin (tidak ada SPOF), kabel paralel, graf terputus.
