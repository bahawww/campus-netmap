# Arsitektur campus-netmap

Dokumen ini menjelaskan bagaimana aplikasi tersusun: proses yang berjalan, alur data, model data, dan tanggung jawab tiap modul. Untuk cara menjalankan dan format data dasar, lihat [README](../README.md).

## 1. Gambaran umum

campus-netmap adalah peta indoor jaringan kampus: gedung → lantai → ruangan → perangkat → kabel. Aplikasi bisa diedit bersama-sama secara realtime, memantau status perangkat lewat ping, dan membuat laporan.

Seluruh sistem berjalan dalam **satu proses Node**: Vite dev server yang, selain melayani front-end React, memuat plugin sisi server (auth, kolaborasi, pemantau, versi data). Tidak ada database terpisah; penyimpanan berupa file JSON.

```mermaid
flowchart LR
  subgraph Browser
    UI[React UI<br/>MapLibre + panel]
    ST[Zustand stores]
    YD[Y.Doc lokal]
    UI <--> ST
    ST <--> YD
  end
  subgraph "Node (Vite dev server, container campus-netmap)"
    AU[auth<br/>cookie sesi]
    CO[collab<br/>WebSocket /collab]
    MO[monitor<br/>ping + /api/status]
    VE[versions<br/>/api/versions]
    SY[(Y.Doc server<br/>'netmap')]
    CO <--> SY
    MO -- baca IP --> SY
    VE -- snapshot / restore --> SY
  end
  FS[(public/data/*<br/>.netmap-data/*)]
  YD <-- WebSocket --> CO
  UI -- HTTP --> AU
  SY -- tulis tertunda 0,8 dtk --> FS
  MO --> FS
  VE --> FS
  FS -- seed saat dokumen kosong --> SY
```

## 2. Teknologi

| Lapisan | Pilihan |
|---|---|
| UI | React 19, TypeScript, Vite |
| Peta | MapLibre GL JS via `react-map-gl/maplibre`, basemap vektor OpenFreeMap |
| State UI | Zustand |
| Kolaborasi | Yjs (CRDT) + `y-websocket` (sisi server dipasang manual di plugin Vite) |
| Graf / analisis | `graphology`, `graphology-shortest-path` |
| Diagram topologi | `@xyflow/react` untuk menggambar; tata letak ditulis sendiri di `src/topology/layout.ts` |
| Laporan | `jspdf`, `jspdf-autotable`, `write-excel-file` (dimuat saat dibutuhkan) |

Geometri (snap, offset, putar, titik-dalam-poligon, dsb.) ditulis sendiri di `src/geo.ts` tanpa library, karena skalanya kecil (satu gedung) dan memakai pendekatan meter-per-derajat lokal.

## 2a. Deployment

Aplikasi berjalan di container Docker `campus-netmap` (`node:22-alpine`, root) dengan bind mount `/opt/campus-netmap → /app`. Perintah awal container adalah `npm ci && npm run dev -- --host 0.0.0.0 --port 5173`. Artinya **dev server dipakai sebagai server produksi**; tidak ada langkah build. Host yang diizinkan diatur di `server.allowedHosts` pada `vite.config.ts`.

Mode produksi tersedia: `npm run serve` (= `vite build && vite preview`). Semua plugin server (auth, collab, monitor, versi, denah) ikut jalan di `vite preview`; `/data/*` tetap dibaca dari `public/data` (bukan salinan di `dist/`), dan aset ber-hash dikirim gzip dengan cache `immutable`. Hasil ukur di beta: memori server ±110 MB (dev ±1,5 GB), unduhan awal ±0,7 MB / 26 request (dev ±16,6 MB / 72 request). Container masih memakai `npm run dev` sampai perintah awalnya diganti.

Konsekuensi praktis (mode dev):

- `node_modules` dimiliki root. Menambah dependency dilakukan di dalam container: `docker exec -w /app campus-netmap npm i <paket>`, lalu `chown 1000:1000 package*.json`.
- Perubahan `vite.config.ts` atau `server/*` me-restart server otomatis. Sesi login (di memori) hilang, dan sesi WebSocket tersambung ulang sendiri.

