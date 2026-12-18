# Rencana Major Upgrade campus-netmap (v1.0)

> Catatan (Desember 2026): dokumen ini sejarah rencana v1.0. "Bundler" di sini adalah alat build front-end sebelum migrasi ke Next.js 16; alat itu sudah dicabut. Keadaan sekarang: [architecture.md](architecture.md).

Disusun 2026-10-22. Dasar: kode di `main` (cbd9ec9), `docs/architecture.md`, container `campus-netmap` dan `campus-netmap-beta`.

## 1. Kondisi sekarang

Aplikasi sudah kaya fitur (editor CAD, kolaborasi Yjs, topologi, ping, versi, laporan). Masalahnya ada di fondasi, bukan fitur.

| Area | Temuan | Dampak |
|---|---|---|
| Runtime | Server = plugin dev server bundler lama yang dijalankan lewat perintah `preview` bundler itu. Container menjalankan `npm ci` lalu build bundler setiap start. | Start lambat, butuh internet saat restart, server terikat ke bundler. |
| Persistensi | `Y.Doc` hanya di memori. Server menulis ulang 5 file `public/data/*` (tanpa tulis atomik) 0,8 dtk setelah tiap perubahan. | Crash saat menulis bisa merusak file. File data yang dilacak git selalu "modified". |
| Data prod vs beta | Dua salinan `public/data` terpisah, isinya sudah berbeda. | Tidak jelas mana sumber kebenaran. Merge `development` ke `main` berisiko menimpa data. |
| Auth | Satu akun dari `.env.local`. Sesi di memori. | Restart = semua logout. Log riwayat tidak tahu siapa yang mengubah. Tidak ada mode lihat-saja. |
| Validasi | Semua klien yang login bisa menulis apa saja ke `Y.Doc`. Server tidak memeriksa isi. | Satu klien rusak/bug bisa merusak seluruh peta, lalu tersimpan ke disk. |
| Monitoring | Ping ICMP dari VPS (NAT, di luar LAN kampus). Saat dicek: 14 dari 28 perangkat UP. | Status DOWN tidak bisa dibedakan antara "mati" dan "tidak terjangkau dari VPS". Tidak ada notifikasi. |
| Tes | Hanya `scripts/check-topology.mts`. Tidak ada CI. | Regresi di editor, migrasi tangga, dan geometri hanya ketahuan manual. |
| Kode | `EditorPanel.tsx` 863 baris, `dataStore.ts` 732 baris, `MapView.tsx` 655 baris. | Sulit diubah aman. |
| Dokumen | `architecture.md` 2a masih bilang container memakai `npm run dev`. Faktanya sudah `npm run serve`. | Agen/orang berikutnya salah paham. |

## 2. Tujuan v1.0

1. Server berdiri sendiri, image Docker siap jalan, restart < 5 detik tanpa internet.
2. Data aman: tulis atomik/transaksional, satu sumber kebenaran, backup terjadwal, data keluar dari git.
3. Multi-user dengan peran (viewer, editor, admin), sesi tahan restart, log tahu siapa mengubah apa.
4. Server menolak edit dari viewer dan menolak data rusak.
5. Status perangkat benar: diukur dari dalam kampus, ada notifikasi.
6. CI dengan typecheck, lint, dan tes inti.

Di luar cakupan v1.0: integrasi NMS penuh (Zabbix/LibreNMS), aplikasi mobile native, multi-kampus/multi-tenant.

## 3. Fase

Urutan disusun agar tiap fase bisa dirilis sendiri lewat beta (`:5174`) lalu `main`. Fase 0 sampai 2 adalah fondasi dan wajib berurutan. Fase 3 sampai 5 boleh paralel setelah fase 2.

### Fase 0 — Pengaman dan baseline (1–2 hari)

- Backup penuh `public/data` dan `.netmap-data` dari prod dan beta ke luar repo, dengan tanggal.
- Putuskan satu sumber kebenaran data: prod. Beta diisi ulang dari salinan prod setiap rilis.
- Tambah `vitest` (dev dependency). Tes pertama: `geo.ts` (titik-dalam-poligon, snap), `stairs.ts` (migrasi deterministik), `links.ts` (panjang kabel), normalisasi data lama di `dataStore.ts`.
- Pindahkan `check-topology.mts` ke runner yang sama.
- GitHub Actions: `tsc -p tsconfig.app.json`, `tsc -p tsconfig.node.json`, `oxlint`, `vitest run`, build bundler.
- Perbaiki `architecture.md` bagian 2a.

Selesai bila: CI hijau di `development`, backup terverifikasi bisa dibaca.

### Fase 1 — Server mandiri (3–5 hari)

