# 02 Jadwal maintenance (redam alarm)

Status: resolved
Blocked by: 01

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu. Tiket 01 (`server/alarms.ts`, tabel `alarms`) sudah ada.

Server:
- Migrasi: `maintenance (id PK, title TEXT, start INTEGER, end INTEGER, scope TEXT, target TEXT, created_by TEXT, created INTEGER)`. `scope` = `device` | `building` | `all`.
- Fungsi `inMaintenance(deviceId, buildingId, t)`. Selama window aktif, perangkat yang down tetap dicatat di `status_events`, alarm dibuka dengan tanda `suppressed=1` (tambah kolom di migrasi ini), dan `notify()` TIDAK dikirim.
- Endpoint: `GET /api/maintenance` (viewer), `POST` buat dan `DELETE /:id` (editor). Validasi: `end > start`, durasi maks 7 hari, target harus ada di dokumen peta (`readTopo()` di `server/metrics/index.ts`).

Klien:
- Di `/alarm`, tab "Maintenance": daftar window aktif dan terjadwal, plus form buat (judul, cakupan, target pilih dari gedung/perangkat, mulai, selesai).
- Alarm suppressed tampil abu-abu dengan label "maintenance", tidak dihitung di badge.
- Di peta, perangkat dalam maintenance diberi penanda (ikon kunci/obeng), tidak merah.

Tes: alarm saat window diredam, notify tidak dipanggil, window lewat maka alarm normal lagi, validasi rentang.

## Comments

**Ringkasan (2026-11-28).**
- Migrasi ke-3 (`user_version` 3): tabel `maintenance` (kolom `"end"` dikutip), indeks `maintenance_end`, dan `alarms.suppressed INTEGER NOT NULL DEFAULT 0`.
- `server/maintenance.ts` berisi:
  - `inMaintenance(device, building, t)` dengan window `[start, end)`.
  - `statusChange()`: membuka/menutup alarm dengan tanda suppressed. Mengembalikan `false` bila notify harus ditahan.
  - `releaseSuppressed()`: window lewat/dihapus saat perangkat masih DOWN, maka alarm jadi biasa dan dinotifikasi sekali ("maintenance selesai").
  - `validateWindow()` (murni, ber-tes).
  - Plugin `GET/POST /api/maintenance` dan `DELETE /api/maintenance/:id`. GET juga mengembalikan `devices` = id perangkat yang sedang maintenance.
- `monitor.ts`: kedua titik `onStatus` lewat `statusChange` (pakai `building` perangkat). `notify` hanya dikirim bila tidak diredam. `releaseSuppressed` dijalankan tiap putaran.
- Validasi window:
  - judul 1–100 karakter;
  - cakupan device/building/all;
  - start/end bilangan bulat ms, `end > start`, durasi ≤ 7 hari, `end > now`;
  - target ada di `readTopo()`. Target `null` untuk `all`.
- Klien:
  - `/alarm` punya tab Alarm/Maintenance (Segmented): tabel window aktif dan terjadwal, Hapus, dan form buat (judul, cakupan, target dari gedung/perangkat, mulai, selesai). Form dan Hapus hanya untuk editor.
  - Alarm suppressed tampil abu-abu dengan label "maintenance" dan tidak dihitung di badge/meta (`isOpen`).
  - Peta: status live perangkat dalam maintenance disembunyikan, jadi tidak ada halo merah, kabel merah, atau warna gedung. Perangkat diberi penanda obeng (`Wrench`, Marker).

**File disentuh:** `server/db.ts`, `server/maintenance.ts` (baru), `server/alarms.ts`, `server/monitor.ts`, `server/plugins.ts`, `src/alarms.ts`, `src/pages/Alarms.tsx`, `src/components/MapView.tsx`, `src/shell/Shell.tsx`, `tests/maintenance.test.ts` (baru).

**Verifikasi:**
- `npm run typecheck && npm run lint && npm test` lulus (140 tes, 2 warning lama MapView).
- Browser (dev 5202, data scratch):
  - window gedung dibuat lewat form, plus satu window terjadwal;
  - API menolak `end<start`, durasi > 7 hari, dan target tidak ada (400);
  - alarm suppressed (AP-4) abu-abu dan badge hanya menghitung AP-10;
  - 6 penanda obeng di peta gedung tsb;
  - tanpa error konsol.

**Belum dicek:**
- Transisi DOWN alami di browser: perangkat di data scratch tidak berubah status. Alarm dibuka lewat `statusChange` asli ke DB scratch.
- Penolakan 403 untuk viewer di browser. Polanya sama dengan `/api/alarms`.
- Pengiriman Telegram nyata.
- Marker obeng tampil di semua zoom (bukan hanya ≥ lantai).