## 3. Struktur direktori

```
server/            plugin sisi server (hanya jalan di Node)
  monitor.ts       ping berkala + GET /api/status
  versions.ts      snapshot data + GET/POST /api/versions
vite.config.ts     plugin auth, collab, dan pemasangan monitor/versions
public/data/       data awal sekaligus salinan data terbaru (ditulis balik server)
src/
  main.tsx, App.tsx          titik masuk, tab Peta/Topologi
  types.ts                   tipe data domain
  geo.ts                     geometri murni (tanpa state)
  links.ts                   panjang & cakupan kabel (lantai / antar lantai / backbone)
  coverage.ts                perkiraan sinyal WiFi
  analysis.ts                graf jaringan, jalur terpendek, analisis dampak
  topology/layout.ts         mesin tata letak topologi (murni, tanpa library)
  report.ts                  ekspor PDF dan Excel
  live.ts                    status ping (polling) + klien API versi
  collab.ts                  Y.Doc, WebSocket, undo, kehadiran, log
  dataStore.ts               data domain + semua operasi ubah data
  editorStore.ts             state alat gambar (tool, draft, snap, clipboard)
  store.ts                   state tampilan (gedung/lantai aktif, filter, tab)
  components/                komponen UI (lihat bagian 8)
.netmap-data/      data runtime server (status ping, snapshot versi); di-gitignore
.env.local         kredensial login (NETMAP_USER / NETMAP_PASS); di-gitignore
```

## 4. Model data

Semua entitas disimpan sebagai objek JSON dengan `id`. Tipe lengkap ada di `src/types.ts`.

| Entitas | Bentuk | Catatan |
|---|---|---|
| **Building** | `{ id, name, outline, center, zoom, floors[], color? }` | `outline` = denah gedung (ring tertutup tidak diulang). Semua isi harus berada di dalamnya. |
| **Floor** | `{ level, name, color? }` | `level` angka internal (0 = lantai dasar), `name` label untuk pengguna. |
| **Room** (GeoJSON Polygon) | `kind: room \| corridor \| stair \| void` | `stair`: `toLevel`, `links[]`, `flat` (bordes), `ramp`. `void` = bukaan tanpa lantai, dilubangkan dari pelat lantai. |
| **Device** (GeoJSON Point) | `type: router \| switch \| ap \| server` | `ip`, `status` (manual), `ports`, `portInfo{vlan,note}`, `txPower` (AP). |
| **Link** | `{ a, b, kind: utp\|fiber\|wireless, via[], route, portA, portB, label }` | `a`/`b` = id perangkat; boleh lintas lantai dan lintas gedung. |
| **Door** (GeoJSON LineString) | `{ room, width, open, flip, out }` | Menempel di sisi ruangan induk. |

Aturan penting:

- **Tangga** = semua ruangan `stair` dengan `stair` (id tangga) yang sama, diurutkan `seq` dari bawah ke atas. Segmen = lajur (anak tangga/landai) atau bordes (`flat`); posisi tiap lantai bebas. Lantai tujuan tidak disimpan, tetapi diturunkan dari urutan (`stairDest` di `src/stairs.ts`). Data lama (`links[]` + `toLevel`) dimigrasi otomatis saat dimuat; migrasinya deterministik sehingga aman dijalankan beberapa klien sekaligus.
- **Panjang kabel** (`src/links.ts`) = jalur mendatar + kenaikan vertikal: 3,5 m per lantai untuk kabel antar lantai; kabel antar gedung (backbone) dianggap turun ke lantai dasar di kedua ujung.
- Relasi antar entitas hanya lewat id (`room` pada pintu, `building` dan `level` pada ruangan/perangkat). Tidak ada referensi objek.

## 5. Aliran data dan kolaborasi

Sumber kebenaran adalah satu `Y.Doc` bernama `netmap`:

- Satu `Y.Map` per jenis (`buildings`, `rooms`, `devices`, `links`, `doors`), isinya `id → objek JSON`.
- Satu `Y.Array` `log` untuk riwayat perubahan.

Alur baca/tulis di klien (`src/dataStore.ts`):

