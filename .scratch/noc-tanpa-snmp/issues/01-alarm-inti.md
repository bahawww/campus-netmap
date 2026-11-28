# 01 Alarm inti: buka, acknowledge, tutup

Status: ready-for-agent
Blocked by: -

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` (Fakta kode + Aturan bersama) sebelum mulai.

Buat siklus hidup alarm dari transisi status perangkat yang sudah ada.

Server:
- Migrasi baru: tabel `alarms (id INTEGER PK, device TEXT, name TEXT, kind TEXT, opened INTEGER, state TEXT CHECK IN ('open','ack','resolved'), ack_by TEXT, ack_at INTEGER, resolved_at INTEGER, note TEXT)` + indeks `(state)` dan `(device, state)`.
- Di `server/monitor.ts`, saat perangkat berubah ke `down`: buka alarm `kind='down'` bila belum ada alarm terbuka untuk perangkat itu. Saat kembali `up`: set `resolved` otomatis (`resolved_at`). Status `unknown` (probe/LibreNMS stale) TIDAK membuka alarm.
- Endpoint: `GET /api/alarms?state=open|ack|resolved&limit=` (viewer), `POST /api/alarms/:id/ack` dan `POST /api/alarms/:id/note` body `{note}` maks 500 karakter (editor). `ack_by` diambil dari sesi, bukan body.
- Letakkan logika di modul baru `server/alarms.ts`, panggil dari monitor. Jangan membuat monitor makin gemuk.

Klien:
- Halaman `/alarm` (tambah di `NAV` Shell, ikon dari lucide yang sudah dipakai): tabel alarm aktif (open + ack) di atas, riwayat resolved di bawah. Kolom: perangkat (link `devicePath`), mulai, durasi, state, oleh, catatan. Tombol Ack/Catatan hanya untuk editor+, dan server tetap menolak viewer.
- Badge jumlah alarm open di item menu.

Tes: buka/tutup otomatis, tidak ada duplikat alarm open, `unknown` tidak membuka alarm, viewer ditolak saat ack (403).
