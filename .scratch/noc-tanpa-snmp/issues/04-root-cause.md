# 04 Korelasi root cause

Status: ready-for-agent
Blocked by: 01

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu.

Tujuan: saat switch induk mati, operator melihat satu alarm akar dan N perangkat terdampak, bukan N+1 alarm terpisah.

- Server tidak boleh import runtime dari `src/analysis.ts`. Buat `server/graph.ts` berisi `buildGraph` dan `impactOf` versi server (graphology sudah ada di `dependencies`, cek `package.json`). Lalu ubah `src/analysis.ts` agar import dari `server/graph.ts`, supaya hanya ada satu implementasi. Pastikan build Vite dan tes topologi (`scripts/check-topology.mts`) tetap jalan.
- Setiap tick, dari set perangkat down: perangkat X adalah "akar" bila X down dan X tidak terdampak oleh perangkat down lain (`impactOf(g, devs, downTanpaX)` tidak memuat X). Perangkat down lain yang masuk `affected` dari akar diberi `parent = <id alarm akar>` (kolom baru di `alarms`, migrasi).
- Notifikasi: satu pesan per akar, misalnya "🔴 DOWN core-sw-A (+12 perangkat terdampak di Gedung B)", bukan 13 baris.
- UI `/alarm`: alarm anak dilipat di bawah akarnya (expand). Di peta, tombol "Sorot dampak" pada alarm akar memanggil `useAnalysis().set({ kind: 'impact', ... })`.

Tes: rantai router-sw1-sw2-ap (sw1 down membuat sw2 dan ap jadi anak), dua akar independen, perangkat terisolasi tanpa kabel menjadi akar sendiri.
