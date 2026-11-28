# 04 Korelasi root cause

Status: resolved
Blocked by: 01

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu.

Tujuan: saat switch induk mati, operator melihat satu alarm akar dan N perangkat terdampak, bukan N+1 alarm terpisah.

- Server tidak boleh import runtime dari `src/analysis.ts`. Buat `server/graph.ts` berisi `buildGraph` dan `impactOf` versi server (graphology sudah ada di `dependencies`, cek `package.json`). Lalu ubah `src/analysis.ts` agar import dari `server/graph.ts`, supaya hanya ada satu implementasi. Pastikan build Vite dan tes topologi (`scripts/check-topology.mts`) tetap jalan.
- Setiap tick, dari set perangkat down: perangkat X adalah "akar" bila X down dan X tidak terdampak oleh perangkat down lain (`impactOf(g, devs, downTanpaX)` tidak memuat X). Perangkat down lain yang masuk `affected` dari akar diberi `parent = <id alarm akar>` (kolom baru di `alarms`, migrasi).
- Notifikasi: satu pesan per akar, misalnya "🔴 DOWN core-sw-A (+12 perangkat terdampak di Gedung B)", bukan 13 baris.
- UI `/alarm`: alarm anak dilipat di bawah akarnya (expand). Di peta, tombol "Sorot dampak" pada alarm akar memanggil `useAnalysis().set({ kind: 'impact', ... })`.

Tes: rantai router-sw1-sw2-ap (sw1 down membuat sw2 dan ap jadi anak), dua akar independen, perangkat terisolasi tanpa kabel menjadi akar sendiri.

## Comments

**Ringkasan (2026-11-28).**
- `server/graph.ts` (baru): `buildGraph` (bobot kabel lewat parameter `weight`, bawaan 1), `impactOf` (termasuk `deadLinks`), `rootCause(g, devs, down)` → `{ roots, parent }`. Tanpa import dari `src/`; `graphology` diimpor bernama (`MultiUndirectedGraph`) agar lolos tsconfig.node (nodenext). Dicek `node -e "import('./server/graph.ts')"` di Node polos.
- `src/analysis.ts`: implementasi lama dihapus; `buildGraph` jadi pembungkus tipis yang memberi bobot meter (`linkMeta`), `impactOf`/`Impact` di-re-export dari `server/graph.ts`. Semua pemanggil di `src/` dan `tests/spof.test.ts` tetap import dari `src/analysis` tanpa perubahan.
- Migrasi 4 (`server/db.ts`): `ALTER TABLE alarms ADD COLUMN parent INTEGER`.
- `server/alarms.ts`: `correlate()` membaca alarm aktif (= set perangkat DOWN) + topologi `readTopo()`, mengisi `parent` = id alarm akar (akar/alarm sendiri NULL). Dihitung ulang tiap putaran, jadi anak jadi akar lagi saat akarnya pulih.
- `server/monitor.ts` (hanya `apply()`, retensi tidak disentuh): notifikasi DOWN ditunda sampai setelah korelasi. Satu baris per akar: `🔴 DOWN  Switch 3 (10.0.1.10) (+3 perangkat terdampak di SB)`. Anak tidak dinotifikasi sendiri. Notifikasi UP tidak berubah.
- UI `/alarm` (`src/pages/Alarms.tsx`, `src/alarms.ts`): alarm anak dilipat di bawah akar (tombol "+N terdampak", `aria-expanded`), tombol "Sorot dampak" pada akar aktif memanggil `useAnalysis().set({ kind: 'impact', ... })` lalu membuka `/digital-twin`. Badge menu dan hitungan "terbuka" tidak menghitung alarm anak. Meta kartu menampilkan "N terdampak".
- Batasan: perangkat dual-homed yang hanya putus oleh gabungan dua akar bukan akar dan bukan anak, jadi tampil sebagai alarm sendiri (komentar `shortcut:` di `rootCause`).

**File disentuh:** `server/graph.ts` (baru), `server/db.ts`, `server/alarms.ts`, `server/monitor.ts`, `src/analysis.ts`, `src/alarms.ts`, `src/pages/Alarms.tsx`, `tests/rootcause.test.ts` (baru).

**Verifikasi:**
- `npm run typecheck && npm run lint && npm test` lulus di Node 24 host: 23 berkas, 150 tes. Lint hanya menampilkan warning lama, tidak ada dari file tiket ini.
- `tests/rootcause.test.ts`: rantai router-sw1-sw2-ap, dua akar independen, perangkat terisolasi, router down, dan `correlate()` dengan DB + dokumen Yjs (anak menunjuk akar; akar pulih membuat anak jadi akar baru).
- `npx tsx scripts/check-topology.mts` lulus (1200 run, 0 gagal). `npm run build` lulus.
- Browser (dev server data-04, Chrome headless): alarm SW-3 + AP-24/25/26 + AP-10 dimasukkan ke DB. Satu putaran monitor mengisi `parent` (AP-24/25/26 → alarm SW-3). Di `/alarm`: badge 2, baris "Switch 3 ▸ +3 terdampak" bisa dibuka. "Sorot dampak" membuka `/digital-twin` dengan chip "Dampak (5)" dan sorotan merah. Tidak ada error konsol.

**Belum dicek:** pesan Telegram sungguhan (token tidak diisi di dev), jadi format notifikasi hanya dicek lewat kode. Mode LibreNMS/probe juga belum dicek: korelasinya memakai jalur `apply()` yang sama. Build Docker produksi belum dijalankan.