- Buat `server/index.ts` berbasis `node:http`. Isinya merangkai middleware yang sudah ada (auth, collab, monitor, versions, plans, assets) dan menyajikan `dist/`.
- Ubah tiap plugin menjadi fungsi `install(app, httpServer, cfg)`. Plugin bundler tinggal pembungkus tipis supaya `npm run dev` tetap jalan.
- Jalankan TypeScript langsung dengan Node 22 (type stripping sudah bawaan di 22.18+, container 22.23). Tidak perlu `tsx` atau bundler server.
- `Dockerfile` multi-stage: stage build (`npm ci`, build bundler), stage run (`node:22-alpine`, hanya dependency runtime, user non-root). Data di volume `/data`, bukan bind mount kode.
- Healthcheck `GET /healthz`.
- Container prod dan beta dibuat dari image, bukan `sh -c "npm ci && ..."`.

Selesai bila: `docker run` image baru melayani peta, kolaborasi, ping, versi, dan denah. Restart tidak butuh internet. RAM ≤ hasil ukur sekarang (±110–150 MB).

Risiko: perilaku `preview` bundler lama yang diandalkan diam-diam (gzip, header cache). Mitigasi: bandingkan header respons lama dan baru dengan `curl -I` untuk setiap jalur.

### Fase 2 — Persistensi SQLite (3–4 hari)

- Pakai `node:sqlite` (bawaan Node 22, tanpa dependency baru). Satu file `/data/netmap.db`, mode WAL.
- Tabel `ydoc_updates` (update Yjs inkremental) dan pemadatan berkala menjadi satu state. Ini pola standar `y-leveldb`/`y-sqlite`, ditulis sendiri karena kecil.
- Snapshot versi pindah ke tabel `versions` (state Yjs terkompresi), bukan 100 file JSON penuh (sekarang 12 MB).
- `status.json` dan riwayat ping pindah ke tabel `device_status` dan `status_events`.
- `public/data/*` hanya untuk seed dokumen kosong dan contoh data. Server berhenti menulis ke sana.
- Perintah ekspor/impor: `node server/cli.ts export > peta.json` dan `import`. Dipakai untuk backup dan untuk mengisi beta.
- Backup harian: `VACUUM INTO` ke `/data/backup/netmap-YYYYMMDD.db`, simpan 14 hari.
- Migrasi satu kali: baca `public/data/*` dan `.netmap-data/*` lama ke SQLite. Script bisa dijalankan ulang tanpa duplikasi.
- Hapus data peta dari git (`git rm --cached`), simpan contoh kecil di `public/data/sample/`.

Selesai bila: `kill -9` saat sedang mengedit tidak merusak data. Data setelah restart sama persis (bandingkan hasil ekspor). Restore versi tetap jalan.

Rollback: image lama + `public/data` hasil `export` terakhir.

### Fase 3 — Pengguna, peran, sesi (3–4 hari)

- Tabel `users` (username, hash `scrypt` dari `node:crypto`, peran) dan `sessions` di SQLite. Sesi bertahan setelah restart.
- Peran: `viewer` (lihat, laporan), `editor` (edit peta), `admin` (pengguna, versi, restore).
- Halaman admin sederhana untuk tambah/nonaktifkan pengguna dan reset password.
- `NETMAP_USER`/`NETMAP_PASS` lama menjadi admin pertama saat migrasi.
- Batas login gagal per IP dan per username (misal 10 per 15 menit), menggantikan jeda 1 detik saja.
- Nama di log riwayat dan kehadiran diambil dari sesi server, bukan dari klien.
- Endpoint `POST /api/versions/restore` dan `POST /api/plans` hanya untuk editor/admin.

Selesai bila: viewer tidak bisa mengedit lewat UI maupun lewat WebSocket langsung (diuji dengan klien Yjs buatan).

### Fase 4 — Validasi di server (2–3 hari)

- Koneksi WebSocket viewer dibuat read-only: pesan sync bertipe update dari viewer dibuang di server.
- Untuk editor: server memeriksa setiap update dengan skema entitas (`types.ts`) di `doc.on('update')`. Entitas yang tidak valid dikembalikan ke nilai terakhir yang valid dan klien diberi pesan error.
- Batas ukuran: jumlah entitas per jenis, panjang string, jumlah titik poligon.
- Pemeriksaan relasi yang murah: `building`/`level` ada, `link.a`/`link.b` mengarah ke perangkat yang ada.

Selesai bila: tes yang mengirim data rusak lewat WebSocket tidak mengubah data yang tersimpan.

### Fase 5 — Monitoring yang benar (5–7 hari)

Ping dari VPS tidak mencerminkan kondisi jaringan kampus. Solusinya probe di dalam LAN kampus.

- `probe`: program Node kecil (satu file, image Docker sendiri) yang jalan di mesin dalam kampus. Ia mengambil daftar IP dari server, melakukan ping (dan opsional SNMP), lalu mengirim hasil ke `POST /api/probe` dengan token per probe.
- Monitor di server tetap ada sebagai cadangan, tetapi status dari probe diutamakan. UI menampilkan sumber status dan "terakhir dilihat".
- Status ketiga: `unknown` bila probe tidak melapor lebih dari 2 interval. Ini mencegah semua perangkat tampak DOWN ketika probe yang mati.
- SNMP opsional (`net-snmp`): status port dan uptime. LLDP opsional: bandingkan tetangga nyata dengan kabel di peta, tampilkan selisihnya di `Insights`.
- Riwayat RTT dan uptime per perangkat di SQLite (simpan 30 hari, agregat per jam).
- Notifikasi perubahan UP/DOWN ke Telegram (bot token di `.env`, bukan di repo), dengan penundaan dan pengelompokan agar tidak banjir.

