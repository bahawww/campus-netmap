# Arsitektur campus-netmap

Dokumen ini menjelaskan bagaimana aplikasi tersusun: proses yang berjalan, alur data, model data, dan tanggung jawab tiap modul. Untuk cara menjalankan dan format data dasar, lihat [README](../README.md).

## 1. Gambaran umum

campus-netmap adalah peta indoor jaringan kampus: gedung → lantai → ruangan → perangkat → kabel. Aplikasi bisa diedit bersama-sama secara realtime, memantau status perangkat, dan membuat laporan.

Produksi berjalan sebagai **satu proses Node mandiri** (`node server/index.ts`) di dalam image Docker. Proses itu menjalankan plugin server: auth, kolaborasi, pemantau, versi, denah, backup. Permintaan yang tidak ditangani plugin (halaman, `/_next/*`, `public/`) diteruskan ke **Next.js 16** sebagai handler terakhir; klien dibangun oleh `next build` ke `.next/`. Semua data server ada di **satu file SQLite** (`netmap.db`). Saat pengembangan, `npm run dev` menjalankan proses yang sama dalam mode dev Next (HMR).

```mermaid
flowchart LR
  subgraph Browser
    UI[React UI<br/>MapLibre + panel]
    ST[Zustand stores]
    YD[Y.Doc lokal]
    UI <--> ST
    ST <--> YD
  end
  subgraph "Node (container campus-netmap)"
    AU[auth<br/>pengguna, peran, sesi]
    CO[collab<br/>WebSocket /collab]
    VA[validator]
    MO[monitor<br/>probe / ping]
    VE[versions]
    SY[(Y.Doc 'netmap')]
    CO <--> SY
    VA -- periksa & kembalikan --> SY
    MO -- baca IP --> SY
    VE -- snapshot / restore --> SY
  end
  DB[(SQLite /data/netmap.db)]
  PR[probe di LAN kampus]
  YD <-- WebSocket --> CO
  UI -- HTTP --> AU
  SY -- tiap update --> DB
  AU --> DB
  MO --> DB
  VE --> DB
  PR -- POST /api/probe/report --> MO
```

## 2. Teknologi

| Lapisan | Pilihan |
|---|---|
| UI | React 19, TypeScript, Next.js 16 (App Router, Turbopack). Halaman dirender di klien (shell `next/dynamic` dengan `ssr: false`) |
| Gaya | Tailwind CSS v4 saja. Token di satu blok `@theme static` di `app/globals.css`, `@utility` di berkas yang sama. Primitif sendiri di `src/ui/` (perilaku aksesibel dari Base UI). Aturan: [design-rules.md](design-rules.md) |
| Peta | MapLibre GL JS via `react-map-gl/maplibre`, basemap vektor OpenFreeMap (salinan lokal di `public/basemap`) |
| State UI | Zustand |
| Kolaborasi | Yjs (CRDT) + `y-websocket` (util server dipasang di `server/collab.ts`) |
| Server | Node 22 `node:http` + `node:sqlite`, TypeScript dijalankan langsung (type stripping). Tanpa framework server; Next.js hanya sebagai handler terakhir |
| Tes | Jest lewat `next/jest` (logika, validator, integrasi server, render happy-dom, penjaga desain `tests/tailwind/`) dan Playwright e2e (`e2e/`). Lihat [testing.md](testing.md) |
| Graf / analisis | `graphology`, `graphology-shortest-path` |
| Pohon topologi | `@xyflow/react` untuk menggambar; susunan pohon ditulis sendiri di `src/topology/tree.ts` + `tidy.ts` |
| Laporan | `jspdf`, `jspdf-autotable`, `write-excel-file`, `uqr` untuk label QR (dimuat saat dibutuhkan) |

Geometri (snap, offset, putar, titik-dalam-poligon, dsb.) ditulis sendiri di `src/geo.ts` tanpa library, karena skalanya kecil (satu gedung) dan memakai pendekatan meter-per-derajat lokal.

## 2a. Deployment

Image dibuat dari `Dockerfile` (multi-stage). Stage build menjalankan `npm ci`, lalu `npx next build` (menghasilkan `.next/`); `.next/cache` dibuang sebelum disalin. Stage build juga mengompilasi `scripts/icmp-sweep.c` ke `/usr/local/bin/icmp-sweep`. Stage run (`node:22-alpine`) hanya berisi dependency runtime yang sudah dirampingkan, `.next/` tanpa cache, `server/`, `public/` (seed `public/data/`), helper ICMP, dan dua skrip di `scripts/`. Container berjalan sebagai user `node`, start tanpa internet, dan punya healthcheck `GET /healthz`.

