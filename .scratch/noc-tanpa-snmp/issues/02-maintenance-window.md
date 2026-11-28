# 02 Jadwal maintenance (redam alarm)

Status: ready-for-agent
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
