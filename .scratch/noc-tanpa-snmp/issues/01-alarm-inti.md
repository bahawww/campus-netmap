# 01 Alarm inti: buka, acknowledge, tutup

Status: resolved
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

## Comments

**2026-11-28: selesai (Sonnet 5.5)**

Ringkasan:
- Migrasi #2 (`MIGRATIONS[1]`, `user_version` 2): tabel `alarms` + indeks `alarms_state (state)` dan `alarms_device_state (device, state)`.
- `server/alarms.ts`: `onStatus(device, name, status, now)` dipanggil monitor di dalam transaksinya. `down` membuka alarm `kind='down'` bila tidak ada alarm aktif (open/ack) untuk perangkat itu. `up` menutup open/ack (`resolved_at`). Status lain (`unknown`) diabaikan. Plugin `alarms()` (didaftarkan di `server/plugins.ts`) melayani:
  - `GET /api/alarms?state=open,ack&limit=` (viewer). `state` bisa satu nilai atau daftar dipisah koma, bawaan semua state. `limit` 1–500, bawaan 100. Nilai salah dijawab 400.
  - `POST /api/alarms/:id/ack` (editor, hanya dari `open`, selain itu 409). `ack_by` = nama pengguna dari sesi.
  - `POST /api/alarms/:id/note` `{note}` (editor, teks maks 500 karakter, selain itu 400). Id tidak ada dijawab 404.
- `server/monitor.ts`: tiga panggilan `onStatus`.
  - Transisi status.
  - Perangkat pertama kali terlihat (pertama kali dilihat sudah DOWN tetap membuka alarm).
  - Perangkat berhenti dipantau (dihapus dari peta / tidak cocok di LibreNMS). Alarmnya ditutup supaya tidak menggantung.
- Klien:
  - `src/alarms.ts`: store + poll sendiri tiap 20 dtk, dimulai sekali dari `App`. Poll `/api/status` berhenti saat metrik dummy, jadi tidak bisa dipakai.
  - Halaman `/alarm` (`src/pages/Alarms.tsx`): tabel aktif di atas, riwayat 100 resolved di bawah. Kolom: perangkat (link `devicePath`), mulai, durasi, state, oleh, catatan. Tombol Ack/Catatan hanya untuk editor+.
  - Menu `Alarm` (ikon `TriangleAlert`) dengan badge jumlah open. Saat rail diciutkan, badge jadi titik.

File: `server/db.ts`, `server/alarms.ts` (baru), `server/monitor.ts`, `server/plugins.ts`, `src/alarms.ts` (baru), `src/pages/Alarms.tsx` (baru), `src/App.tsx`, `src/shell/Shell.tsx`, `tests/alarms.test.ts` (baru), `tests/server.test.ts`.

Verifikasi:
- `npm run typecheck && npm run lint && npm test` lulus. Lint tanpa error. Warning yang tersisa semuanya di file lain yang sudah ada sebelumnya.
- Tes unit (`tests/alarms.test.ts`) mencakup:
  - Buka/tutup otomatis.
  - Tanpa duplikat, termasuk saat state ack.
  - DOWN lagi setelah pulih membuka alarm baru.
  - `unknown` tidak membuka dan tidak menutup.
- Tes integrasi (`tests/server.test.ts`) memakai probe: 2 kali gagal membuka alarm, lalu memeriksa:
  - Viewer ack/note dijawab 403.
  - Ack mengambil `ack_by` dari sesi, bukan dari body.
  - Ack kedua dijawab 409, catatan 501 karakter dijawab 400.
  - Probe UP menutup alarm.
- Browser (Vite dev, salinan data `data-01`, alarm contoh diisi manual karena semua perangkat UP):
  - Admin melihat tabel dan badge 2. Setelah Ack, badge menjadi 1 dan catatan tersimpan.
  - Viewer tidak melihat tombol, dan POST ack dari konsol dijawab 403.
  - Tampilan 390px: tabel tergulir horizontal di dalam kartu.

Belum dicek:
- Mode LibreNMS dan probe stale di server nyata.
- Notifikasi Telegram tidak diubah dan tidak diuji.
- Belum ada pemangkasan/retensi tabel `alarms`. Bisa ditambahkan di tiket 10 atau housekeeping bila tabel membesar.