`next.config.ts` tidak ikut ke runtime. Config `.ts` memaksa Next memuat SWC, yang binernya (~100 MB per libc) sengaja dibuang dari image; tanpa file config, `next()` memakai default. Akibatnya `allowedDevOrigins` hanya berpengaruh di dev lokal. Alasan lengkap ada di komentar `Dockerfile`.

```bash
docker build -t campus-netmap:beta .
docker run -d --name campus-netmap-beta --restart unless-stopped --memory 512m \
  -p 5174:5174 -e PORT=5174 --env-file .env.local \
  -v /opt/campus-netmap-beta/.netmap-data:/data campus-netmap:beta
```

Variabel lingkungan:

| Nama | Isi |
|---|---|
| `PORT`, `HOST` | Alamat dengar (bawaan `3073`, `0.0.0.0`) |
| `NETMAP_DATA` | Folder data (di image: `/data`) |
| `NETMAP_USER`, `NETMAP_PASS` | Admin pertama, hanya dipakai saat tabel pengguna kosong |
| `NETMAP_PROBE_TOKEN` | Token probe (≥ 16 karakter). Diisi = mode probe |
| `NETMAP_COOKIE_SECURE` | `1` = cookie sesi selalu ber-flag `Secure` (pasang di produksi yang diakses lewat HTTPS). Kosong = `Secure` hanya bila proxy mengirim `X-Forwarded-Proto: https` |
| `NETMAP_COLLAB_RECHECK_MS` | Selang cek ulang sesi untuk socket `/collab` yang terbuka (bawaan 60000). Sesi kedaluwarsa, dihapus, atau berganti peran = socket ditutup |
| `NETMAP_TELEGRAM_TOKEN`, `NETMAP_TELEGRAM_CHAT` | Notifikasi UP/DOWN (opsional) |
| `NETMAP_ESCALATE_MIN` | Alarm open yang belum di-ack dikirim ulang tiap N menit, maks 3 kali (bawaan 15, 0 = mati) |
| `NETMAP_TELEGRAM_ESCALATE_CHAT` | Chat Telegram khusus eskalasi (opsional; kosong = chat biasa) |
| `NETMAP_WEBHOOK_URL`, `NETMAP_WEBHOOK_SECRET` | Webhook alert keluar (JSON + tanda tangan HMAC-SHA256 `X-Netmap-Signature`) |
| `NETMAP_QUIET_HOURS` | Jam tenang notifikasi, mis. `22-06`: diteruskan ke `alertOut.ts` dan `quietNow` pada `/api/notifications` (kosong = mati) |
| `NETMAP_TZ` | Zona waktu jam tenang dan teks notifikasi (bawaan `Asia/Jakarta`) |
| `NETMAP_LIBRENMS_URL`, `NETMAP_LIBRENMS_TOKEN` | Sumber status dari LibreNMS (API v0). Diisi = mode LibreNMS, mengalahkan probe dan ping |
| `NETMAP_LIBRENMS_PUBLIC_URL` | Alamat LibreNMS untuk tautan di browser (bawaan = `NETMAP_LIBRENMS_URL`) |
| `NETMAP_LIBRENMS_INTERVAL` | Detik antar pengambilan data LibreNMS (bawaan 60) |
| `NETMAP_VENDOR_MODE` | Lapisan adapter multi-vendor: `off` (bawaan), `mock`, `live`. Rincian dan variabel lain di [multivendor.md](multivendor.md) |
| `NETMAP_MONITOR_SOURCE` | `vendors` = status monitor dari lapisan vendor (mengalahkan LibreNMS, probe, ping). Kosong = perilaku lama |

Isi folder data: `netmap.db` (+ `-wal`, `-shm`), `plans/` (gambar denah), `backup/netmap-YYYYMMDD.db` (harian, 14 terakhir). File lama `versions/*.json` dan `status.json` diimpor sekali ke database lalu dibiarkan.

Database kosong diisi dari `public/data/*` saat start pertama. Setelah itu server tidak menulis ke `public/data`.

Pengembangan: `npm run dev` (`node server/index.ts` dalam mode dev Next, plugin yang sama, data di `./.netmap-data`). Lihat [README](../README.md) untuk Node 22 dan `allowedDevOrigins`.

## 3. Struktur direktori

