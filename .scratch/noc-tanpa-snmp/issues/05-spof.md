# 05 Deteksi SPOF dan redundansi

Status: resolved
Blocked by: -

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu. Hanya klien, tanpa perubahan DB.

- Fungsi murni `findSpof(g)` di `src/analysis.ts`: articulation points (perangkat) dan bridges (kabel) pada graf dari `buildGraph`. Algoritma Tarjan iteratif (hindari rekursi dalam). Graf multi: dua kabel paralel antara dua perangkat BUKAN bridge.
- Untuk setiap SPOF, hitung dampaknya dengan `impactOf` yang sudah ada, lalu urutkan dari dampak terbesar.
- UI: panel "Risiko redundansi" di halaman Digital twin (`src/pages/DigitalTwin.tsx` atau panel `Insights.tsx`, ikuti pola yang ada). Isinya daftar "Gedung X hanya punya 1 uplink (kabel L)" dan "sw-Y titik tunggal: 14 perangkat". Klik item = sorot di peta lewat `useAnalysis().set`.
- Ringkasan angka di Ringkasan (`Overview.tsx`): jumlah SPOF.

Tes: rantai linear (semua node tengah SPOF), cincin (tidak ada SPOF), kabel paralel, graf terputus.

## Comments
- `src/analysis.ts`: `findSpof(g)` (Tarjan iteratif; melewati kunci kabel induk, bukan simpul induk, sehingga kabel paralel bukan bridge; DFS diulang per komponen) dan `spofRisks(g, devices)` (dampak via `impactOf`, urut dampak terbesar; kabel ke perangkat ujung berderajat 1 dilewati karena perangkat ujung memang satu kabel). `impactOf` mendapat parameter opsional `deadLinks = []` karena dampak bridge butuh "kabel putus" (dipakai lagi oleh tiket 06); traversal kini per kabel, pemanggil lama tidak berubah.
- `src/components/Insights.tsx`: bagian "Risiko redundansi" di tab Alat Digital twin. Teks "Gedung X hanya punya 1 uplink (kabel L): N perangkat" untuk bridge backbone, "Kabel L tanpa cadangan: N perangkat" untuk bridge lain, "sw-Y titik tunggal: N perangkat" untuk perangkat. Klik = `useAnalysis().set({ kind: 'impact', ... })`. 15 baris pertama, sisanya lewat tombol.
- `src/pages/Overview.tsx`: kartu "Risiko redundansi" (jumlah SPOF, perangkat vs kabel) dari `useDataStore`, bukan metrik dummy. Tidak ditambahkan ke StatStrip karena grid itu dibuat untuk tepat 4 KPI.
- Tes `tests/spof.test.ts`: rantai linear, cincin, kabel paralel, graf terputus, rantai 20.000 simpul (tanpa stack overflow), urutan `spofRisks`.
- Verifikasi: typecheck, lint (hanya warning lama), `npm test` 17 file lulus. Browser (data uji data-0506): Ringkasan menampilkan 5 SPOF; tab Alat menampilkan 5 perangkat titik tunggal, klik menyorot dampak di peta.
- Belum dicek di browser: teks bridge "Gedung X hanya punya 1 uplink" (data uji tidak punya bridge selain kabel ke perangkat ujung; deteksinya tercakup tes unit, teksnya belum). SPOF di komponen tanpa router berdampak 0 dan muncul paling bawah.