Selesai bila: mematikan satu perangkat uji di kampus memunculkan DOWN di peta dan satu notifikasi dalam 1 menit, dan mematikan probe memunculkan `unknown`, bukan DOWN massal.

Ketergantungan: butuh satu mesin/VM di LAN kampus dan izin jaringan dari pengelola kampus.

### Fase 6 — Perapian kode dan UX (berjalan paralel, 4–6 hari)

- Pecah `EditorPanel.tsx` per jenis objek (room, stair, door, device, link, building) dan `dataStore.ts` per domain (rooms, devices, links, stairs). Tanpa ubah perilaku, dijaga tes fase 0.
- Mode viewer di ponsel: peta + cari perangkat + detail, tanpa toolbar edit.
- Label QR per perangkat (`/d/<id>`), bisa dicetak dari laporan PDF. Teknisi memindai di lapangan dan langsung melihat posisi, port, dan status.
- Pencarian global (perangkat, IP, MAC, ruangan) dengan lompat ke gedung/lantai.
- Hapus papan contributor leaderboard yang ditandai sementara, atau jadikan permanen dengan data dari tabel `users`.

## 4. Jadwal kasar

| Minggu | Fase |
|---|---|
| 1 | Fase 0, mulai Fase 1 |
| 2 | Fase 1 selesai, Fase 2 |
| 3 | Fase 3, Fase 4 |
| 4–5 | Fase 5 (bergantung akses LAN kampus), Fase 6 paralel |

Total ±4–5 minggu kerja satu orang. Rilis v1.0 setelah fase 0–4. Fase 5 dan 6 bisa menjadi v1.1.

## 5. Cara rilis tiap fase

1. Kerjakan di branch `development` (worktree `/opt/campus-netmap-beta`).
2. Beta diisi ulang dari ekspor data prod terbaru.
3. Uji di `:5174`: login, edit bersama di dua browser, restart container, restore versi, ekspor PDF/Excel.
4. Merge ke `main`, buat image bertag, ganti container prod. Simpan image lama untuk rollback.
5. Catat di `~/vault/CHANGELOG.md`.

## 6. Keputusan yang perlu disetujui

- SQLite bawaan Node (`node:sqlite`) dibanding MySQL yang sudah ada untuk Pulse. Rekomendasi: SQLite. Data kecil, satu proses, backup cukup satu file, dan tidak menambah ketergantungan antar layanan.
- Data peta keluar dari git. Riwayat tetap ada di tabel versi dan backup harian.
- Lokasi probe di kampus dan siapa yang memegangnya.
- Kanal notifikasi: Telegram atau yang lain.

## 7. Status pelaksanaan (2026-10-22, beta)

Semua fase dikerjakan di worktree `development` (`/opt/campus-netmap-beta`) dan berjalan di container `campus-netmap-beta` (`:5174`). Prod belum disentuh.

| Fase | Status | Catatan / penyimpangan dari rencana |
|---|---|---|
| 0 | Selesai | Backup prod+beta di `~/backups/campus-netmap/20261022-1445/`. vitest, CI GitHub Actions, dokumen diperbarui. |
| 1 | Selesai | Plugin tetap memakai antarmuka plugin bundler lama; `server/index.ts` menyediakan host pengganti (lebih sedikit perubahan daripada refaktor `install()`). Image 274 MB, RAM ±30 MB. |
| 2 | Selesai | Versi disimpan sebagai JSON gzip (bukan state Yjs) supaya logika restore tetap sama. `public/data` tetap di git sebagai seed beku; server tidak lagi menulis ke sana. |
| 3 | Selesai | Pengguna/peran/sesi SQLite, `/admin`, `/account`, batas login, admin pertama dari `.env.local`. |
| 4 | Selesai | Viewer read-only di level WebSocket; validator mengembalikan entitas rusak. Pesan penolakan muncul sebagai baris log dari `server`. |
| 5 | Sebagian | Probe, status "tidak diketahui", riwayat uptime/RTT, Telegram: selesai di kode. SNMP/LLDP belum. Belum aktif: perlu mesin di LAN kampus + `NETMAP_PROBE_TOKEN`, dan bot Telegram. |
| 6 | Sebagian | EditorPanel 863→666 baris, dataStore 732→588, label QR + `/d/<id>`, cari MAC/model/ruangan, leaderboard permanen. Mode ponsel khusus tidak dibuat; akun viewer sudah tanpa alat edit dan tata letak <700 px sudah ada. |