```
server/            kode server (Node 22, TypeScript dijalankan langsung)
  index.ts         server mandiri (node:http + middleware ala connect); Next.js sebagai handler terakhir
  host.ts          kontrak plugin ↔ host (ServerHost, ServerPlugin)
  y.ts             satu-satunya pintu ke yjs / y-websocket + pengaman saat start
  plugins.ts       daftar plugin server, dipakai index.ts
  db.ts            SQLite (node:sqlite), skema & migrasi
  doc.ts           Y.Doc 'netmap' ↔ tabel ydoc_updates, seed, replaceAll
  kinds.ts         jenis entitas & kunci id
  auth.ts          pengguna, peran, sesi, login, /api/me, /api/users, /api/account/password
  collab.ts        WebSocket /collab, viewer read-only
  validate.ts      validasi entitas per transaksi dari klien
  monitor.ts       status perangkat (probe/ping), riwayat RTT, Telegram
  vendors/         adapter multi-vendor (SNMP generik, MikroTik REST, Cisco, LibreNMS, mock), lihat docs/multivendor.md
  metrics/         penyedia metrik (vendorMetricsProvider dari VendorHub + iface_hourly, fallback dummyProvider)
  alertOut.ts      pengirim notifikasi keluar (Webhook HMAC, Telegram, jam tenang, eskalasi alarm akar)
  maintenance.ts   jendela pemeliharaan (meredam alert keluar dan mengecualikan penalti SLA)
  versions.ts      snapshot data + /api/versions
  plans.ts         gambar denah latar /api/plans + gcUnusedPlans
  backup.ts        backup harian VACUUM INTO lewat worker_threads (server/backupWorker.ts)
  cli.ts           export / import / user / backup
shared/            modul murni zero-DOM lintas server dan klien (geo.ts, ports.ts, links.ts)
scripts/probe.mjs  probe untuk mesin di LAN kampus
tests/             jest: modul murni, validator, integrasi server, penjaga desain (tests/tailwind/)
e2e/               Playwright: alur login, twin, editor, ponsel (docs/testing.md)
public/data/       seed untuk database kosong (tidak ditulis server)
app/                         Next.js App Router
  layout.tsx                 kerangka HTML, skrip tema awal, CSS WebMCP
  globals.ts, globals.css    impor CSS global; globals.css = tema Tailwind v4 (satu-satunya token)
  (shell)/layout.tsx         memasang shell sekali (client-only, next/dynamic ssr:false); tidak remount antar halaman
  (shell)/**/page.tsx        satu page.tsx per rute (tabel rute di bagian 8)
  not-found.tsx              halaman 404
  dev/ui/                    galeri primitif src/ui (hanya dev, atau NETMAP_DEV_PAGES=1)
next.config.ts               allowedDevOrigins, redirects() tautan lama
src/
  router.ts                  navigate, useRoute, onLinkClick, useQueryState, ... di atas next/navigation
  shell/                     bilah atas, sidebar, BottomNav ponsel, lonceng notifikasi
  screens/                   isi halaman per rute (dulu src/pages/)
  ui/                        primitif UI sendiri (Button, IconButton, Dialog, BottomSheet, Popover, DropdownMenu, Tooltip, Toast, Kbd, CommandPalette, ...)
  types.ts                   tipe data domain
  geo.ts                     geometri murni (tanpa state)
  links.ts                   panjang & cakupan kabel (lantai / antar lantai / backbone)
  coverage.ts                perkiraan sinyal WiFi
  analysis.ts                graf jaringan, jalur terpendek, analisis dampak
  topology/tree.ts, tidy.ts  susunan pohon topologi (murni, tanpa library)
  topology/rings.ts          ring dan blok biconnected untuk classify.ts
  report.ts                  ekspor PDF, Excel, label QR
  live.ts                    status live (polling), riwayat per jam, klien API versi
  collab.ts                  Y.Doc, WebSocket, undo, kehadiran, log, pengguna dari /api/me
  dataStore.ts               data domain + operasi ubah data
  dataStairs.ts              operasi tangga (slice dataStore)
  editorStore.ts             state alat gambar (tool, draft, snap, clipboard)
  store.ts                   state tampilan (gedung/lantai aktif, filter, tab)
  components/                komponen UI (lihat bagian 8)
.netmap-data/      folder data saat dev (di-gitignore)
.env.local         kredensial admin pertama dan token (di-gitignore)
```

## 4. Model data

Semua entitas disimpan sebagai objek JSON dengan `id`. Tipe lengkap ada di `src/types.ts`.