1. `load()` menyambung WebSocket dan menunggu sinkron pertama. Kalau dokumen di server kosong, data disemai dari `public/data/*` (dinormalisasi bila format lama).
2. `useDataStore.data` adalah salinan datar yang disusun ulang dari `Y.Map` setiap ada perubahan (lokal maupun dari orang lain).
3. Semua perubahan lewat fungsi `edit(fn)`. `fn` menerima data lama dan mengembalikan data baru (immutable). `pushDiff` membandingkan referensi per entitas dan hanya menulis yang berubah ke `Y.Map`. Dari diff yang sama dibentuk baris log ("ubah ruangan Lab 1", "tambah perangkat X"), baris beruntun yang sama dalam 30 detik digabung.
4. Edit lokal memakai origin `LOCAL`; hanya origin ini yang bisa di-undo (`Y.UndoManager`), jadi undo tidak membatalkan perubahan orang lain.

Konflik: dua orang mengubah entitas berbeda digabung otomatis; entitas yang sama, yang terakhir menang. Kehadiran (nama, warna, kursor, pilihan) memakai Yjs awareness.

Persistensi: server menulis ulang `public/data/*` (tertunda 0,8 detik setelah perubahan terakhir) dan menolak menimpa file bila dokumen kosong.

## 6. Plugin sisi server

Semua plugin dipasang di `vite.config.ts` pada `plugins`, dengan urutan `auth` lebih dulu.

### auth (`vite.config.ts`)
Gerbang login untuk seluruh halaman, `/data/*`, `/api/*`, dan upgrade WebSocket `/collab`. Kredensial dari `.env.local`; server menolak start bila kosong. Sesi: token acak di memori server, cookie `HttpOnly; SameSite=Strict`, berlaku 7 hari. Login gagal ditunda 1 detik. Satu akun, tanpa peran.

### collab (`vite.config.ts`)
WebSocket `/collab` ke `Y.Doc` `netmap`. Memeriksa `Origin == Host` dan mem-persist dokumen ke `public/data/*`.

### monitor (`server/monitor.ts`)
Tiap 15 detik me-`ping` IP semua perangkat di dokumen (maks 8 paralel, IP divalidasi, `execFile` tanpa shell). Perangkat dianggap DOWN setelah 2 kegagalan berturut-turut. Menyimpan keadaan dan riwayat naik/turun (maks 1000 kejadian) di `.netmap-data/status.json`. Dibaca klien lewat `GET /api/status`.

### versions (`server/versions.ts`)
Snapshot otomatis (paling sering 1 per 5 menit saat ada perubahan, maks 100 snapshot otomatis) dan snapshot manual di `.netmap-data/versions/`. `POST /api/versions/restore` menyimpan kondisi sekarang lebih dulu, lalu mengganti isi `Y.Map` dalam satu transaksi sehingga semua editor yang online ikut berubah.

## 7. State di klien

| Store | Isi | Persisten? |
|---|---|---|
| `useDataStore` (`dataStore.ts`) | Data domain + semua operasi ubah (`addRooms`, `setPts`, `addLink`, `linkStairs`, dst.) | Ya, lewat Yjs |
| `useEditor` (`editorStore.ts`) | Mode edit, alat aktif, draft gambar, snap/ortho/grid, magnet tembok, clipboard, jenis tangga | Tidak |
| `useMapStore` (`store.ts`) | Gedung/lantai aktif, **lantai terakhir per gedung**, perangkat terpilih, filter, tab Peta/Topologi, coverage | Tidak (hard refresh = bawaan) |
| `useLive` (`live.ts`) | `devices` (data lengkap tiap poll, termasuk RTT), `stable` (referensi yang hanya berganti bila status berubah; dipakai peta dan topologi), kejadian, saklar "pakai status ping" | Saklar di `localStorage` |
| `useAnalysis` (`analysis.ts`) | Sorotan jalur / dampak yang sedang tampil | Tidak |
| `useLog`, `useUndo`, `usePeers`, `useSync` (`collab.ts`) | Log, status undo/redo, pengguna online, status koneksi | Tidak |

## 8. Front-end