| Entitas | Bentuk | Catatan |
|---|---|---|
| **Building** | `{ id, name, outline, center, zoom, floors[], color? }` | `outline` = denah gedung (ring tertutup tidak diulang). Semua isi harus berada di dalamnya. |
| **Floor** | `{ level, name, color? }` | `level` angka internal (0 = lantai dasar), `name` label untuk pengguna. |
| **Room** (GeoJSON Polygon) | `kind: room \| corridor \| stair \| void` | `stair`: `toLevel`, `links[]`, `flat` (bordes), `ramp`. `void` = bukaan tanpa lantai, dilubangkan dari pelat lantai. |
| **Device** (GeoJSON Point) | `type: router \| switch \| ap \| server \| ups \| patch` | `ip`, `status` (manual), `ports`, `portInfo{vlan,note}`, `txPower`, `vendor`, `poweredBy`, `mgmtVlan`, `rack`, `uPos`, `uHeight`, `capacityVa`, `runtimeMin`. |
| **Link** | `{ a, b, kind: utp\|fiber\|wireless, via[], route, portA, portB, label, speedMbps?, mode?, vlans? }` | `a`/`b` = id perangkat; boleh lintas lantai dan lintas gedung. |
| **VlanDef** | `{ id, vid, name, cidr?, gateway?, color?, building? }` | Tersimpan di `Y.Map('vlans')` untuk IPAM lite, pemeriksaan subnet, dan filter overlay VLAN. |
| **SiteConfig** | `{ name, shortName, slaTarget?, externalLinks? }` | Metadata situs dan template tautan eksternal (dikelola admin di `/akses`). |
| **Door** (GeoJSON LineString) | `{ room, width, open, flip, out }` | Menempel di sisi ruangan induk. |

Aturan penting:

- **Tangga** = semua ruangan `stair` dengan `stair` (id tangga) yang sama, diurutkan `seq` dari bawah ke atas. Segmen = lajur (anak tangga/landai) atau bordes (`flat`); posisi tiap lantai bebas. Lantai tujuan tidak disimpan, tetapi diturunkan dari urutan (`stairDest` di `src/stairs.ts`). Data lama (`links[]` + `toLevel`) dimigrasi otomatis saat dimuat; migrasinya deterministik sehingga aman dijalankan beberapa klien sekaligus.
- **Panjang kabel** (`src/links.ts`) = jalur mendatar + kenaikan vertikal: 3,5 m per lantai untuk kabel antar lantai; kabel antar gedung (backbone) dianggap turun ke lantai dasar di kedua ujung.
- Relasi antar entitas hanya lewat id (`room` pada pintu, `building` dan `level` pada ruangan/perangkat). Tidak ada referensi objek.

## 5. Aliran data dan kolaborasi

Sumber kebenaran adalah satu `Y.Doc` bernama `netmap`:

- Satu `Y.Map` per jenis (`buildings`, `rooms`, `devices`, `links`, `doors`, `views`, `vlans`, `site`), isinya `id` ke objek JSON.
- Satu `Y.Array` `log` untuk riwayat perubahan.

Alur baca/tulis di klien (`src/dataStore.ts`):

1. `load()` menyambung WebSocket dan menunggu sinkron pertama. (Server sudah mengisi dokumen dari database; semai dari `/data/*` di klien hanya jalan bila dokumen kosong.)
2. `useDataStore.data` adalah salinan datar yang disusun ulang dari `Y.Map` setiap ada perubahan (lokal maupun dari orang lain).
3. Semua perubahan lewat fungsi `edit(fn)`. `fn` menerima data lama dan mengembalikan data baru (immutable). `pushDiff` membandingkan referensi per entitas dan hanya menulis yang berubah ke `Y.Map`. Dari diff yang sama dibentuk baris log ("ubah ruangan Lab 1", "tambah perangkat X"), baris beruntun yang sama dalam 30 detik digabung.
4. Edit lokal memakai origin `LOCAL`; hanya origin ini yang bisa di-undo (`Y.UndoManager`), jadi undo tidak membatalkan perubahan orang lain.

Konflik: dua orang mengubah entitas berbeda digabung otomatis; entitas yang sama, yang terakhir menang. Kehadiran (nama, warna, kursor, pilihan) memakai Yjs awareness. Nama diambil dari akun (`/api/me`).

Persistensi (`server/doc.ts`): setiap update Yjs langsung ditambahkan ke tabel `ydoc_updates` (SQLite, WAL). Saat start dan setiap 2000 baris, semua baris dipadatkan menjadi satu state. `kill -9` tidak kehilangan perubahan yang sudah diterima server.

Validasi (`server/validate.ts`): setiap transaksi yang datang dari koneksi WebSocket diperiksa per entitas (bentuk sesuai `types.ts`, batas ukuran, relasi ke gedung/perangkat/ruangan). Entitas tidak valid dikembalikan ke nilai sebelumnya dan dicatat di log sebagai baris dari `server`. Nama di setiap baris log baru diganti dengan nama akun pengirimnya.

## 6. Plugin sisi server

Urutan di `server/plugins.ts`: auth, collab, monitor, versions, plans, backup. Setiap plugin adalah `ServerPlugin` (`server/host.ts`): `install(host)` hanya memakai `middlewares`, `httpServer` (event `upgrade`, `close`), dan `config`. `server/index.ts` menyediakan host itu, lalu meneruskan permintaan yang tidak ditangani plugin ke Next.js. Kontrak plugin hanya `server/host.ts`; kode server tidak mengimpor alat build (dijaga `tests/hygiene.test.ts`).

### Ketergantungan pada y-websocket (`server/y.ts`)
Satu-satunya pintu ke `yjs` dan util server `y-websocket` 2.x (`bin/utils`; versi 3 tidak punya, karena itu `package.json` mengunci `^2`). Saat start server menolak jalan bila: `YPERSISTENCE` diisi (persistensi util menghancurkan dokumen saat klien terakhir putus), `GC=false`/`0`, util punya persistensi aktif, atau util memakai salinan `yjs` lain. Konstanta protokol untuk filter viewer diambil dari `y-protocols/sync`. Filter viewer menutup koneksi bila `setupWSConnection` tidak mendaftar listener lewat jalur yang dibungkus. Validator gagal tertutup: transaksi dengan origin selain koneksi yang dikenal atau `SERVER`/`RESTORE` diperlakukan sebagai viewer dan dikembalikan. `tests/hygiene.test.ts` menjaga batas impor (server tidak mengimpor alat build, `yjs`/`y-websocket` hanya lewat `y.ts`).

### auth (`server/auth.ts`)
Gerbang login untuk semua halaman, `/data/*`, `/api/*`, dan upgrade WebSocket `/collab`. Pengecualian: `/healthz` dan `/api/probe/*` (token sendiri). Pengguna di tabel `users` (kata sandi scrypt), sesi di tabel `sessions` (cookie berisi token acak, database menyimpan sha256-nya, 7 hari, bertahan saat restart). Peran: `viewer` (lihat, laporan), `editor` (ubah peta, simpan versi, unggah denah), `admin` (+ kelola pengguna, kembalikan versi). Login gagal: jeda 1 detik, maksimal 10 per username dan 50 per IP per 15 menit. Permintaan non-GET dengan header `Origin` dari host lain ditolak. Kelola pengguna ada di tab "Pengguna" halaman Akses (SPA, lewat `GET/POST /api/users` yang memakai `adminAction`); ganti kata sandi sendiri lewat panel akun di kaki sidebar (`POST /api/account/password`). `/admin` dan `/account` lama hanya redirect ke tempat baru.

### collab (`server/collab.ts`)
WebSocket `/collab` ke `Y.Doc` `netmap`. Memeriksa `Origin == Host` dan sesi. `perMessageDeflate` aktif supaya sinkron pertama (~540 KB tanpa kompresi) muat di tautan lambat; hanya bingkai ≥ 1024 byte yang dikompres, tanpa context takeover, supaya update kecil dan awareness tidak membebani editor. `ws` mengembangkan payload sebelum event `message`, jadi filter viewer tetap membaca bingkai biasa. Koneksi viewer read-only: pesan sync step 2 / update dari viewer dibuang sebelum sampai ke Yjs. Memuat dokumen dari database dan memasang validator. `maxPayload` tetap 8 MB.

### monitor (`server/monitor.ts`)
**Mode LibreNMS** (`NETMAP_LIBRENMS_URL` + `NETMAP_LIBRENMS_TOKEN`): tiap 60 detik `server/librenms.ts` mengambil `/api/v0/devices`, `/api/v0/alerts?state=1`, dan `/api/v0/ports` (kolom terbatas). Perangkat peta dicocokkan ke LibreNMS lewat kolom `librenms` di perangkat (hostname atau device_id), lalu IP, lalu nama (sysName/hostname); tiap perangkat LibreNMS dipakai sekali. Status LibreNMS dipakai langsung (tanpa menunggu 2 kegagalan); perangkat yang tidak cocok atau disabled = tidak dipantau. API gagal lebih dari 3,5× interval = status tidak diketahui. `GET /api/librenms` memberi dashboard alert aktif, port (UP/total, port admin-up tapi oper-down, trafik), uptime, tautan per perangkat, dan daftar yang tidak cocok. Hanya field yang aman yang diteruskan: respons LibreNMS untuk token admin bisa memuat community/kata sandi SNMP, dan token tidak pernah dikirim ke browser.