`App.tsx` merangkai panel kiri (mode lihat: `DevicePanel` + `Insights`; mode edit: `EditorPanel`), peta, dan overlay.

| Komponen | Peran |
|---|---|
| `MapView` | Satu-satunya pemilik peta MapLibre. Menurunkan semua sumber GeoJSON dari data (gedung, ruangan, tangga, pintu, kabel, perangkat, coverage, sorotan) dan mendaftarkan layer. Mengatur aturan tampil per zoom dan per lantai. |
| `EditorLayer`, `LinkLayer`, `Marquee`, `Ruler`, `Collaborators` | Handle edit (geser, ubah ukuran, titik belok kabel), kotak pilih, penggaris, kursor orang lain. |
| `Toolbar`, `Hud` | Toolbar CAD, bilah petunjuk dan status snap. |
| `EditorPanel` | Properti objek terpilih (ruangan, tangga, pintu, perangkat, kabel), daftar, impor/ekspor, `HistoryPanel`. |
| `DevicePanel`, `Insights` | Daftar perangkat, status live, backbone, analisis, coverage, laporan. |
| `PortGrid` | Kotak port per perangkat; bisa diedit di mode edit. |
| `Topology` | Menggambar diagram dari hasil `topology/layout.ts`: kartu perangkat, bingkai gedung dan ring, kabel ortogonal, hover/cari, arah, pengelompokan, lencana kesehatan ring. Anti-kedip: kanvas tersembunyi sampai fit selesai; hover/pencarian lewat konteks (array node/edge tidak berubah) dengan jeda niat 70/160 ms; status ping memakai referensi stabil `useLive.stable` (dimuat malas lewat `React.lazy`). |
| `FloorSwitcher` | Tombol lantai. |

### Aturan tampil peta
- **Ringkasan** (tanpa gedung terpilih): semua gedung, isi lantai dasar saat zoom ≥ 17,5.
- **Mode lihat** dengan gedung terpilih: gedung terpilih menampilkan lantai pilihan; gedung lain menampilkan lantai yang terakhir dilihat (atau lantai dasar).
- **Mode edit**: hanya gedung terpilih. **Mode fokus** menyembunyikan basemap dan menampilkan grid per meter.
- Kabel antar gedung digambar sampai gedung lawan; kabel antar lantai diwakili cincin "riser" yang bisa diklik untuk melompat.

### Alat gambar (CAD-style)
Snap ke titik/sisi/garis bantu/grid, ortho 45°, ketik ukuran saat menggambar, magnet tembok untuk perangkat dan titik belok kabel, undo/redo per pengguna, salin-tempel lintas lantai dan gedung (hanya jenis dan ukuran; relasi logis tangga tidak ikut). Logika snap dan magnet ada di `editorStore.ts`, geometrinya di `geo.ts`.

## 9. Modul analisis dan laporan