Tanpa LibreNMS, dua mode lain. **Mode probe** (`NETMAP_PROBE_TOKEN` diisi): `scripts/probe.mjs` di LAN kampus mengambil `GET /api/probe/targets` lalu mengirim hasil ping ke `POST /api/probe/report`. Bila probe tidak melapor lebih dari 60 detik, status live kosong dan klien menampilkan "status tidak diketahui" (bukan DOWN massal). **Mode server** (tanpa token): server menyapu semua IP terpantau tiap 15 detik. Image produksi memasang helper `icmp-sweep` (`scripts/icmp-sweep.c`): satu soket ICMP datagram, satu echo per host, timeout miss 2 detik, siklus ~2 detik pada skala kampus. Soket itu memakai `ping_group_range` bawaan Docker; tidak perlu `CAP_NET_RAW` atau `--cap-add`. Bila soket ditolak (mis. sysctl host `ping_group_range=1 0`), monitor kembali ke `ping -c 1 -W 2` 8 proses bersamaan. Keduanya: DOWN setelah 2 kegagalan berturut-turut, kejadian di `status_events` (5000 terakhir), agregat uptime/RTT per jam di `rtt_hourly` (30 hari, `GET /api/history/<id>`), notifikasi Telegram dikumpulkan per 30 detik.

### versions (`server/versions.ts`)
Snapshot otomatis (paling sering 1 per 5 menit saat ada perubahan, maks 100) dan manual di tabel `versions` (JSON gzip). `POST /api/versions/restore` (admin) menyimpan kondisi sekarang lebih dulu, lalu mengganti isi `Y.Map` dalam satu transaksi sehingga semua editor online ikut berubah.

GET `/api/nms` (semua pengguna login): satu query ke `rtt_hourly` 7 hari terakhir → per perangkat `up24`, `up7`, `rtt24`, deret per jam 24 jam; plus availability total per jam (24 titik).

GET `/api/nms/series?range=1h|24h|7d|30d[&building=<id>]`: deret grafik Pemantauan pada kisi `shared/ranges.ts` (5 menit, 1 jam, 1 jam, 4 jam). Rentang `1h` dibaca dari `rtt_5min` (disimpan sekitar 1 jam), rentang lain dari `rtt_hourly`. `7d` dan `30d` seluruh kampus di-cache 2 menit.

### plans, backup
`plans.ts`: gambar denah PNG/JPEG di `<data>/plans/`, unggah hanya editor. `backup.ts`: satu salinan `VACUUM INTO` per hari.

## 7. State di klien

| Store | Isi | Persisten? |
|---|---|---|
| `useDataStore` (`dataStore.ts`) | Data domain + semua operasi ubah (`addRooms`, `setPts`, `addLink`, `linkStairs`, dst.) | Ya, lewat Yjs |
| `useEditor` (`editorStore.ts`) | Mode edit, alat aktif, draft gambar, snap/ortho/grid, magnet tembok, clipboard, jenis tangga | Tidak |
| `useMapStore` (`store.ts`) | Gedung/lantai aktif, **lantai terakhir per gedung**, perangkat terpilih, filter, tab Peta/Topologi, coverage | Tidak (hard refresh = bawaan) |
| `useLive` (`live.ts`) | `devices` (data lengkap tiap poll, termasuk RTT), `stable` (referensi yang hanya berganti bila status berubah; dipakai peta dan topologi), kejadian, saklar "pakai status ping", sumber (`probe`/`server`) dan `stale` | Saklar di `localStorage` |
| `useAnalysis` (`analysis.ts`) | Sorotan jalur / dampak yang sedang tampil | Tidak |
| `useLog`, `useUndo`, `usePeers`, `useSync` (`collab.ts`) | Log, status undo/redo, pengguna online, status koneksi | Tidak |

## 8. Front-end

Shell (`src/shell/Shell.tsx`: bilah atas, sidebar, `BottomNav` ponsel dengan 4 item, lonceng notifikasi, palet perintah) dipasang sekali oleh `app/(shell)/layout.tsx`, client-only lewat `next/dynamic` dengan `ssr: false`. Setiap rute punya `page.tsx` sendiri yang memuat layarnya dari `src/screens/`:

| Rute | Layar |
|---|---|
| `/` | Dashboard (`Overview`) |
| `/digital-twin` | Peta + 3D + topologi (`DigitalTwin`); MapLibre dan three.js selalu client-only |
| `/perangkat`, `/perangkat/:id` | Daftar dan detail perangkat (`Devices`, detail lewat prop `id`) |
| `/akses`, `/akses/:user` | Pengguna dan peran (`Access`, prop `user`) |
| `/akun` | Akun sendiri (`Account`) |
| `/pemantauan` | Dashboard monitoring (`Monitoring`) |
| `/alarm`, `/alarm/:id` | Alarm (`Alarms`, prop `id`) |
| `/laporan`, `/laporan/:gedung` | Laporan (`Laporan`, prop `building`) |

Rute yang tidak ada dijawab `app/not-found.tsx`. Tautan lama dialihkan oleh `redirects()` di `next.config.ts`: `/d/:id` ke `/digital-twin?node=:id`, `/anomali` ke `/digital-twin`, `/log` ke `/`. Kode lain tetap memakai `src/router.ts` (`navigate`, `useRoute`, `onLinkClick`, `useQueryState`, `devicePath`, ...); API-nya sama seperti sebelum migrasi, kini di atas `next/navigation`.

Layar `DigitalTwin` merangkai panel kiri (mode lihat: `DevicePanel` + `Insights`; mode edit: `EditorPanel`), peta, dan overlay.

| Komponen | Peran |
|---|---|
| `MapView` | Satu-satunya pemilik peta MapLibre. Menurunkan semua sumber GeoJSON dari data (gedung, ruangan, tangga, pintu, kabel, perangkat, coverage, sorotan) dan mendaftarkan layer. Mengatur aturan tampil per zoom dan per lantai. |
| `EditorLayer`, `LinkLayer`, `Marquee`, `Ruler`, `Collaborators` | Handle edit (geser, ubah ukuran, titik belok kabel), kotak pilih, penggaris, kursor orang lain. |
| `Toolbar`, `Hud` | Toolbar CAD, bilah petunjuk dan status snap. |
| `EditorPanel` | Struktur gedung/lantai, properti ruangan & tangga, daftar, impor/ekspor, `HistoryPanel`, `Leaderboard`. Pintasan keyboard di `editorShortcuts.ts`; properti kabel, pintu, perangkat di `inspectors.tsx`. |
| `DevicePanel`, `Insights` | Daftar perangkat, status live, backbone, analisis, coverage, laporan. |
| `PortGrid` | Kotak port per perangkat; bisa diedit di mode edit. |
| `Topology` | Menampilkan `TopologyTree`: pohon dari gateway (`topology/tree.ts` + `topology/tidy.ts`) di kanvas geser/zoom, gedung lain dilipat, panel detail, mode simulasi (klik perangkat atau kabel). Dimuat malas lewat `React.lazy`. |
| `FloorSwitcher` | Tombol lantai. |
| `Monitoring` | Halaman `/pemantauan` (NMS): KPI (perangkat, UP, alarm, availability & RTT 24 jam), alarm aktif diurutkan menurut dampak (`impactOf`), availability per jam, ringkasan per gedung, kesehatan pola topologi (`classify.ts`), tabel perangkat dengan sparkline RTT & uptime 24 jam/7 hari, log kejadian. Data dari `/api/status` (10 dtk) dan `/api/nms` (30 dtk). Klik perangkat = buka di peta. |

### Aturan tampil peta
- **Ringkasan** (tanpa gedung terpilih): semua gedung, isi lantai dasar saat zoom ≥ 17,5.
- **Mode lihat** dengan gedung terpilih: gedung terpilih menampilkan lantai pilihan; gedung lain menampilkan lantai yang terakhir dilihat (atau lantai dasar).
- **Mode edit**: hanya gedung terpilih. **Mode fokus** menyembunyikan basemap dan menampilkan grid per meter.
- Kabel antar gedung digambar sampai gedung lawan; kabel antar lantai diwakili cincin "riser" yang bisa diklik untuk melompat.

### Alat gambar (CAD-style)
Snap ke titik/sisi/garis bantu/grid, ortho 45°, ketik ukuran saat menggambar, magnet tembok untuk perangkat dan titik belok kabel, undo/redo per pengguna, salin-tempel lintas lantai dan gedung (hanya jenis dan ukuran; relasi logis tangga tidak ikut). Logika snap dan magnet ada di `editorStore.ts`, geometrinya di `geo.ts`.

## 9. Modul analisis dan laporan