- **`analysis.ts`**: membangun graf (`graphology`) dari kabel, bobot = panjang dari `links.ts`. `shortestPath` memakai Dijkstra dua arah. `impactOf` menghitung perangkat yang terputus dari router (atau simpul berderajat tertinggi kalau tidak ada router) bila satu simpul dianggap mati.
- **`topology/layout.ts`**: mesin tata letak diagram topologi, fungsi murni `layoutTopology(nodes, edges, groups, opts) → { nodes, groups, clusters, edges }`.
  1. **Kedalaman** = jarak hop dari router (tanpa router: simpul berderajat tertinggi per komponen). Semua simpul sekedalaman berada di baris yang sama di seluruh diagram (core → distribusi → akses).
  2. **Jalur** = satu gedung (bingkai). Urutan jalur dipilih agar total jarak kabel antar-gedung minimum (permutasi penuh sampai 7 gedung, selebihnya penyisipan rakus).
  3. **Pohon rapi** per jalur: induk = tetangga satu tingkat di atas, berada di tengah anak-anaknya; anak diurutkan menurut arah kabel luarnya agar backbone tidak silang.
  4. **Sisir**: tiga atau lebih daun berderajat 1 di bawah satu induk (umumnya AP) dikelompokkan menjadi dua kolom dengan tulang punggung tengah.
  4b. **Ring**: siklus sederhana ≥ 3 simpul (dideteksi lewat blok biconnected pada graf router dan graf non-router, jadi uplink dari router tidak menggagalkan deteksi) dikontraksi saat menghitung kedalaman. Semua anggota satu baris, berurutan sesuai cincin dan berdampingan; kabel penutup cincin dirutekan di celah bawah baris. Bila anggotanya berdampingan dalam satu jalur, mesin mengeluarkan bingkai ring. `Topology.tsx` menambah kesehatan ring: Normal / Redundansi hilang (satu rangkaian UP tersisa) / Terpisah (dua atau lebih rangkaian) / Mati.
  5. **Rute kabel ortogonal** lewat jalur (track) di celah antar baris; jalur dipilih dengan penjadwalan interval sehingga kabel tidak saling menumpuk. Kabel sebaris yang bersebelahan digambar lurus.
  Arah RIGHT hanya memetakan koordinat abstrak (cross, layer) ke (y, x). Hasil tidak bergantung urutan masukan (diurutkan dulu menurut id), karena urutan iterasi Yjs bisa berbeda antar klien. `scripts/check-topology.mts` adalah uji properti: pada ribuan jaringan acak ia memeriksa tidak ada simpul tumpang tindih, bingkai hanya memuat isinya, semua kabel berujung di simpulnya dan tidak menembus simpul lain, serta determinisme (`npx tsx scripts/check-topology.mts`).
- **`coverage.ts`**: model log-distance, RSSI = Tx − 40 − 30·log10(d) − (jumlah tembok × redaman). Tembok = sisi ruangan tanpa duplikat. Grid maksimal sekitar 3000 sel. Hasil di-cache per argumen. Ini perkiraan, bukan hasil ukur.
- **`report.ts`**: PDF (denah vektor per lantai + tabel perangkat dan kabel) dan Excel (sheet Perangkat dan Kabel).

## 10. Keamanan

- Gerbang login di server untuk semua jalur, termasuk data dan WebSocket.
- Kredensial dari `.env.local` (di-gitignore); tidak ada rahasia di repo.
- Argumen `ping` divalidasi dan dijalankan tanpa shell.
- WebSocket menolak koneksi tanpa sesi dan memeriksa `Origin`.
- Batasan: satu akun, sesi di memori, HTTP polos kecuali dilindungi proxy HTTPS (flag `Secure` dipasang bila `x-forwarded-proto: https`).

## 11. Batasan dan keputusan yang disengaja

- **Dev server sebagai produksi.** Sederhana, tetapi bukan setup yang disarankan untuk beban besar; satu proses, satu instance.
- **Ping dari server.** Status live hanya benar bila server dapat menjangkau IP perangkat. Dari luar LAN kampus perangkat tampil DOWN; matikan saklar "Pakai status hasil ping" bila begitu. Status kabel hanya turunan dari status kedua ujungnya.
- **Tanpa database.** File JSON cukup untuk skala satu kampus; riwayat dibatasi (log 500 baris, snapshot otomatis 100).
- **Satu dokumen bersama.** Semua pengguna melihat dan mengedit data yang sama; belum ada peran atau izin per gedung.
- **Tes otomatis terbatas.** Hanya mesin tata letak topologi yang punya uji properti (`scripts/check-topology.mts`). Selebihnya verifikasi dilakukan dengan `tsc -p tsconfig.app.json` dan `tsc -p tsconfig.node.json`, serta uji manual di browser. Catatan: `tsc --noEmit` di root tidak memeriksa kode aplikasi karena `tsconfig.json` hanya berisi references.
- **Basemap dari jaringan.** Tile dan style OpenFreeMap diambil dari internet; bila gagal, dipakai fallback raster OSM.

## 12. Perintah umum

```bash
npm run dev                                       # server pengembangan (di container: otomatis)
npx tsc -p tsconfig.app.json --noEmit --incremental false   # cek tipe aplikasi
npx tsc -p tsconfig.node.json --noEmit --incremental false  # cek tipe plugin server
docker exec -w /app campus-netmap npm i <paket>   # tambah dependency
docker logs --tail 50 campus-netmap               # log server
```