- **`analysis.ts`**: membangun graf (`graphology`) dari kabel, bobot = panjang dari `links.ts`. `shortestPath` memakai Dijkstra dua arah. `impactOf` menghitung perangkat yang terputus dari router (atau simpul berderajat tertinggi kalau tidak ada router) bila satu simpul dianggap mati.
- **`topology/tree.ts`, `topology/tidy.ts`**: pohon dari gateway (router yang menghubungkan paling banyak gedung lain), gedung di luar sorotan dilipat, kabel di luar pohon disimpan sebagai jalur cadangan; `tidy` menghitung posisi (AP dua kolom). Fungsi murni.
- **`topology/classify.ts`**: deteksi pola topologi dari graf lengkap (termasuk AP), fungsi murni dan deterministik. Ring (dari `findRings` di `topology/rings.ts`), mesh (blok biconnected ≥ 4 simpul yang bukan siklus; full bila semua pasangan tersambung), star (hub dengan ≥ 3 ujung berderajat 1), bus (rantai ≥ 4 router/switch/server yang simpul tengahnya hanya punya 2 tetangga jaringan; AP yang menggantung tidak memutus rantai), tree (komponen tanpa siklus dengan ≥ 2 hub), point-to-point (komponen 2 perangkat). Ringkasan: satu jenis = nama jenis itu, lebih dari satu = "Hybrid (…)"; star yang seluruhnya di dalam tree dianggap bagian tree. `patternHealth` generik: semua UP = Normal, semua DOWN = Mati, anggota UP masih tersambung lewat kabel pola = berkurang, terpecah = terpisah/terputus. Toolbar Topologi menampilkan satu chip per jenis (klik: semua → satu per satu → selesai) dan penanda peran di kartu perangkat. Uji: `tests/classify.test.ts`.
- **`coverage.ts`**: model log-distance, RSSI = Tx − 40 − 30·log10(d) − (jumlah tembok × redaman). Tembok = sisi ruangan tanpa duplikat. Grid maksimal sekitar 3000 sel. Hasil di-cache per argumen. Ini perkiraan, bukan hasil ukur.
- **`report.ts`**: PDF (denah vektor per lantai + tabel perangkat dan kabel), Excel (sheet Perangkat dan Kabel), serta CSV riwayat alarm (termasuk `alarm.note`).
- **PWA offline read-only**: `public/manifest.json`, `public/sw.js`, dan `src/offlinePwa.ts` menyimpan aset statis dan kerangka halaman secara network-first agar teknisi di ruang MDF/basement tetap dapat membuka snapshot peta terakhir dari IndexedDB.
- **Discovery L2 & metrik vendor**: `server/vendors/` disambungkan ke `server/metrics/vendors.ts` (`vendorMetricsProvider`) dan tabel SQLite `iface_hourly`; bila mode vendor tidak aktif, API menandai `source: 'dummy'` agar UI menampilkan pemberitahuan data simulasi.

## 10. Keamanan

- Gerbang login di server untuk semua jalur, termasuk data dan WebSocket. Peran ditegakkan di server (WebSocket read-only untuk viewer, cek peran di API).
- Data dari klien divalidasi di server sebelum disimpan permanen.
- Kata sandi scrypt; token sesi hanya disimpan sebagai hash; batas percobaan login.
- Token probe dibandingkan waktu-konstan; probe hanya bisa membaca daftar IP dan mengirim hasil ping.
- Kredensial dan token di `.env.local` / env container, tidak di repo.
- Argumen `ping` divalidasi dan dijalankan tanpa shell. Container berjalan sebagai user non-root.
- Batasan: HTTP polos kecuali dilindungi proxy HTTPS (flag `Secure` dipasang bila `x-forwarded-proto: https`). Perubahan peran berlaku untuk koneksi WebSocket baru (tab yang terbuka perlu dimuat ulang).

## 11. Batasan dan keputusan yang disengaja

- **Satu proses, satu instance.** Cukup untuk satu kampus.
- **Status live bergantung jangkauan.** Mode server hanya benar bila server menjangkau IP perangkat. Untuk kampus, pasang `scripts/probe.mjs` v2 di LAN (mendukung `NETMAP_PROBE_ID`, relay diagnostik read-only `NETMAP_PROBE_CONSOLE=1`, dan dorong snapshot vendor). Adapter SNMP/Cisco/MikroTik/LibreNMS ada di `server/vendors/`.
- **SQLite, bukan server database.** Satu file, backup harian `VACUUM INTO` lewat `worker_threads` agar event loop tidak tertahan.
- **Satu dokumen bersama dengan izin per gedung opsional.** Admin dapat membatasi editor ke daftar `allowedBuildings` pada `users.allowed_buildings`.
- **Basemap salinan lokal.** Tile z0-14 sekitar kampus (radius sekitar 10 km) ada di `public/basemap`, style di `src/basemapStyle.json`. Data OSM baru dan gedung di luar radius itu butuh `node scripts/fetch-basemap.mjs` lalu build ulang.

## 12. Perintah umum

```bash
npm run dev                         # pengembangan (node server/index.ts, mode dev Next)
npm run build && npm run start      # build Next lalu server produksi lokal
npm test                            # jest (unit, integrasi server, penjaga desain)
npm run test:e2e                    # Playwright desktop + ponsel (next build dulu)
npm run typecheck && npm run lint   # sama dengan CI (.github/workflows/ci.yml)
docker build -t campus-netmap:beta .
docker logs --tail 50 campus-netmap-beta

# alat admin (di dalam container: docker exec -it campus-netmap-beta node server/cli.ts ...)
node server/cli.ts export > peta.json          # cadangan isi peta
node server/cli.ts import peta.json            # server harus mati; versi "Sebelum impor" disimpan
echo 'sandi-baru' | node server/cli.ts user add nama editor "Nama Tampil"
echo 'sandi-baru' | node server/cli.ts user passwd nama
node server/cli.ts user list
node server/cli.ts backup
```
