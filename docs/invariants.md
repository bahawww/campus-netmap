# Invarian Implisit `campus-netmap` (`feat/v4-twin`, HEAD `a7de3ae`)

> **Prinsip kejujuran verifikasi:** Pengujian berbasis properti (`fast-check`) adalah pencarian contoh balasan terarah (falsifikasi statistik), **bukan** bukti formal. Hanya invarian dengan **bukti aljabar lengkap** (ditulis di dokumen ini) yang berstatus **DIBUKTIKAN**. Untuk domain diskret kecil dipakai pemeriksaan exhaustif (*small-scope*). Status **DIPERBAIKI** berarti contoh balasan yang dulu tercatat sebagai `it.fails` sudah diperbaiki dan kini diuji sebagai tes `REGRESI: ...` (atau tes biasa), tanpa bukti formal.

Dokumen ini diperbarui sampai perbaikan invarian 2 dan 10 (transaksi campuran dan kabel dari void). Tidak ada `it.fails` tersisa: invarian 7(c) dinyatakan ulang dengan batas toleransi tepi 2e-7° yang disengaja dan kini diuji sebagai `it` biasa (lihat Rincian 7).

---

## Ringkasan Status

Status di tabel ini mengikuti aturan kejujuran di atas. **DIBUKTIKAN** = ada bukti tertulis lengkap di Rincian. **DIBUKTIKAN bersyarat** = bukti lengkap di bawah asumsi yang disebut. **CONTOH BALASAN** = ada input nyata yang melanggar invarian seperti tertulis, didokumentasikan sebagai `it.fails` di `tests/properties/counterexamples.prop.test.ts`. Selain itu status lama dipertahankan, dengan satu kalimat tentang penghalang bukti.

| # | Invarian | Modul | Status |
|---|---|---|---|
| 1 | Level lantai unik & kontigu `0..n-1` | `src/dataStore.ts`, `server/validate.ts` | **DIBUKTIKAN bersyarat** (induksi atas transaksi; dokumen awal/restore memenuhi). Contoh balasan `[0, 5]` lolos server sampai **DIPERBAIKI** `0c9cf14`, `b77fe74` |
| 2 | Referensi `building`, `level`, `room`, `a`/`b` selalu valid | `server/validate.ts` | **DIPERBAIKI + DIUJI** (transaksi campuran: entitas baru ditolak → perujuknya dibuang berantai di `flush`). Transaksi satu entitas: **DIUJI properti** |
| 3 | `Floor.outline` di dalam `building.outline` & memuat isi lantainya | `src/dataStore.ts`, `src/dataFloor.ts`, `src/geo.ts` | **DIBUKTIKAN bersyarat** (aritmetika real + celah toleransi `2e-7°`, data awal/impor/server valid; lihat 19 & 20). Bug `setPts` tangga & `mergeRooms` lubang **DIPERBAIKI** |
| 4 | Salinan tangga per lantai berjejak sama, `SHARED` identik, tidak melompati lantai | `src/stairs.ts`, `src/dataStairs.ts`, `src/dataStore.ts` | **CONTOH BALASAN** (`swapFloors` & `addFloor(at, shapeFrom)` dgn `Floor.outline` tengah sempit → melompati lantai). `geometry`/`SHARED` & bebas duplikat **DIBUKTIKAN**; bebas lompat **DIBUKTIKAN bersyarat** (`fitsBuilding` di lantai antara) |
| 5 | Anak tangga teratas selalu `STEP_CLEAR` di bawah puncak pelat atas $\forall k$ | `src/components/storeys3d.ts`, `src/components/twin3d.ts` | **DIBUKTIKAN aljabar** + **DIUJI properti** |
| 6 | Dinding 3D tidak menembus pelat lantai atas $\forall k$, $\forall H > 0$ | `src/components/storeys3d.ts`, `src/components/twin3d.ts` | **DIBUKTIKAN aljabar** (rumus `01c00dc`) + **DIUJI properti** (`REGRESI`, `floorH < 2.43 m`) |
| 7 | Simetri, dinding bersama, & refleksivitas `polysOverlap` | `src/geo.ts` | (a) **DIBUKTIKAN** (tepat, juga di floating-point); (b) **DIUJI properti**; (c) **DIBUKTIKAN bersyarat** (toleransi tepi `2e-7°` disengaja: `true` bila `center`/`inwardPts` > `2e-7°` dari tepi, kotak `min(w,h) > 4e-7° ≈ 4,42 cm`; ≤ itu `false`) |
| 8 | Konservasi luas `splitPolygon` & non-overlap antar potongan; nama batch unik | `src/split.ts`, `src/dataSplit.ts` | Nama batch unik **DIBUKTIKAN**; geometri **DIPERBAIKI + DIUJI properti** (penghalang: floating-point) |
| 9 | Sel coverage & AP planner menghormati lubang & `Floor.outline`; partisi `buildCoverage3d` utuh | `src/coverage.ts`, `src/apPlanner.ts` | **DIBUKTIKAN** (pusat sel, partisi, penempatan & penurunan `deadPct` ketat, `rssiBand`) |
| 10 | `routeOnGrid` ortogonal, bebas `void`/`holes`, tanpa simpul kolinear berurutan | `src/cableRoute.ts` | **DIPERBAIKI + DIUJI** (perangkat di dalam void → siku ortogonal di ujung, `simplifyPath`). Perangkat di sel terlewati: **DIUJI properti** |
| 11 | `migrateStairs` idempoten & deterministik | `src/stairs.ts` | **DIBUKTIKAN aljabar** + **DIUJI properti** |
| 12 | `rev` membalik arah `stairRun`, `stairParts`, & panah tangga | `src/stairs.ts`, `src/geo.ts` | **DIBUKTIKAN bersyarat**: `stairRun` tepat; `stairParts`/`stairSteps` dalam aritmetika real (pernyataan dipertajam) |
| 13 | Keunikan ID, `freeIp`, & nama penomoran otomatis | `src/dataUtil.ts`, `src/autoNumber.ts`, `src/uid.ts` | `freeIp` **DIBUKTIKAN bersyarat** (< 245 host terpakai); `readingOrder` permutasi **DIBUKTIKAN**; ID entitas **DIBUKTIKAN** per sesi, antar-klien probabilistik 2⁻⁴¹ |
| 14 | Undo/Redo CRDT satu klien kembali ke snapshot semula | `src/collab.ts`, `src/dataStore.ts` | **DIBUKTIKAN bersyarat** (kontrak `Y.UndoManager`: `trackedOrigins`, `stopCapturing`, satu klien, edit tak-kosong di `maps`) + **DIUJI properti** |
| 15 | Status live tunggal `up \| down \| none` & pembagian `floorTier` | `src/live.ts`, `src/components/twin3d.ts`, `src/topology/classify.ts` | `effStatus`/`countStatus` **DIBUKTIKAN**; `floorTier` **DIBUKTIKAN** (exhaustif atas domain hasil bagi); `classifyTopology` permutasi **DIBUKTIKAN bersyarat** (id unik); `findSpof` **DIUJI properti** |
| 16 | Ruangan `locked` kebal terhadap aksi edit ruangan | `src/dataStore.ts`, `src/dataSplit.ts`, `src/dataStairs.ts` | **DIBUKTIKAN bersyarat** (satu klien, `SHARED` tangga identik). Contoh balasan `setStairRange` **DIPERBAIKI** `44fa721` |
| 17 | Keamanan server validator: `makeWhoOf` fail-closed, peran `viewer` ditolak, log append-only | `server/validate.ts` | **DIBUKTIKAN bersyarat** (semantik observer Yjs; flush mikrotugas berjalan). Batasan revert per-entitas → lihat 2 |
| 18 | Konsistensi port & urutan isu (`findIssues`) | `src/ports.ts`, `src/links.ts`, `src/checks.ts` | **DIBUKTIKAN** (`portKey`, `portUsage`, `portConflict`, urutan `findIssues`) + **DIUJI properti** |
| 19 | Bentuk lantai sederhana (tanpa sisi bersilang) dan di dalam denah gedung (`ringInRing`) | `src/dataFloor.ts`, `src/geo.ts` | **DIBUKTIKAN bersyarat** (aritmetika real untuk `simpleRing`/`ringInRing` yang diperbaiki + batas pembulatan vs toleransi `2e-7°`; `B.outline` sederhana, tanpa cek server) |
| 20 | Isi lantai di dalam `floorShape`; `addFloor(shapeFrom)` menyalin bentuk tanpa memindahkan isi keluar | `src/dataFloor.ts`, `src/dataStore.ts` | **DIBUKTIKAN bersyarat** (analisis kasus semua aksi klien di aritmetika real + celah `2e-7°` & asumsi impor/server; bug `setPts` tangga & `mergeRooms` lubang **DIPERBAIKI**) |
| 21 | Void = lubang pelat tanpa dinding (`storeys3d`) | `src/components/storeys3d.ts` | **DIBUKTIKAN dari definisi kode** (baris diverifikasi ulang di `beta`) |
| 22 | Skala perangkat 3D dibatasi: skala ≥ 1, ukuran tampil ≤ 2.4 m bila perangkat < 2.4 m | `src/components/twin3dGeom.ts` | **DIBUKTIKAN aljabar** dari `deviceScale` |
| 23 | `edit(fn)` menulis ke dokumen bersama tepat `fn(d)` (diff per kunci) | `src/dataStore.ts` | **DIBUKTIKAN bersyarat** (id unik per jenis) |
| 24 | Undo hanya mengurungkan edit lokal pengguna (bukan migrasi, orang lain, atau log) | `src/collab.ts` | **DIBUKTIKAN bersyarat** (kontrak `trackedOrigins` Yjs) |
| 25 | Respons poll live yang lebih lama tidak menimpa yang lebih baru | `src/live.ts` | **DIBUKTIKAN** |
| 26 | `addDevices` memberi IP otomatis yang belum dipakai | `src/dataStore.ts`, `src/dataUtil.ts` | **DIBUKTIKAN bersyarat** (< 245 host terpakai per subnet; tidak ada batch campuran IP manual + otomatis) + uji batas `freeIp` |
| 27 | `duplicates(plan, existing)` tepat himpunan nilai bentrok | `src/autoNumber.ts` | **DIBUKTIKAN** + **DIUJI exhaustif** (3 nilai, panjang ≤ 4) |
| 28 | Aksi klien yang menghapus perangkat tidak meninggalkan kabel menggantung | `src/dataStore.ts` | **DIBUKTIKAN** (analisis kasus semua aksi; `importAll` dikecualikan, ditangkap server) |
| 29 | Telemetri: `utilRatio`/`latencyLossRatio` monoton & `[0,1]`; hilang = netral; tanpa metrik = perilaku lama; `cableShapeKey` invarian warna/lebar | `src/telemetry.ts`, `src/components/cables3d.ts` | **DIBUKTIKAN** + **DIUJI properti** (`tests/properties/telemetry.prop.test.ts`) |
| 30 | RF: RSSI `6 ≤ 5 ≤ 2.4 GHz`; material & `slabDb` monoton; tanpa field RF baru, `coverage`/`planAps` identik | `src/rf.ts`, `src/coverage.ts`, `src/apPlanner.ts` | **DIBUKTIKAN** + **DIUJI properti** (`tests/properties/rf.prop.test.ts`, `tests/rf.test.ts`) |
| 31 | PoE: `poeUsage` = jumlah tetangga UTP unik & tak bergantung urutan; ambang 90%/100% & 90/100 m; `err` sebelum `warn` | `src/poe.ts`, `src/checks.ts` | **DIBUKTIKAN** + **DIUJI properti** (`tests/properties/poe.prop.test.ts`) |
| 32 | Pin isu spasial: rujukan gedung/level valid; `author` dipaksa server; `viewer` ditolak | `server/pins.ts`, `server/validate.ts`, `src/pins.ts` | **DIBUKTIKAN bersyarat** (semantik observer Yjs & flush mikrotugas) + **DIUJI properti** (`tests/properties/pins.prop.test.ts`, `tests/pins.test.ts`) |
| 33 | Views/`TwinView`: round-trip `decode(encode(v)) = v`; `decode` acak tak melempar & selalu dalam batas; rujukan `bid` | `src/twinView.ts`, `server/validate.ts` | **DIBUKTIKAN bersyarat** (state ternormalisasi; `bid` via semantik observer Yjs) + **DIUJI properti** (`tests/properties/twinView.prop.test.ts`, `tests/viewsValidator.test.ts`) |
| 34 | Bidang potong 3D: tidak aktif → semua titik di dalam; `pick` tidak mengenai bagian terpotong | `src/components/twin3dSection.ts`, `src/components/twin3dGeom.ts` | Tidak aktif **DIBUKTIKAN**; `pick` **DIBUKTIKAN bersyarat** (toleransi `1e-6`) + **DIUJI properti** (`tests/properties/twin3dSection.prop.test.ts`) |
| 35 | Edit 3D: round-trip bingkai lokal `< 1 mm`; satu seret = satu undo; `floorShape` tetap berlaku | `src/components/twin3dEdit.ts`, `src/components/twin3dGeom.ts`, `src/dataStore.ts` | Round-trip **DIUJI properti** (invers analitik Web Mercator); undo & `floorShape` **DIBUKTIKAN bersyarat** (invarian 14, 20, 23) (`tests/properties/twin3dEdit.prop.test.ts`) |
| 36 | Diff snapshot: refleksif, simetri `added ↔ removed`, partisi; endpoint hanya-baca (`401`/`400`/`413`) | `src/diff.ts`, `server/versions.ts` | `diffData` **DIBUKTIKAN** + **DIUJI properti** (`tests/properties/diff.prop.test.ts`); endpoint **DIBUKTIKAN dari kode** + **DIUJI** (`401`/`400`/`404`/hanya-baca di `tests/server.test.ts`; `413` di kode) |
| 37 | Rak: `slotsOverlap` simetris; tanpa `uPos` tak pernah bertabrakan; partisi `groupRacks` | `src/rack.ts`, `src/checks.ts` | **DIBUKTIKAN** + **DIUJI properti** (`tests/properties/rack.prop.test.ts`) |
| 38 | Penggaris 3D: simetris, `≥ 0`, ketaksamaan segitiga, `Δz` bebas faktor terurai | `src/components/twin3dRuler.ts` | Simetris, `≥ 0`, `Δz` **DIBUKTIKAN**; segitiga **DIBUKTIKAN bersyarat** (tepat untuk `dz`/lintang tetap; `~1e-3 m` akibat `mPerDeg`) + **DIUJI properti** (`tests/properties/twin3dRuler.prop.test.ts`) |
| 39 | Undo dua klien: entitas berbeda, konflik kunci sama (B menang tetap; A menang tidak menghapus entitas), pemulihan versi (clear tumpukan pada klien pemulih), `captureTimeout` 500 ms; batas 200 langkah undo & 100 versi otomatis | `src/collab.ts`, `src/components/HistoryPanel.tsx`, `src/dataStore.ts`, `server/versions.ts` | **DIPERBAIKI + DIUJI** (`tests/collabUndo.test.ts`, `tests/diff.test.tsx`, `tests/server.test.ts`) |
| 40 | Seret 2D = satu langkah urung: `captureTimeout` = ∞ selama seret dan dipulihkan ke 500 di semua jalur keluar (lepas di mana saja termasuk mouseup/touchend di window, Enter, Esc, blur, tab tersembunyi, unmount, handle hilang di tengah seretan); Esc mengurungkan hanya langkah seretan itu (redo-nya dibuang), juga untuk seret handle, dan gerakan sesudah Esc tidak menulis; tekan di handle marker tidak memulai seret badan di MapView; padding peta yang berubah karena tekan memilih (inspektor buka) baru diterapkan sesudah lepas, jadi peta tidak bergeser di bawah kursor selama seret (2D dan 3D); isian (input/textarea/select/contentEditable) tidak pernah ditahan kurung yang tertinggal; seret 3D menulis hanya saat lepas sehingga Esc 3D tidak menulis dan tumpukan undo tetap | `src/dragAssist.ts`, `src/components/EditorLayer.tsx`, `src/components/MapView.tsx`, `src/components/twin3dEdit.ts` | **DIUJI** (`tests/dragAssist.test.ts`, `tests/editorHandleDrag.test.tsx`, `tests/mapPick.test.ts` "tekan di handle marker", "padding peta ... sesudah lepas", `tests/properties/twin3dEdit.prop.test.ts` "Esc 3D di MapView") |
| 41 | `moveToLevel`: satu langkah undo; hanya perangkat + ruangan non-tangga satu gedung; ruangan `locked` (ref. 16), tangga, di luar `floorShape` lantai tujuan (ref. 20), gedung lain, dan id tak dikenal dilewati; pintu ikut ruangannya; kabel tidak disentuh sehingga tidak ada yang menggantung (ref. 28) | `src/dataBulk.ts`, `src/dataStore.ts`, `src/floorOps.ts` | **DIUJI** (`tests/dataBulk.test.ts` termasuk dua klien, `tests/floorOps.test.ts`) |
| 42 | `addLinks`: satu langkah undo; tidak ada kabel ke diri sendiri, ke perangkat yang tidak ada, atau pasangan ganda (juga terhadap kabel lama). Keunikan port bukan tugas `addLinks`: pemanggil (`planUplinks`, `fillPorts`) memilih port bebas dan tidak melebihi jumlah port; hulu yang jumlah portnya belum diisi dianggap berkapasitas tak terbatas dan ujungnya dibiarkan tanpa label port | `src/dataBulk.ts`, `src/autoConnect.ts` | **DIUJI** (`tests/dataBulk.test.ts`; properti `tests/properties/autoConnect.prop.test.ts`) |

---

## Rincian Invarian

### 1. Level lantai unik dan kontigu `0..n-1`
- **Pernyataan formal:** Untuk setiap gedung $b$, $\text{levels}(b) = [f.\text{level} \mid f \in b.\text{floors}]$ memenuhi $|\text{levels}(b)| = n \ge 1$ dan himpunannya tepat $\{0, 1, \dots, n-1\}$ (urutan array bebas).
- **Status:** **DIBUKTIKAN bersyarat.**
- **Koreksi:** dokumen versi sebelumnya menulis bahwa lompatan `0 → 5` "kini ditolak" `checkEntity`. Itu keliru: `CHECKS.buildings` hanya menolak duplikat (`server/validate.ts:51`), dan tes `:187` hanya menguji duplikat. Contoh balasan: `floors = [{level:0},{level:5}]` dan `[{level:-1},{level:0}]` lolos. **DIPERBAIKI** di `0c9cf14` dan `b77fe74` (`relation`, `server/validate.ts:77-82`), uji `REGRESI: checkEntity menolak floors[].level yang tidak tepat 0..n-1 (lompat / negatif), gedung lama tak kontigu tetap bisa diedit` (memuat pemeriksaan exhaustif semua array level di $\{-1..3\}$ panjang 1..4). Fixture `tests/validate.test.ts` yang membuang lantai tengah (menghasilkan `[0, 2]`, keadaan yang tidak pernah dikirim klien) diganti membuang lantai teratas.
- **Bukti, sisi server (induksi atas transaksi):** Misal $S_t$ isi `buildings` setelah transaksi ke-$t$ dan validator selesai.
  - *Basis:* dokumen awal, seed (`SEED` di klien = origin koneksi di server, jadi diperiksa), dan restore (`RESTORE`, tidak diperiksa) memenuhi invarian. Ini **asumsi**.
  - *Langkah, origin `SERVER`/`RESTORE`:* tidak diperiksa (`:181`); diasumsikan memenuhi (validator sendiri hanya menulis nilai lama).
  - *Langkah, origin koneksi:* untuk tiap kunci gedung yang berubah, ada dua kemungkinan. (i) `checkEntity` lolos: `CHECKS.buildings` menjamin `floors.length ≥ 1` dan level unik (`:49-51`); `relation` menjamin `ok(v)`: setiap level bilangan bulat dengan $0 \le l < n$ dan semuanya unik (`:80-81`). $n$ bilangan berbeda di $[0, n)$ = tepat $\{0..n-1\}$ (pigeonhole). Cabang alternatif `isObj(old) && !ok(old)` hanya aktif bila nilai lama sudah melanggar, dan menurut hipotesis induksi itu tidak pernah terjadi. (ii) gagal atau peran `viewer`: `flush` memasang kembali `ch.oldValue` (`:168`), yang memenuhi menurut hipotesis induksi, atau menghapus gedung baru. Penghapusan gedung tidak menambah gedung yang melanggar. $\blacksquare$
  - *Asumsi:* `flush` (dijadwalkan `queueMicrotask`) sempat berjalan. Di antara transaksi dan `flush` keadaan melanggar bisa terlihat sesaat.
  - *Catatan:* cabang `!ok(old)` adalah escape hatch untuk gedung yang sudah tak kontigu di luar asumsi basis: data lama, atau snapshot lama yang dipulihkan lewat `RESTORE` (tidak divalidasi; snapshot sebelum `958fda9` bisa tak kontigu). Menolak edit gedung seperti itu justru merusak: `addFloor`/`removeFloor`/`mergeFloors` menggeser level ruangan, perangkat, dan pintu di transaksi yang sama, dan revert per entitas hanya mengembalikan gedungnya, sehingga isi lantai tertinggal di level yang tidak ada. Versi pertama perbaikan (`0c9cf14`, "himpunan level sama") punya masalah ini; `b77fe74` melebarkannya.
  - *Risiko sisa (ditutup):* `importAll` kini merapatkan level tiap gedung ke 0..n-1 di `normalize` (urutan level lama dipertahankan; ruangan, perangkat, dan pintu ikut dipetakan; properti di `floorOps.prop.test.ts`). Bila gedung tetap ditolak karena alasan lain, isinya dibuang berantai oleh server (invarian 2), tidak yatim.
- **Bukti, sisi klien (setiap aksi yang mengubah `floors` mempertahankan invarian):** misal level semula $\{0..n-1\}$.
  - `addBuilding`: `[{level: 0}]`.
  - `addFloor` (`src/dataStore.ts:301-332`): `level = min(max(0, at), n)`. Lantai $\ge$ level naik 1, lalu level disisipkan: $\{0..\text{level}-1\} \cup \{\text{level}\} \cup \{\text{level}+1..n\} = \{0..n\}$.
  - `removeFloor` (`:352-368`): hanya bila $n \ge 2$ dan level ada. Level dibuang, yang di atasnya turun 1: $\{0..n-2\}$.
  - `swapFloors`: `sw` adalah transposisi, jadi himpunan tetap.
  - `mergeFloors` (`:417-437`): `gone` = $k$ level terpilih selain yang terkecil. Untuk $l \notin \text{gone}$, `map(l)` $= l - |\{g \in \text{gone} : g < l\}|$ = peringkat $l$ di $\{0..n-1\} \setminus \text{gone}$. Hasilnya $\{0..n-1-k\}$.
  - `mergeBuildings` (`:440-468`): gabungan himpunan $\{0..n_i-1\}$ adalah $\{0..\max n_i - 1\}$.
  - `renameFloor`, `setFloorOutline`, `updateFloor`: level tidak berubah. `updateFloor(patch)` secara tipe bisa memuat `level`, tetapi semua pemanggil hanya mengirim `plan`/`color`/`height`.
  - `updateBuilding(id, patch)`: secara tipe bisa mengganti `floors`; satu-satunya pemanggil di `src` (`BuildingSection.tsx:39`) hanya mengirim `color`. Tes memakainya untuk mengganti `floors`, tetapi selalu dengan `0..n-1`.
  - `importAll`: level dirapatkan ke 0..n-1 di `normalize` sebelum dikirim, jadi tidak memicu penolakan level di server.
- **Uji:** `tests/properties/floorOps.prop.test.ts` (`REGRESI: removeFloor harus menjaga minimal 1 lantai`), `tests/properties/validate.prop.test.ts` (dua `REGRESI` level).

### 2. Referensi entitas (`building`, `level`, `room`, `a`/`b`) selalu valid
- **Pernyataan formal:**
  - $\forall r \in \text{rooms} \cup \text{devices} \cup \text{doors}: \exists b \in \text{buildings}: b.\text{id} = r.\text{building} \land r.\text{level} \in \{f.\text{level} \mid f \in b.\text{floors}\}$.
  - $\forall d \in \text{doors}: \exists r \in \text{rooms}: r.\text{id} = d.\text{room}$.
  - $\forall l \in \text{links}: \exists d_a, d_b \in \text{devices}: d_a.\text{id} = l.a \land d_b.\text{id} = l.b \land l.a \ne l.b$.
- **Status:** **DIPERBAIKI + DIUJI** untuk transaksi campuran: `flush` di `server/validate.ts` membuang berantai entitas yang merujuk kunci yang baru ditolak (gedung → ruangan/perangkat/pintu, ruangan → pintu, perangkat → kabel) sampai tetap. Alasan aman: kunci yang ditolak tidak ada sebelum transaksi, jadi perujuknya pasti juga baru di transaksi itu. Dua contoh balasan di `counterexamples.prop.test.ts` kini tes `REGRESI`. Transaksi yang hanya mengubah satu entitas: **DIUJI properti** (`958fda9`, `4f34270`, `87d5a45`). Batasan: penolakan *update* (bukan entitas baru) tidak dibuang berantai; data lama yang direvert tetap utuh.
- **Contoh balasan (sudah DIPERBAIKI, lihat Status):** sebelum pembuangan berantai di `flush`, validator memeriksa tiap entitas terhadap isi dokumen **setelah** transaksi, lalu mengembalikan entitas yang gagal satu per satu (Batasan 1).
  1. Satu transaksi editor: `buildings.set('b2', {…, name: 'x'.repeat(201)})` dan `rooms.set('r2', {…, building: 'b2'})`. `r2` lolos `relation` karena `b2` ada saat diperiksa; `b2` gagal (`name` > 200) lalu dihapus oleh `flush`. Hasil: `r2.building` menunjuk gedung yang tidak ada.
  2. Sama untuk kabel: `devices.set('d9', {type: 'toaster', …})` dan `links.set('l9', {a: 'd1', b: 'd9'})`. `d9` ditolak dan dihapus; `l9` tetap.
  - Uji: `REGRESI: inv 2: gedung ditolak + ruangan sah …` dan `REGRESI: inv 2: perangkat ditolak + kabel sah …` (dulu `it.fails`, kini `it`).
  - Perbaikan: pembuangan berantai di `flush` sampai titik tetap (lihat Status).
  - Klien resmi **bisa** memicunya: `importAll` mengirim seluruh berkas sebagai satu transaksi `LOCAL`. Gedung di berkas itu yang ditolak server (nama > 200 karakter, > 200 lantai, koordinat di luar jangkauan, atau sejak `0c9cf14` gedung baru dengan level tak kontigu) meninggalkan ruangan, perangkat, dan pintunya yatim. Aksi editor lain membangun entitas dari data yang sudah lolos, jadi jarang memicunya.

### 3. `Floor.outline` di dalam `building.outline` dan memuat seluruh isi lantai
- **Pernyataan formal:** $\forall b \in \text{buildings}, \forall f \in b.\text{floors}$: jika `f.outline` ada, maka $\text{poly}(f.\text{outline}) \subseteq \text{poly}(b.\text{outline})$, dan $\forall e \in (\text{rooms} \cup \text{devices})$ pada $(b.\text{id}, f.\text{level})$, $e$ memenuhi `fitsBuilding`/`inBuilding` terhadap `floorShape(b, f.level)`.
- **Status:** **DIBUKTIKAN bersyarat** (aritmetika real untuk predikat bertoleransi + batas pembulatan + asumsi awal/impor/server). Dua contoh balasan baru (`setPts` salinan tangga dan `mergeRooms` di sekitar lubang) kini **DIPERBAIKI**.
- **Bukti (aritmetika real, merujuk rincian di invarian 19 & 20):**
  1. *Kandungan bentuk lantai ($\text{poly}(f.\text{outline}) \subseteq \text{poly}(b.\text{outline})$):* pada pembuatan/pengubahan langsung (`setFloorOutline`, `src/dataStore.ts:661-668` → `floorOutlineError`, `src/dataFloor.ts:30-39`), `simpleRing` dan `ringInRing` membuktikan $\text{poly}(f.\text{outline}) \subseteq \text{poly}(b.\text{outline})$ di bawah aritmetika real (bukti penuh di invarian 19). Operasi lain menjaga sifat ini: `addFloor` (`:328,347`) menyalin `outline` dari `shapeFrom` di gedung yang sama; `swapFloors` (`:363`) dan `removeFloor` (`:384`) menjaga/menggeser pasangan `Floor.outline` bersama levelnya; `mergeFloors` (`:450-454`) mengambil `unionPolys` atas `Floor.outline` yang sudah berada di dalam poligon sederhana `b.outline` (menurut Teorema Kurva Jordan komponen luar gabungannya tetap di dalam `b.outline`) atau kembali mengikuti `b.outline`; `mergeBuildings` (`:475-481`) mengambil `unionPolys(have.map(b => floorShape(b, l).outline))` yang masing-masing di dalam `b.outline ⊆ ring` sehingga gabungannya juga di dalam `ring` (atau `undefined` = ikut `ring`); `setOutline` tanpa `carry` (`:281`) memaksa `ringInRing(f.outline, pts)` untuk tiap lantai ber-`outline`, sedangkan dengan `carry` (`:286`) mentransformasi `b.outline` dan tiap `f.outline` dengan fungsi yang sama. $\blacksquare$
  2. *Kandungan isi lantai (`fitsBuilding`/`inBuilding` terhadap `floorShape(b, f.level)`):* dibuktikan dengan analisis kasus penuh seluruh aksi mutasi klien di invarian 20, sesudah memperbaiki dua celah: (a) `canPlace` (`src/dataStore.ts:257-265`) kini memeriksa `fitsBuilding(pts, floorShape(sb, seg.properties.level))` untuk **semua** salinan tangga saat `setPts` mengubah satu salinan lalu disebar `syncStairs`; (b) `mergeRooms` (`:420`) kini memeriksa `fitsBuilding(ring, floorShape(b, level))` karena `unionPolys` membuang lubang dalam (dan menolak `stair` di `:415`).
- **Celah toleransi & floating-point:**
  - Predikat geometri (`inRing` `src/geo.ts:91`, `strictIn` `:122`, `ringInRing` `:139-158`, `inBuilding` `:387`, `fitsBuilding` `:393`) memakai toleransi `2e-7°` ($\approx 2{,}2\text{ cm}$) agar dinding bersama tidak ditolak. Di koordinat kampus (`[110.43, -7.05]`), pembulatan IEEE-754 relatif ~1e-15 ($\sim 10^{-13\circ} \approx 0{,}01\,\mu\text{m}$), sehingga toleransi `2e-7°` mendominasi galat pembulatan sebesar $\sim 10^6\times$.
  - Akibat toleransi `2e-7°`: (i) komposisi dua toleransi (mis. `Floor.outline` $\le 2\text{e-}7^\circ$ di luar `b.outline`, lalu ruangan $\le 2\text{e-}7^\circ$ di luar `Floor.outline`, kemudian `setFloorOutline(..., null)`) dapat melampaui `2e-7°` dari `b.outline`; (ii) `rotatePt` memakai skala meter lokal sedangkan `distToRing` memakai jarak derajat (anisotropi $\cos(-7{,}05^\circ) \approx 0{,}9924$, selisih $< 0{,}8\%$); (iii) `unionPolys` (`src/geo.ts:322,380`) menguantisasi simpul ke $0{,}1\text{ mm} \approx 9\text{e-}10^\circ \ll 2\text{e-}7^\circ$; (iv) `fitsBuilding` hanya memeriksa sudut ruangan dan lubang (lihat catatan di invarian 20).
- **Asumsi:** (i) data awal, hasil `importAll` (`src/dataStore.ts:704`), dan sinkronisasi server memenuhi invarian (`server/validate.ts` dan `importAll` tidak memeriksa geometri); (ii) `setOutline(..., carry)` dipanggil dengan transformasi kaku/konformal yang konsisten dengan `pts`; (iii) `updateBuilding`/`updateFloor` tidak dipanggil langsung dengan `outline`/`floors` tak tervalidasi (semua pemanggil di `src/` hanya mengirim `color`/`height`/`plan`).
- **Perbaikan terdahulu & baru:** `8fc4cd0` (mode & cek), `f3fb95a` (target snap), `09b4a89` (`ringInRing`), `4f34270` (`simpleRing`), `958fda9` (`mergeBuildings`, `addFloor(shapeFrom)`), serta perbaikan baru di cabang ini pada `canPlace` (`src/dataStore.ts:257-265`) dan `mergeRooms` (`:415,419-420`).
- **Uji:** `tests/properties/counterexamples.prop.test.ts` (dua `REGRESI: inv 3 & 20`), `tests/properties/floorOps.prop.test.ts` (`REGRESI: setFloorOutline ...`, `REGRESI: addFloor(copyLevel, shapeFrom) ...`, `REGRESI: mergeBuildings ...`), `tests/properties/geo.prop.test.ts` (`numRuns: 150`).

### 4. Konsistensi salinan tangga per lantai
- **Pernyataan formal:** Untuk setiap `sid` di `stairIndex(rooms)`: semua salinan $f \in \text{segs}(\text{sid})$ memiliki `geometry` serta properti `SHARED` (`shape`, `ramp`, `axis`, `rev`, `name`, `locked`, `color`) identik; setiap lantai di rentang $[\min L, \max L]$ tepat muncul satu kali tanpa melompati lantai dan tanpa duplikasi.
- **Status:** **DIBUKTIKAN bersyarat** (untuk seluruh operasi lantai dan tangga lewat store/UI; syaratnya tidak ada panggilan store langsung non-lantai yang menambah/menghapus/mengubah `kind` hanya satu salinan `sid`).
- **Argumen kasus penuh `syncStairs` & `fixStairs` atas operasi lantai dan tangga:**
  Misal sebelum operasi tiap `sid` sudah memenuhi invarian 4.
  - **1. `syncStairs(prev, next)` (`src/stairs.ts:43-56`) pada setiap `edit()` (`src/dataStore.ts:175`):**
    Loop `:46-49` memilih untuk tiap `sid` salinan **pertama** di `next` yang baru (`!old`) atau berubah `geometry`/salah satu kunci `SHARED` (`!sameShared(old, f)`). Jika dua salinan satu `sid` berubah berbeda dalam satu edit, yang muncul lebih dulu di `next` menang. Loop `:51-55` menyalin `geometry` dan ketujuh kunci `SHARED` (`:40`) ke seluruh salinan `kind === 'stair'` ber-`sid` sama. Akibatnya setelah `edit()` selesai, seluruh salinan tiap `sid` pasti ber-`geometry` dan `SHARED` identik. Perubahan `level` saja (atau `building` pada `mergeBuildings`) menjaga `sameShared(old, f) === true` sehingga tidak menimpa balik.
  - **2. `fixStairs(d, bid)` (`src/dataStairs.ts:63-99`):**
    Untuk setiap `sid` di gedung `bid`, `stairIndex` (`src/stairs.ts:18-23`) mengurutkan `segs` berdasar `level` naik lalu `id.localeCompare`. (i) *Dedup* (`:74-78`): menyimpan tepat satu salinan per `level` di `kept` (`kept.length >= 1`) dan mencatat sisanya di `drop`, lalu memindahkan pintu dari salinan yang dibuang ke salinan `k` (`:97`). (ii) *Isi celah* (`:83-87`): untuk tiap level `l` di `b.floors` dengan `kept[0].level < l < kept[last].level` dan `l ∉ have`, menyisipkan salinan baru (ber-`id = newId() + n++` unik, `geometry` & `SHARED` sama dengan `base = kept[0]`) jika `fitsBuilding(ring, floorShape(b, l))` (`:84`); bila `!fitsBuilding`, `fixStairs` langsung mengembalikan `null` sehingga pemanggil di `edit()` mengembalikan `d` semula (data tidak berubah dan undo tidak tercatat). (iii) *Nama* (`:88-90`): jika `autoName(base.properties.name)`, memperbarui `name` semua salinan di `copies` menjadi `stairName(fname, levels)`.
  - **3. Kasus tiap operasi lantai di `src/dataStore.ts`:**
    1. `addFloor(bid, name, copyLevel, at, shapeFrom)` (`:323-358`): mengembalikan `number | null`. Bila `shapeFrom` menyisipkan lantai ber-`Floor.outline` sempit di tengah rentang tangga yang tak muat, `fixStairs` mengembalikan `null`, `edit()` mengembalikan `d` tanpa transaksi/undo, dan `addFloor` mengembalikan `null` (ditolak di `StructureTab.tsx` dengan `toast.error`). Bila diterima, tangga yang melintas mendapat salinan di `at` dan tangga salinan bersebelahan tersambung.
    2. `swapFloors(bid, a, b)` (`:360-377`): mengembalikan `boolean`. Bila pertukaran menaruh lantai ber-`Floor.outline` sempit di tengah rentang tangga yang tak muat, `fixStairs` mengembalikan `null`, `edit()` mengembalikan `d` tanpa transaksi/undo, dan `swapFloors` mengembalikan `false` (`StructureTab.tsx` menampilkan `toast.error` dan tidak menggeser `level` aktif).
    3. `removeFloor(bid, level)` (`:383-400`): menghapus salinan di `level` dan menurunkan level `> level` sebesar `-1`. Celah otomatis tertutup tanpa perlu `fitsBuilding` baru; `fixStairs` memperbarui `stairName`. **Kontigu selalu terjaga.**
    4. `mergeFloors(bid, levels)` (`:449-469`): memetakan `gone` ke `target = min(ls)` dan memadatkan level tersisa. Duplikat yang jatuh di `target` dibuang oleh `fixStairs` sambil memindahkan pintunya. Setiap level baru di `[min L', max L']` sudah memiliki minimal satu salinan asal. **Kontigu selalu terjaga.**
    5. `mergeBuildings(tid, oids)` (`:471-505`): menggabungkan beberapa gedung ke `tid` tanpa mengubah level; bila lantai antara pada hasil gabungan tak memuat tangga yang melintasinya, `fixStairs` mengembalikan `null` dan `mergeBuildings` menolak (`false`) tanpa mengubah data/undo.
    6. `renameFloor` (`:379-380`), `setFloorOutline` (`:670-677`), `updateFloor` (`:679-680`): tidak menambah/memindah/menghapus salinan tangga (`setFloorOutline` menolak bentuk yang membuang tangga di lantai itu).
  - **4. Operasi tangga & catatan non-lantai:** `addStair` (`src/dataStairs.ts:19-34`) dan `setStairRange` (`:37-57`) membentuk/mempertahankan satu salinan per lantai di `span` (kontigu) bila seluruhnya memenuhi `fitsBuilding`; `mergeRooms` (`src/dataStore.ts:424`) menolak `stair`. Panggilan store langsung non-lantai (`removeItems([satuSalinan])`, `updateRoom(satuSalinan, { kind: 'room' })`, `addRooms` dengan `stair: sidLama`) di luar cakupan operasi lantai (UI `deleteSelected` menghapus seluruh salinan `sid`).
- **Uji:** `tests/properties/counterexamples.prop.test.ts` (dua `REGRESI: inv 4` + uji properti urutan acak operasi lantai), `tests/properties/floorOps.prop.test.ts` (`REGRESI: addFloor(at) ...`, `REGRESI: swapFloors ...`, `REGRESI: mergeFloors ...`), `tests/properties/stairs.prop.test.ts` (`numRuns: 120`).

### 5. Anak tangga teratas selalu `STEP_CLEAR` di bawah puncak pelat atas $\forall k \ge 0$
- **Pernyataan formal:** Untuk setiap tangga pada lantai $L$ menuju $L_{\text{above}} > L$ dengan $\text{totalRise} = \text{elevation}(b.\text{id}, L_{\text{above}}) - \text{elevation}(b.\text{id}, L) > 0$, dan untuk setiap faktor terurai $k \in [0, \text{EXPLODE\_MAX}]$ ($f = 1 + k(Z_{\text{EXAG}} - 1)$):
  $$\max_{s \in \text{steps}(L)} \text{top}(s, k) = \text{elevation}(b.\text{id}, L_{\text{above}}) \cdot f + \text{SLAB\_H} - \text{STEP\_CLEAR}.$$
- **Status:** **DIBUKTIKAN aljabar** + **DIUJI properti** (`tests/properties/storeys3d.prop.test.ts:41`, `numRuns: 100`). Tidak berubah pada `01c00dc`.
- **Bukti aljabar:**
  1. `TOP_EXPR = z0·f + offTop + fh·f` (`src/components/twin3d.ts:18`). Untuk pelat tujuan, `storeys3d.ts:96` memakai $z_0 = \text{elevation}(L_{\text{above}})$, $\text{offTop} = \text{SLAB\_H}$, $\text{fh} = 0$, sehingga $\text{top}_{\text{slab}}(k) = \text{elevation}(L_{\text{above}}) f + \text{SLAB\_H}$.
  2. Anak tangga memakai $z_0 = \text{elevation}(L)$ dan $\text{offTop} = \text{SLAB\_H} - \text{STEP\_CLEAR}$ (`storeys3d.ts:49`). Nilai `fh` berada di $[0, \text{totalRise}]$ karena `zFrom`, `zTo` ∈ $\{0, \text{half}, \text{totalRise}\}$ dan `fh` setiap anak tangga adalah interpolasi di antara keduanya (`storeys3d.ts:66`). Flat `fh = half ≤ totalRise`.
  3. Anak tertinggi (`t1 = 1`, flight terakhir) memiliki `fh = totalRise`, sehingga maksimum tercapai: $z_0 f + (\text{SLAB\_H} - \text{STEP\_CLEAR}) + \text{totalRise}\cdot f = \text{top}_{\text{slab}}(k) - \text{STEP\_CLEAR}$ untuk setiap $f \ge 1$. $\blacksquare$

### 6. Dinding 3D tidak menembus pelat lantai atas $\forall k$, $\forall H > 0$
- **Pernyataan formal:** Untuk setiap dinding ruangan pada lantai $L < n-1$ dengan $H = \text{floorH}(b.\text{id}, L)$ dan $\forall k \in [0, \text{EXPLODE\_MAX}]$: $\text{base}_{\text{wall}}(k) < \text{top}_{\text{wall}}(k) \le \text{base}_{\text{slab}}(L+1, k)$.
- **Status:** **DIBUKTIKAN aljabar** untuk semua $H > 0$ (rumus `01c00dc`). Ini menggantikan bukti lama yang hanya berlaku untuk $H \ge 2.43\text{ m}$.
- **Rumus di kode** (`src/components/storeys3d.ts:8-9,77`):
  - `WALL_FRAC = 0.4`, `SLAB_H = 0.3`.
  - `wall(...)`: `fh = floorH(id, level) · WALL_FRAC`, dan dinding dibuat **hanya bila** `fh > SLAB_H`.
  - `off = SLAB_H`, `offTop = 0`, `z0 = elevation(id, L)`.
  - Dengan `TOP_EXPR = z0·f + offTop + fh·f` (`twin3d.ts:18`) dan `BASE_EXPR = z0·f + off` (`twin3d.ts:17`):
    - $\text{base}_{\text{wall}}(k) = z_0 f + \text{SLAB\_H}$
    - $\text{top}_{\text{wall}}(k) = z_0 f + 0.4\,H f$
- **Bukti aljabar** (dengan $f = 1 + k \ge 1$ karena $Z_{\text{EXAG}} = 2$ dan $k \ge 0$; $\text{elevation}(L+1) = z_0 + H$ karena `elevation` adalah jumlah `floorH` di bawahnya; $\text{base}_{\text{slab}}(L+1, k) = (z_0 + H) f$ karena `off = 0` untuk pelat, `storeys3d.ts:96`):
  1. **Dinding berbentuk nyata:** kondisi `fh > SLAB_H` berarti $0.4H > 0.3$. Maka $0.4 H f \ge 0.4 H > 0.3$, sehingga $\text{top}_{\text{wall}} - \text{base}_{\text{wall}} = 0.4Hf - 0.3 > 0$.
  2. **Tidak menembus pelat atas:** $\text{base}_{\text{slab}}(L+1) - \text{top}_{\text{wall}} = (z_0 + H) f - z_0 f - 0.4 H f = 0.6\,H f > 0$.
  3. **Kasus tanpa dinding:** jika $0.4H \le 0.3$ (yaitu $H \le 0.75\text{ m}$), dinding tidak dibuat, sehingga invarian berlaku vakuum.
  
  Maka $\text{base}_{\text{wall}}(k) < \text{top}_{\text{wall}}(k) < \text{base}_{\text{slab}}(L+1, k)$ untuk semua $H > 0$ dan $k \in [0, \text{EXPLODE\_MAX}]$. $\blacksquare$
- **Catatan:** Alas dinding ($\text{base}_{\text{wall}}$) tepat di muka atas pelat lantai $L$. Ini kontak, bukan tembus.
- **Uji:** `tests/properties/storeys3d.prop.test.ts:84` (lantai wajar, `floorH >= 2.43 m`) dan `:115` (`REGRESI: dinding tidak menembus pelat lantai atas meski floorH < 2.43 m`).
- **Contoh balasan lama (kini tidak berlaku):** `floorH = 1.0 m` dengan $k = 1$ dulu menghasilkan `top_wall = 2.5 m > 2.0 m`. Dengan rumus baru dinding setinggi $0.4 \cdot 1.0 \cdot 2 = 0.8$ m di atas alas $0.3$ m dan tetap di bawah $2.0$ m.

### 7. Simetri, dinding bersama, dan refleksivitas `polysOverlap`
- **Pernyataan formal:** $\forall A, B$ poligon sederhana tak-kosong: (a) $\text{polysOverlap}(A, B) = \text{polysOverlap}(B, A)$; (b) $\text{area}(A \cap B) = 0 \implies \neg\text{polysOverlap}(A, B)$; (c) $\text{area}(A) > 0 \implies \text{polysOverlap}(A, A)$ (dengan batas toleransi tepi disengaja: lihat rincian di bawah).
- **Status:** (a) **DIBUKTIKAN** (tepat, termasuk di floating-point). (b) **DIUJI properti**. (c) **DIBUKTIKAN bersyarat** untuk batas toleransi tepi `2e-7°` yang disengaja (kasus U konkaf tetap **DIPERBAIKI** `8153748`).
- **Bukti (a)** (`src/geo.ts:121-130`): `polysOverlap(a, b)` adalah disjungsi empat klausa tanpa efek samping. Masing-masing invarian terhadap pertukaran $a \leftrightarrow b$:
  1. `a.some(strictIn(·, b)) || b.some(strictIn(·, a))`: pertukaran hanya menukar dua operand `||`.
  2. Klausa sisi: himpunan pasangan $(i, j)$ yang diperiksa sama. `cross(p, q, r, s)` (`:118`) $= o(p,q,r)\,o(p,q,s) < 0 \land o(r,s,p)\,o(r,s,q) < 0$, dan `cross(r, s, p, q)` adalah dua konjung yang sama dengan urutan tertukar. Setiap `orient` dihitung dari argumen yang sama, dan perkalian IEEE-754 komutatif, jadi nilainya identik bit demi bit.
  3. `(pointInRing(c, a) && strictIn(c, b)) || (pointInRing(cb, b) && strictIn(cb, a))` dengan `c = center(a)`, `cb = center(b)`: pertukaran menukar dua operand `||`.
  4. `inwardPts(a).some(strictIn(·, b)) || inwardPts(b).some(strictIn(·, a))`: idem.
  
  Disjungsi komutatif, jadi $\text{polysOverlap}(A, B) = \text{polysOverlap}(B, A)$ untuk semua input, tanpa asumsi toleransi. $\blacksquare$
- **Penghalang (b):** implikasi "uji titik/sisi positif ⇒ irisan berluas positif" benar dalam aritmetika real untuk poligon sederhana, tetapi `strictIn` memakai ambang 2e-7° (dalam derajat, anisotropik terhadap meter) dan `orient` floating-point, jadi tidak bisa dibuktikan tanpa aritmetika eksak.
- **Bukti dan batas tepat (c) — toleransi disengaja:**
  - Untuk poligon sederhana $A$, semua sudut ber-`distToRing === 0` dan `cross` antarsisi $A$ selalu `false`, sehingga (`src/geo.ts:121-130`) `polysOverlap(A, A) === true` **iff** `(pointInRing(c, A) && distToRing(c, A) > 2e-7°)` untuk `c = center(A)` **atau** terdapat `p ∈ inwardPts(A)` (`d = 5e-7°`, `:176-184`) dengan `distToRing(p, A) > 2e-7°`.
  - Khususnya untuk setiap persegi panjang sejajar sumbu `rectRing([x0, y0], [x0 + w, y0 + h])` ($w, h > 0$): `c` berada di dalam dengan `distToRing(c, A) = min(w, h) / 2`, sedangkan `inwardPts` butuh satu sisi $> 7\text{e-}7^\circ$ dan sisi lainnya $> 4\text{e-}7^\circ$. Jadi dalam aritmetika real `polysOverlap(A, A) === true` **iff** $\min(w, h) > 4\text{e-}7^\circ$ ($\approx 4{,}42\text{ cm}$ lintang; $\approx 4{,}42\text{ cm}$ bujur di $-7{,}05^\circ$; $\approx 4{,}45\text{ cm}$ bujur di khatulistiwa; ambang `4e-7°` mendominasi pembulatan IEEE-754 ~1e-13° sebesar $\sim 10^6\times$). Untuk 10 m × 2 cm ($h \approx 1{,}81\text{e-}7^\circ$) hingga 10 m × 4,4 cm ($3{,}98\text{e-}7^\circ$), `polysOverlap(A, A) === false` adalah konsekuensi disengaja dari toleransi dinding bersama `2e-7°` (`strictIn` `:122`, sejalan dengan `inRing` `:91`). $\blacksquare$
  - **Mengapa tidak berbahaya di praktik:** (i) tidak ada pemanggil yang menguji `polysOverlap(A, A)` terhadap dirinya sendiri — semua pemanggil membandingkan gedung berbeda (`src/dataStore.ts:241,274,469`), lubang vs lubang/ruangan (`:300-301`, `src/geo.ts:393`), atau pasangan ruangan di lantai sama (`src/checks.ts:45`), dan `findIssues` (`:49`) juga mensyaratkan luas irisan `ov >= 0.5` m² (strip 10 m × 2 cm hanya 0,2 m²); (ii) alat gambar kotak (`rect`, `brect`, `stair`, `void`, serta ketik ukuran `commitTyped` lewat `mapClick`, `src/editorStore.ts:118,417-436,496`) memaksa `MIN_GAP = 1e-6°` (≈ 11,1 cm) di kedua sumbu, jauh di atas `4e-7°` (jalur sekunder: `SelectionInspector.tsx:269-270` memasang `min="0.5"` pada input angka namun `onCommit` mengecek `v > 0`, `EditorLayer.tsx:9` memakai `MIN_SCALE = 0.02`, `poly`/`bpoly` mengecek jarak klik berturutan `1e-6°`, dan `splitPolygon` memakai `MIN_AREA = 0.25` m²).
- **Uji:** `tests/properties/counterexamples.prop.test.ts` (`inv 7c: polysOverlap(A, A) menghormati batas toleransi tepi 2e-7°`, bukan lagi `it.fails`); `tests/properties/geo.prop.test.ts` (`numRuns: 150`), termasuk `polysOverlap(U, U) harus true untuk poligon huruf-U konkaf identik`.

### 8. Konservasi luas `splitPolygon` dan keunikan nama batch `splitRooms`
- **Pernyataan formal:** Jika $\text{pieces} = \text{splitPolygon}(P, a, b) \ne \text{null}$: $|\text{pieces}| \ge 2$, $\forall q \in \text{pieces}: |q| \ge 3 \land \text{areaM2}(q) \ge 0.25$, $\forall i < j: \neg\text{polysOverlap}(q_i, q_j)$, dan $\sum_i \text{areaM2}(q_i) \le \text{areaM2}(P)$. Pada `splitRooms`, setiap bagian baru memiliki nama berbeda satu sama lain dan dari semua nama ruangan yang sudah ada.
- **Status:** Nama **DIBUKTIKAN**. Geometri **DIPERBAIKI + DIUJI properti** (`8153748`, `9456ee0`).
- **Bukti (nama):** `names` diinisialisasi dengan nama **semua** ruangan di data (`src/dataSplit.ts:33`, lebih kuat dari "per lantai"). Invarian loop: setiap nama yang sudah dipakai ada di `names`. Bagian ke-$i \ge 1$ memilih $n$ terkecil $\ge i+1$ dengan `` `${name} (${n})` `` $\notin$ `names` (`:42`; loop berhenti karena `names` hingga), lalu menambahkannya (`:44`). Maka nama baru tidak sama dengan nama lama mana pun maupun nama baru sebelumnya. Bagian ke-0 mempertahankan nama asli (bukan nama baru). $\blacksquare$
- **Penghalang (geometri):** `splitPolygon` memakai irisan garis–sisi dan pembuangan duri berbasis ambang floating-point (`src/split.ts`), sehingga konservasi luas dan non-overlap hanya bisa dinyatakan hingga toleransi dan belum dibuktikan.
- **Pengamatan (di luar invarian, belum diuji):** dua potongan untuk `id` ruangan yang sama dalam satu batch: `done.set` menimpa yang pertama, tetapi `out` tetap melaporkan `ok` dengan id bagian pertama yang tidak pernah dibuat.
- **Uji:** `tests/properties/split.prop.test.ts` (`REGRESI: memotong dua ruangan bernama sama dalam satu batch harus menghasilkan nama unik`, `numRuns: 100`).

### 9. Coverage WiFi, lubang gedung, `Floor.outline`, dan `buildCoverage3d`
- **Pernyataan formal:**
  1. Setiap **pusat** sel grid $c$ memenuhi $\text{inBuilding}(c, \text{floorShape}(b, L))$ (sel persegi utuh bisa menjorok ke luar tepi).
  2. `buildCoverage3d(cov, z0)` menghasilkan poligon tak tumpang-tindih dengan jumlah luas sama dengan jumlah luas sel grid (total maupun per `rssiBand`).
  3. `planAps` menurunkan `deadPct` secara monoton ketat per langkah dan menempatkan kandidat di dalam `floorShape(b, L)` serta di luar `stair`/`void`.
  4. `rssiBand` adalah fungsi ambang monoton: pita 0 ⇔ $r \ge -60$, 1 ⇔ $-70 \le r < -60$, 2 ⇔ $-75 \le r < -70$, 3 ⇔ $r < -75$.
- **Status:** **DIBUKTIKAN** (asumsi: koordinat dan `txPower` berhingga). Redaman tembok dan lubang tetap **DIUJI properti** (`tests/properties/coverage.prop.test.ts`).
- **Bukti (1):** `buildCoverageGrid` (`src/coverage.ts:57-61`) mendorong sel hanya setelah `if (!inBuilding(c, shape)) continue`, dengan `shape = floorShape(b, level)` dan `c` objek yang sama yang disimpan. `inBuilding` memperhitungkan `holes`. $\blacksquare$
- **Bukti (2), dikoreksi:** teks lama menulis sel $[\text{minX} + c\,s_x, \dots]$, padahal kode mengakumulasi `x += sx` (`:58`). Bukti yang benar: dalam satu baris, $x_0 = \text{minX}$ dan $x_{k+1} = \mathrm{fl}(x_k + s_x)$. Tepi kanan sel $k$ yang ditulis (`x + grid.sx`, `:95`; `end.x + sx` di `buildCoverage3d`) adalah ekspresi floating-point yang sama, jadi tepat sama dengan $x_{k+1}$. Sel-sel sebaris karena itu bersebelahan tepat tanpa celah atau tumpang tindih; baris berbeda memiliki interval $y$ yang juga berbagi tepi tepat (akumulasi `y += sy` yang sama). `buildCoverage3d` (`:101-121`) memindai `grid` (urutan baris lalu kolom) dan menggabung run berurutan dengan `row` sama, `col = end.col + 1`, dan pita sama. Setiap sel masuk tepat satu run, dan run adalah blok sel sebaris tanpa celah. Jadi persegi panjang hasil saling lepas interior dan luasnya = jumlah luas selnya, total maupun per pita. $\blacksquare$
- **Bukti (3), penempatan:** setiap titik di `candidatePoints` (`src/apPlanner.ts:56-101`) lolos `allowed(p)` = `inBuilding(p, floorShape)` ∧ tidak di dalam cincin `stair`/`void` mana pun (`:66-68`); cabang grid memeriksanya di `:79`, cabang pusat ruangan di `:97`. `planAps` hanya mengembalikan titik dari `rasters[i].pt` = kandidat. $\blacksquare$
- **Bukti (3), monoton ketat:** misal $D$ = himpunan sel mati ($\text{best}[c] < -75$) sebelum langkah. Kandidat dipilih hanya bila `gain` $= |\{c \in D : r[c] \ge -75\}| \ge 1$ (`:168-179`; `bestGain` mulai 0 dan syarat `gain > bestGain`). Pembaruan `best[c] = max(best[c], r[c])` (`:184`): sel di $D$ dengan $r[c] \ge -75$ menjadi hidup; sel di $D$ dengan $r[c] < -75$ tetap mati; sel hidup tetap hidup karena `best` tidak turun. Maka `deadNow` $= |D| - \text{gain} < |D|$. Dengan `total` tetap, `deadPct = deadNow / total · 100` turun ketat (dua bilangan bulat berbeda ≤ ~3000 dibagi bilangan yang sama tidak membulat ke float yang sama). $\blacksquare$
- **Bukti (4):** langsung dari `rssiBand` (`src/coverage.ts:18`), sebuah rantai `?:` dengan ambang menurun; berlaku untuk semua bilangan real, bukan hanya 81 bilangan bulat yang diuji exhaustif.

### 10. Ortogonalitas dan keabsahan rute kabel otomatis (`routeOnGrid`)
- **Pernyataan formal:** Untuk $g = \text{cableGrid}(\text{floor})$ dan titik terhubung $(a, b)$: setiap segmen lintasan $[a, \dots \text{via}, b]$ sejajar sumbu $X$ atau $Y$, tanpa simpul kolinear berurutan.
- **Status:** **DIPERBAIKI + DIUJI** juga bila perangkat berada di sel yang tidak bisa dilewati (mis. di dalam void): `simplifyPath` mengganti ujung sel yang di-snap dengan siku ortogonal dari titik perangkat (`REGRESI: inv 10` di `counterexamples.prop.test.ts`). Ruas di dalam void dari perangkat itu ke sel terdekat tidak terhindarkan. Untuk perangkat di sel yang bisa dilewati: **DIPERBAIKI + DIUJI properti** (`8153748`; kasus titik bebas di baris sel sama kini tes biasa).
- **Contoh balasan (baru):** lantai 10 × 10 m (koridor penuh), void `[4,6] × [4,6]`, sel 0,5 m; $a = P(4.3, 5.7)$ (di dalam void), $b = P(8.25, 1.25)$. `snapPassable` memindah awal ke sel terdekat di luar void, `aInCell = false` (`src/cableRoute.ts:358`), jadi `simplifyPath` tidak meluruskan ujung awal dan segmen $a \to \text{via}[0]$ miring (selisih terkecil 0,55 m di kedua sumbu) serta memotong void. Keadaan ini bisa dicapai: `addDevices` hanya memeriksa `floorShape`, dan void bukan lubang gedung. `autoRouteLinks` (`src/dataStore.ts:618-630`) meneruskan koordinat perangkat apa adanya. Uji: `inv 10: rute kabel dari perangkat di dalam void tetap ortogonal` (`it.fails`).
- **Penghalang (perangkat di sel yang bisa dilewati):** jalur mentah dari pusat sel ortogonal tepat (koordinat pusat dihitung dengan ekspresi yang sama per baris/kolom), tetapi bukti harus membawa invarian loop melalui pembuangan zig-zag `simplifyPath` (`:121-150`) yang memakai uji `horiz` ber-`EPS`; bukti itu belum ditulis.
- **Contoh balasan yang dulu gagal (kini diperbaiki):** lantai $10 \times 10\text{ m}$, $a = (2.25, 2.30)$, $b = (6.25, 2.20)$ dulu menghasilkan jalur `[a, b]` dengan $\Delta y = 0.10\text{ m}$.

### 11. Idempotensi dan determinisme `migrateStairs`
- **Pernyataan formal:** $\forall \text{rooms}, \text{buildings}$: $\text{needsStairMigration}(\text{migrateStairs}(R, B)) = \text{false}$, $\text{migrateStairs}(\text{migrateStairs}(R, B), B) = \text{migrateStairs}(R, B)$, dan permutasi urutan $R$ menghasilkan himpunan entitas identik.
- **Status:** **DIBUKTIKAN aljabar** + **DIUJI properti** (`tests/properties/stairs.prop.test.ts`, `numRuns: 120`).
- **Bukti aljabar:** `migrateStairs` menjalankan `v1 = migrateLegacy` lalu `v2 = migrateV2`. `migrateLegacy` memastikan semua tangga memiliki `stair` dan menghapus `links`/`toLevel`, sehingga `needsLegacy(v1) === false`. `migrateV2` menghapus `seq`/`flat`, sehingga `needsV2(v2) === false`. Karena kedua predikat `false`, panggilan kedua mengembalikan `v2` tanpa perubahan. Iterasi diurutkan deterministik dengan tie-breaker `id.localeCompare`. $\blacksquare$

### 12. Arah `rev` pada tangga (`stairRun`, `stairParts`, `stairSteps`)
- **Pernyataan formal (dipertajam):** tulis rel `stairRails(ring, axis, false) = [[l_0, l_1], [r_0, r_1]]` dan $P(t, w) = \text{lerp}(\text{lerp}(l_0, l_1, t), \text{lerp}(r_0, r_1, t), w)$. Untuk setiap ring, `shape`, dan `axis`:
  1. `stairRun(ring, axis, true)` memiliki `bottom`/`top` = `top`/`bottom` dari `stairRun(ring, axis, false)`, **tepat bit demi bit**.
  2. `stairParts(·, rev = true)` = `stairParts(·, rev = false)` dengan setiap titik $P(t, w)$ diganti $P(1-t, w)$. Ini membalik arah naik setiap bagian (sisi pertama berbalik arah), **bukan** membalik urutan daftar titik seperti tertulis sebelumnya.
  3. Panah `stairSteps` berbalik arah, dan himpunan garis anak tangga sama.
- **Status:** **DIBUKTIKAN bersyarat**: (1) tepat; (2) dan (3) dalam aritmetika real (di floating-point sama hingga pembulatan). Uji exhaustif 12 kombinasi diskret (`3 shape × 2 axis × 2 rev`) tetap ada, tetapi ring adalah domain kontinu, jadi uji itu sendiri bukan bukti.
- **Bukti:** `rev` hanya dipakai di satu baris, `src/geo.ts:228`: `return rev ? [[L[1], L[0]], [R[1], R[0]]] : [L, R]`, dengan `L`, `R` tidak bergantung pada `rev`. Jadi `rev` menukar $l_0 \leftrightarrow l_1$ dan $r_0 \leftrightarrow r_1$.
  1. `stairRun` (`:231-235`): `bottom = lerp(l0, r0, 0.5)`, `top = lerp(l1, r1, 0.5)`. Setelah pertukaran, `bottom` dihitung dengan argumen yang persis sama dengan `top` lama, jadi bit-identik. `lenM` **tidak** invarian: `m = mPerDeg(l0[1])` diambil dari lintang ujung yang lain.
  2. `stairParts` (`src/stairs.ts`): $P'(t, w) = \text{lerp}(\text{lerp}(l_1, l_0, t), \text{lerp}(r_1, r_0, t), w)$. Dalam aritmetika real $\text{lerp}(x, y, t) = \text{lerp}(y, x, 1-t)$, jadi $P'(t, w) = P(1-t, w)$. Panjang sisi tiap bagian sama (pencerminan $t \mapsto 1-t$), jadi bendera `axis` bagian sama kecuali di seri tepat.
  3. `stairSteps` (`src/geo.ts:247-262`): `bottom`/`top` tertukar (butir 1), jadi `from`/`to` dan panah berbalik. Garis anak tangga ke-$i$ $= [\text{lerp}(l_0', l_1', \tfrac{i+1}{n}), \dots]$ = garis ke-$(n-2-i)$ semula dalam aritmetika real, jadi himpunannya sama asalkan $n$ sama.
  
  $\blacksquare$
- **Syarat tambahan:** $n$ dihitung dari `lenM` (atau `stairSpec`, yang juga memakai `stairRun(...).lenM`). Karena `lenM` bergantung pada lintang ujung bawah, $n$ bisa berbeda 1 bila `lenM / 0.3` tepat di batas pembulatan.

### 13. Keunikan ID, `freeIp`, dan penomoran otomatis
- **Pernyataan formal:**
  - `freeIp(used, level)` menghasilkan IPv4 valid yang belum ada di `used` selama **kurang dari 245** host di `10.0.(level+1).10..254` dipakai (teks lama menulis 244), dan menambahkannya ke `used`.
  - `readingOrder` selalu permutasi ID input dan deterministik.
- **Status:** `freeIp` **DIBUKTIKAN bersyarat**; `readingOrder` **DIBUKTIKAN**; ID entitas **DIBUKTIKAN** dalam satu sesi, antar-klien probabilistik; `formatPattern`/`planNumbering` **DIUJI properti** (`tests/properties/autoNumber.prop.test.ts`, `numRuns: 150`).
- **Bukti `freeIp`** (`src/dataUtil.ts:14-20`): misal $H = \{10..254\}$ dan $U = \{h \in H : \text{10.0.(level+1).}h \in \text{used}\}$. Loop berhenti pada $h^* = \min(\{h \in [10, 253] : h \notin U\} \cup \{254\})$. Jika $|U| < 245 = |H|$ ada $h \in H \setminus U$. Bila ada yang $\le 253$, $h^*$ adalah yang terkecil dan $\notin U$. Bila tidak, $\{10..253\} \subseteq U$, dan karena $|U| < 245$ maka $254 \notin U$. Keabsahan IPv4: oktet ketiga `level + 1`. Invarian 1 memberi `level ≥ 0`, dan server membatasi `floors.length ≤ 200` (`server/validate.ts:50`), jadi `level + 1` ∈ [1, 200]; oktet keempat ∈ [10, 254]. Pada $|U| = 245$ hasilnya `.254` yang sudah dipakai (batas tercapai). $\blacksquare$ Uji: `freeIp: IPv4 sah & belum dipakai ⇔ host 10..254 belum penuh` (semua level 0..199).
- **Bukti `readingOrder`** (`src/autoNumber.ts:5-13`): salinan terurut dipartisi ke `rows` (setiap item didorong ke tepat satu baris), lalu `flatMap` atas baris yang masing-masing diurutkan. Pengurutan adalah permutasi, jadi hasilnya permutasi ID input. Fungsi murni, jadi deterministik. Catatan: hasil **tidak** invarian terhadap urutan input bila dua item berpusat identik (sort stabil mempertahankan urutan input untuk seri).
- **ID entitas (`src/uid.ts`):** semua pembuat ID (`newId`, `newStairId`, `deviceId`, ID kabel `l-`, perangkat `d-`, bookmark) memakai `uid(prefix) = prefix-T·S·R`, dengan T = `Date.now()` base36, S = penghitung sesi mod 46656 (3 digit base36, lebar tetap), R = 8 karakter dari `crypto.getRandomValues`.
  - *Bukti (satu klien, selama T 8 karakter, yaitu `Date.now()` < 36⁸ ms ≈ tahun 2059):* bagian `T·S·R` berpanjang tetap 19 karakter, jadi $(T, S)$ terbaca kembali dari posisi tetap setelah prefiks. Ini juga berlaku untuk bentuk `newId() + i` (`addRooms`, `splitRooms`, `setStairRange`): sufiks desimal `i` terbaca kembali sebagai sisa setelah 19 karakter itu, jadi ID yang berbeda $(T, S)$ atau berbeda `i` berbeda. Dua panggilan $i < j$ menghasilkan $(T_i, S_i) = (T_j, S_j)$ hanya bila $T_i = T_j$ dan $j - i \equiv 0 \pmod{46656}$, yaitu ≥ 46656 ID dalam satu milidetik. Koreksi: teks lama menulis "panjang T tetap selama `Date.now()` < 36⁹ (tahun 5188)"; batas yang benar 36⁸. Setelah 2059, `newId() + i` dengan T 9 karakter bisa sama panjang dengan T 8 karakter + sufiks satu digit, jadi bukti ini tidak berlaku lagi. $\blacksquare$
  - *Antar-klien:* probabilistik, R ≈ 41 bit; peluang bentrok untuk dua klien di milidetik dan nilai S yang sama ≈ 2⁻⁴¹.
  - Uji regresi: 50.000 ID dengan `Date.now` dibekukan semuanya unik.
- **Nilai bentrok penomoran otomatis:** lihat invarian 27.

### 14. Undo / Redo CRDT satu klien
- **Pernyataan formal:** Pada satu klien tanpa konflik jarak jauh, dengan `undoManager.stopCapturing()` sebelum edit $E$: $\text{snap}(\text{undo}(E(S))) = \text{snap}(S)$ dan $\text{snap}(\text{redo}(\text{undo}(E(S)))) = \text{snap}(E(S))$.
- **Status:** **DIBUKTIKAN bersyarat** + **DIUJI properti** (`tests/properties/floorOps.prop.test.ts:282`, `numRuns: 40`).
- **Jaminan `Y.UndoManager` yang diandalkan** (dokumentasi resmi Yjs: `https://docs.yjs.dev/api/undo-manager`):
  1. *Penyaringan `scope` dan `trackedOrigins`:* `undoManager = new Y.UndoManager(Object.values(maps), { trackedOrigins: new Set([LOCAL]), captureTimeout: 500, deleteFilter: canUndoDelete })` (`src/collab.ts:48-52`) hanya merekam mutasi terhadap peta di `maps` (`:12-20`; `logArr` di luar `scope`) dari transaksi ber-origin `LOCAL`. Pada satu klien tanpa sisipan bersamaan, `canUndoDelete` (`:36-46`) selalu mengembalikan `true` (edit/update sudah memulihkan nilai lama ke kanan item sebelum `deleteFilter` dipanggil; tambah baru tidak memiliki sisipan bersamaan di riwayat kirinya; `redo` tidak disaring).
  2. *Isolasi oleh `stopCapturing()` dan `captureTimeout`:* `undoManager.stopCapturing()` sebelum $E$ menutup `StackItem` sebelumnya agar $E$ tidak bergabung dengan edit sebelumnya. Jika $E$ mengubah minimal satu kunci di `maps` dalam satu transaksi `LOCAL` (atau beberapa panggilan `edit` sinkron dalam jendela `< 500 ms` tanpa `stopCapturing()` di antara), $E$ tercatat sebagai tepat satu `StackItem` baru di puncak `undoStack` (dibatasi `MAX_UNDO = 200` langkah, `:30,56-58`).
  3. *Inversi pada satu klien tanpa transaksi menyela:* `undo()` mengambil `StackItem` teratas `undoStack`, menerapkan operasi inversinya terhadap `maps` dalam transaksi sinkron (memulihkan nilai serta urutan posisi kunci `Y.Map` ke keadaan sebelum $E$; diverifikasi pada `yjs@13.6.33`), dan memindah `StackItem` baliknya ke `redoStack`; `redo()` membalik langkah itu lagi sehingga isi dan urutan kunci `maps` kembali ke keadaan setelah $E$.
- **Bukti sisi `campus-netmap`:**
  - Sebelum $E$, menurut invarian 23 `maps` tepat sama dengan `S`. `edit(fn)` (`src/dataStore.ts:170-184`) menjalankan `pushDiff` atas lima `maps` dalam satu `ydoc.transact(..., LOCAL)` untuk menulis tepat selisih $S \to E(S)$ (sesudah `syncStairs`).
  - Pengamat `ydoc.on('afterTransaction', ...)` (`src/dataStore.ts:219-232`) berjalan sinkron di dalam `edit`, `undo()`, maupun `redo()`: `build(tr.changed)` (`:90-100`) membentuk ulang `built` dari `[...maps.K.values()]` dan `set({ data })` memperbarui state store sebelum pemanggil melanjutkan. Karena data v2 memenuhi `!needsStairMigration` (atau sudah dimigrasi saat `load()`/`importAll`), `migrateDoc` (`:159-165`, mikrotugas `:221`) langsung kembali tanpa menulis transaksi tambahan.
  - Oleh karena itu setelah `undo()`, `D()` dan urutan entrinya tepat sama dengan $S$ (`snap(undo(E(S))) = snap(S)`), dan setelah `redo()`, tepat sama dengan $E(S)$ (`snap(redo(undo(E(S)))) = snap(E(S))`). $\blacksquare$
- **Syarat eksplisit:** (i) satu klien tanpa mutasi jarak jauh atau `SEED` menyela di antara $E$, `undo()`, dan `redo()`; (ii) $E$ benar-benar mengubah minimal satu kunci di `maps` (bila $E$ no-op, mis. `addDevices` di luar gedung dengan `added = []` atau `setPts` ditolak `canPlace`, `tr.changed.size === 0` sehingga tak ada `StackItem` baru dan `undo()` akan mengurungkan edit sebelumnya bila ada); (iii) jika $E$ memanggil `edit()` > 1 kali, semuanya selesai sinkron `< 500 ms` tanpa `stopCapturing()` di tengah; (iv) jumlah langkah tersimpan tidak melebihi batas `MAX_UNDO = 200` (`src/collab.ts:30`); (v) nilai di `maps` imutabel dan serializable-JSON.

### 15. Model status live tunggal, `floorTier`, dan topologi
- **Pernyataan formal:**
  - `effStatus(d, live) ∈ {'up', 'down', 'none'}`; `d.sim === true => effStatus === d.status`; `c = countStatus` memenuhi `c.up + c.down + c.none === c.total` dan `c.monitored === c.up + c.down`; `c.monitored === 0 => buildingHealth(c) === 'unknown'`.
  - `classifyTopology` invarian terhadap permutasi `nodes` dan `edges`.
  - Setiap bridge pada `findSpof(g).links` tidak punya sisi paralel dan penghapusannya menambah jumlah komponen terhubung tepat 1.
- **Status:** `effStatus`/`countStatus`/`buildingHealth` **DIBUKTIKAN aljabar** dari `src/live.ts:76-88`. `floorTier` **DIBUKTIKAN**. `classifyTopology` **DIBUKTIKAN bersyarat**. `findSpof`, `patternHealth`, `impactOf` **DIUJI properti** (`tests/properties/twin3d.prop.test.ts`, `numRuns: 120`).
- **Bukti `floorTier`** (`src/components/twin3d.ts:29-35`): hasil hanya bergantung pada `mode`, `activeBuilding`, dan tanda `level − curLevel` (cabang memakai `===` dan `>` saja). Domain hasil bagi itu berukuran $3 \times 2 \times 3 = 18$, dan uji exhaustif 216 kasus (`level`, `curLevel` ∈ 6 nilai) mencakup ketiga tanda untuk setiap `mode × active`. Jadi uji exhaustif itu menutup seluruh domain hasil bagi dan berlaku sebagai bukti. $\blacksquare$
- **Bukti `classifyTopology`** (`src/topology/classify.ts:19-…`), dengan **syarat** id simpul unik dan id kabel unik. Syarat ini dipenuhi data nyata karena kunci Y.Map unik dan server memaksa `idOf === key` (`server/validate.ts:123`). Fungsi membaca `nodes` hanya lewat `ids` (diurutkan, `:20`), `tier` (sebuah `Map`; dengan id unik tidak bergantung urutan), dan `findRings` atas `nodes` yang diurutkan `localeCompare` (`:29`). Fungsi membaca `edges` hanya lewat `valid` (difilter lalu diurutkan menurut id, `:22`). Dengan id unik, urutan-urutan ini total, jadi masukan turunan identik untuk setiap permutasi, dan sisa fungsi hanya bergantung pada masukan turunan itu. $\blacksquare$
- **Penghalang `findSpof`** (`src/analysis.ts:24-57`): ini Tarjan iteratif yang melompati kunci kabel induk (bukan simpul induk); bukti buku teks untuk Tarjan rekursif belum diturunkan untuk varian tumpukan eksplisit ini.

### 16. Perlindungan ruangan `locked`
- **Pernyataan formal:** Ruangan dengan `locked: true` tidak termutasi nama, geometri, atau terhapus oleh `updateRoom`, `renameMany`, `setPts`, `removeItems`, `mergeRooms`, `splitRooms`, dan `setStairRange`. Satu-satunya perubahan yang diizinkan adalah `updateRoom(id, {locked: false})` (buka kunci).
- **Status:** **DIBUKTIKAN bersyarat** + **DIUJI properti** (`tests/properties/floorOps.prop.test.ts`, `tests/properties/split.prop.test.ts`).
- **Contoh balasan (baru, DIPERBAIKI `44fa721`):** `setStairRange(sid, lo, hi)` tidak memeriksa `locked`. Mempersempit rentang tangga terkunci menghapus salinannya dan mengganti nama sisanya. Antarmuka menonaktifkan kontrolnya (`fieldset disabled`), tetapi aksi store tidak. Kini `setStairRange` keluar bila salinan mana pun terkunci (`src/dataStairs.ts:40`). Uji: `REGRESI: setStairRange tidak mengubah tangga terkunci (invarian 16)` di `tests/editor.test.ts`.
- **Bukti (analisis kasus per aksi):**
  - `updateRoom` (`src/dataStore.ts:470-480`): keluar bila ruangan terkunci dan `patch` memuat kunci selain `locked`.
  - `renameMany` (`:524-540`): ruangan dengan `locked` dilewati (`:532`).
  - `setPts` (`:482-497`): dijalankan hanya bila `canPlace(entries)`, yang `false` bila ada entri terkunci (`:240`).
  - `removeItems` (`:557-567`): `gone` hanya memuat id ruangan yang tidak terkunci.
  - `mergeRooms` (`:389-415`): `null` bila ada ruangan terpilih yang terkunci.
  - `splitRooms`: `plan` menolak ruangan terkunci (`src/dataSplit.ts:16`).
  - `setStairRange`: penjaga baru.
  - **Efek samping `edit`:** `syncStairs` (`src/stairs.ts:43-56`) menyalin `SHARED` + geometri dari salinan tangga yang berubah ke salinan lain dengan `sid` sama. Salinan sumber hanya berubah lewat aksi di atas. Dengan **syarat** invarian 4 (`locked` ∈ `SHARED` identik di semua salinan), jika salinan tujuan terkunci maka sumber juga terkunci. Sumber itu hanya bisa berubah lewat buka kunci, yang menyalin `locked: false` dan nilai lain yang sudah identik. $\blacksquare$
- **Syarat:** satu klien dengan store ini. `server/validate.ts` tidak memeriksa `locked`, jadi klien lain (versi lama atau rusak) tetap bisa mengubah ruangan terkunci.
- **Catatan (sengaja, bukan bug yang belum diperbaiki):** operasi tingkat gedung/lantai (`setOutline`, `swapFloors`, `mergeFloors`, `removeFloor`, `mergeBuildings`, `importAll`) tetap dapat memindah, mengubah level, atau menghapus ruangan terkunci.

### 17. Keamanan dan keselamatan tipe validator server
- **Pernyataan formal:** `makeWhoOf(conns)(origin)` bernilai `null` iff `origin ∈ {SERVER, RESTORE}`; selain itu selalu objek `Who`, dan origin tak dikenal selalu `UNKNOWN` (`role: 'viewer'`). Mutasi `KINDS` oleh `'viewer'`, mutasi log non-append, dan root tak dikenal dikembalikan.
- **Status:** **DIBUKTIKAN bersyarat** + **DIUJI properti** (`tests/properties/validate.prop.test.ts`, `numRuns: 50..100`).
- **Bukti `makeWhoOf`** (`server/validate.ts:136-137`): ekspresi tertutup; `SERVER`/`RESTORE` → `null`; objek → `conns.get(origin) ?? UNKNOWN`; selain itu `UNKNOWN`. $\blacksquare$
- **Bukti viewer:** untuk transaksi ber-`who.role === 'viewer'`, setiap kunci di `ev.changes.keys` masuk cabang `why = 'peran viewer'` (`:186`). Cabang hapus `:184` mensyaratkan peran bukan viewer, jadi hapus juga masuk ke sana. Setiap perubahan mendorong `{old: ch.oldValue}`. `flush` lalu menghapus kunci baru atau memasang nilai lama (`:168`), dengan origin `SERVER` yang tidak diperiksa ulang. Jadi setelah `flush`, setiap kunci yang disentuh viewer kembali ke nilai sebelum transaksinya. $\blacksquare$
- **Bukti log append-only:** sebuah transaksi klien lolos hanya bila delta-nya tanpa `delete`, paling banyak satu `insert`, dan sisipan berakhir di `logArr.length` (`:209`). Selain itu `logBad` diset, dan `flush` mengganti seluruh log dengan `shadow` = isi log setelah transaksi sah terakhir (`:159`, `:205-210`). Nama pengirim di entri disisipkan dipaksa ke `who.name` (`logFix`). $\blacksquare$
- **Bukti root liar:** setiap tipe root yang berubah di transaksi klien dan bukan `log`/`KINDS` dikosongkan (`:216-229`).
- **Asumsi:** (i) observer Yjs dipanggil sekali per transaksi per tipe dengan `changes.keys` lengkap dan `oldValue` = nilai sebelum transaksi; (ii) `flush` (`queueMicrotask`) berjalan sebelum transaksi lain menyentuh kunci yang sama. Bila tidak, revert bisa menimpa edit sah yang datang di antaranya.
- **Catatan:** validator **tidak** menolak penambahan log oleh viewer (observer log tidak memeriksa peran). Penulisan viewer dibuang lebih dulu di lapisan transport (`server/collab.ts:13,81`). Batasan revert per-entitas menghasilkan contoh balasan invarian 2.

### 18. Kapasitas port (`portUsage`, `portKey`, `portConflict`) & urutan `findIssues`
- **Pernyataan formal:**
  - `portKey(portKey(s)) === portKey(s)` (idempoten); `portConflict(xs)` `true` iff ada 2 elemen ber-`portKey` sama.
  - Link `kind: 'wireless'` tidak mengubah `portUsage`; `used >= loose >= 0`; bila `total !== null`, `free = max(0, total - used)` dan `over = (used > total)`.
  - `findIssues` menempatkan seluruh `'err'` sebelum `'warn'`.
- **Status:** **DIBUKTIKAN** + **DIUJI properti** (`tests/properties/checks.prop.test.ts`, `numRuns: 150`).
- **Bukti `portKey`/`portUsage`:** dari `src/links.ts:57-59` dan `src/ports.ts:9-20` (status lama). `portConflict`: `new Set(k).size < k.length` iff ada dua kunci sama (pigeonhole).
- **Bukti urutan `findIssues`** (`src/checks.ts`, baris terakhir): pembanding `(a, b) => a.sev === b.sev ? 0 : a.sev === 'err' ? -1 : 1` mendefinisikan pra-urutan total dengan dua kelas (`err` < `warn`). Pembanding ini konsisten (antisimetris, transitif, deterministik), jadi `Array.prototype.sort` (ES2019, stabil) mengembalikan permutasi terurut menurut pembanding itu. Akibatnya setiap `err` mendahului setiap `warn`, dan urutan di dalam tiap kelas dipertahankan. $\blacksquare$

### 19. Bentuk lantai sederhana dan di dalam denah gedung
- **Pernyataan formal:** Untuk setiap `Floor.outline` $P$ pada gedung $B$: (a) $P$ adalah poligon sederhana (tidak ada dua sisi non-bertetangga yang bersilang maupun bersentuhan, tanpa lipat balik 180° atau simpul berulang); (b) $\text{poly}(P) \subseteq \text{poly}(B.\text{outline})$, diperiksa `ringInRing(P, B.outline)`.
- **Status:** **DIBUKTIKAN bersyarat** (aritmetika real eksak untuk predikat yang diperbaiki + batas pembulatan vs toleransi `2e-7°`). Dua contoh balasan baru (sisi menyentuh sudut takik gedung cekung dan poligon terjepit/lipat balik) kini **DIPERBAIKI**.
- **Perbaikan yang dilakukan:**
  1. `ringInRing(inner, outer)` (`src/geo.ts:139-158`) dulu hanya mengecek titik tengah per sisi utuh dan `cross` ketat (`< 0`), sehingga sisi panjang yang menyentuh persis dua sudut takik `outer` cekung lolos keluar denah. Kini setiap sisi `[p, q]` dipecah di semua `t ∈ (0, 1)` tempat sudut `outer` berjarak `<= 2e-7°` dari `[p, q]` (`segProj`, `:132-136`), dan `inRing` dicek pada titik tengah tiap sub-ruas (`:151-155`).
  2. `simpleRing(r)` (`src/geo.ts:160-173`) dulu hanya mengecek `cross` ketat (`< 0`), sehingga poligon terjepit (sudut menyentuh sisi lain), simpul ganda (angka-8), dan lipat balik 180° lolos. Kini dicek `r.length >= 3`, tidak ada lipat balik / panjang nol bersebelahan (`:164-165`), dan tidak ada silang/sentuh pada sisi tak-bersebelahan (`:166-170`) memakai `segProj <= EPS_SEG` (`1e-12°`, tetap menerima titik tengah kolinear searah dari pegangan tengah `EditorLayer.tsx:189`).
- **Bukti (aritmetika real eksak, dengan `EPS_SEG = 0` dan `inRing` ber-toleransi $0$ terhadap $\overline{B}$):**
  - *(a) `simpleRing(P)`* (`src/geo.ts:160-173`, dipanggil `floorOutlineError` di `src/dataFloor.ts:34`): di $\mathbb{R}^2$, dua ruas tertutup $[a, b]$ dan $[u, v]$ berpotongan iff saling silang sejati (`cross`) atau salah satu ujung terletak di ruas lawannya (`segProj === 0`). Baris `:164-165` menolak tumpang-tindih dua sisi bersebelahan di luar titik sudut persekutuan $b$ (lipat balik 180° atau simpul kembar), dan `:166-170` menolak perpotongan maupun sentuhan dua sisi tak-bersebelahan. Dengan `n >= 3`, batas $P$ adalah kurva Jordan sederhana tertutup. $\blacksquare$
  - *(b) `ringInRing(P, B.outline)`* (`src/geo.ts:139-158`, dipanggil `shapeInsideBuilding` → `floorOutlineError`, `src/dataFloor.ts:17,35`): untuk tiap sisi $e = [p, q]$ dari $P$, `:142` memastikan $p, q \in \overline{B}$ dan `:146` menolak `!cross` dengan semua sisi $B$. Misal $T = \{0, 1\} \cup \{t \in (0, 1) \mid p + t(q-p) \in V(B)\}$ terurut $0 = t_0 < \dots < t_m = 1$. Pada tiap sub-ruas terbuka $J_k = \{p + t(q-p) \mid t \in (t_k, t_{k+1})\}$: tidak ada sudut $V(B)$ di $J_k$, tidak ada sisi tak-kolinear $B$ yang memotong $J_k$ (karena ujungnya $\notin J_k$ dan `!cross`), dan sisi kolinear $B$ mana pun yang menyentuh $J_k$ harus memuat seluruh $J_k \subseteq \partial B \subseteq \overline{B}$. Bila $J_k \not\subseteq \partial B$, maka $J_k \cap \partial B = \emptyset$, sehingga karena $J_k$ terhubung, $J_k$ seluruhnya di $\operatorname{int}(B)$ atau seluruhnya di $\mathbb{R}^2 \setminus \overline{B}$. Uji titik tengah `:151-154` memaksa $J_k \subseteq \overline{B}$, jadi $\partial P \subseteq \overline{B}$. Karena $P$ sederhana (`simpleRing`) dan $B.\text{outline}$ poligon sederhana ($\mathbb{R}^2 \setminus \overline{B}$ terhubung dan tak-terbatas), menurut Teorema Kurva Jordan $\operatorname{int}(P) \subseteq \overline{B}$ (jalur ke $\infty$ dari luar $\overline{B}$ wajib memotong $\partial P \subseteq \overline{B}$). Maka $\text{poly}(P) \subseteq \overline{B}$. $\blacksquare$
- **Celah toleransi & floating-point:**
  - `inRing` (`src/geo.ts:91`) memakai toleransi `2e-7°` ($\approx 2{,}2\text{ cm}$), sehingga `ringInRing` mengizinkan $P$ menjorok hingga `2e-7°` di luar $\partial B$ atau melintasi celah sempit $< 4\text{e-}7^\circ$ ($\approx 4{,}4\text{ cm}$) yang seluruhnya berjarak $\le 2\text{e-}7^\circ$ dari $\partial B$.
  - Pada koordinat kampus (`[110.43, -7.05]`), galat pembulatan IEEE-754 relatif ~1e-15 ($\sim 10^{-13\circ}$): `EPS_SEG = 1e-12°` ($\approx 0{,}1\,\mu\text{m}$) melampaui galat pembulatan koordinat $\sim 10\times$ dan $10^6\times$ di bawah `MIN_GAP = 1e-6°`, sedangkan `2e-7°` mendominasi galat pembulatan sebesar $\sim 10^6\times$.
  - **Asumsi:** `B.outline` poligon sederhana; `server/validate.ts` tidak memeriksa geometri `Floor.outline` (hanya panjang $\ge 3$ dan rentang koordinat); pembuatan bentuk lantai lewat `setFloorOutline` atau operasi yang dianalisis di invarian 3.
- **Uji:** `tests/properties/counterexamples.prop.test.ts` (dua `REGRESI: inv 19`), `tests/floorShape.test.ts`, `tests/floorEditor.test.ts`, `tests/properties/floorOps.prop.test.ts`.

### 20. Isi lantai di dalam `floorShape`; salin bentuk saat `addFloor(shapeFrom)`
- **Pernyataan formal:** Untuk setiap lantai $(b, L)$, setiap ruangan dan perangkat dengan `level = L` memenuhi `fitsBuilding`/`inBuilding` terhadap `floorShape(b, L)`. `addFloor(b, name, copyLevel, at, shapeFrom)` menyalin `Floor.outline` dari `shapeFrom` ke lantai baru; ruangan yang disalin tidak keluar dari bentuk itu.
- **Status:** **DIBUKTIKAN bersyarat** (analisis kasus semua aksi klien di bawah aritmetika real + celah toleransi `2e-7°` & asumsi impor/server). Dua contoh balasan baru (`setPts` salinan tangga dan `mergeRooms` di sekitar lubang) kini **DIPERBAIKI**.
- **Bukti (analisis kasus semua aksi mutasi di `src/dataStore.ts`, `src/dataStairs.ts`, `src/dataSplit.ts`, `src/dataFloor.ts`, atas aritmetika real):**
  1. *Penambahan & pemindahan entitas:* `addRooms` (`src/dataStore.ts:397`) memfilter `fitsBuilding(it.pts, floorShape(b0, level))`; `addDevices` (`:528`) memfilter `inBuilding(it.pt, floorShape(b0, level))`; `moveDevices` (`:569`) menolak seluruh batch bila ada perangkat gagal `inBuilding(p, floorShape(bdg, level))`; `addStair` (`src/dataStairs.ts:24`) dan `setStairRange` (`:49`) mewajibkan `fitsBuilding` di setiap level rentangnya; `splitRooms` (`src/dataSplit.ts:21`) mewajibkan `fitsBuilding` pada setiap potongan. `setPts` (`src/dataStore.ts:507`) lewat `canPlace` (`:247-268`, diperbaiki) memeriksa `fitsBuilding(pts, floorShape(b, r.properties.level))`, dan bila `kind === 'stair'` memeriksa `fitsBuilding(pts, floorShape(sb, seg.properties.level))` untuk **semua** salinan tangga itu sebelum `syncStairs` (`src/stairs.ts:43-56`) menyebarkan jejaknya. `mergeRooms` (`src/dataStore.ts:415,420`, diperbaiki) menolak tangga dan mewajibkan `fitsBuilding(ring, floorShape(b, level))` atas hasil `unionPolys`. `updateRoom`, `renameMany`, `removeItems`, `updateDevice`, dan aksi kabel/pintu tidak mengubah geometri maupun level ruangan/perangkat.
  2. *Perubahan bentuk lantai & gedung:* `setFloorOutline` (`:665`) memanggil `floorOutlineError` (`src/dataFloor.ts:30-39`) yang menolak bila `outsideShape` (`:20-27`) mendapati satu pun ruangan (`!fitsBuilding`) atau perangkat (`!inBuilding`); bila `pts === null`, dalam aritmetika real `f.outline ⊆ b.outline` (invarian 19) memastikan isi tetap masuk `{ outline: b.outline, holes }`. `addHole` (`src/dataStore.ts:300-303`) menolak lubang baru yang `polysOverlap` dengan ruangan (menjaga `fitsBuilding`) atau `pointInRing` memuat perangkat (lebih kuat dari `inBuilding`). `removeHole` (`:308`) hanya memperlonggar. `setOutline` tanpa `carry` (`:276-283`) memeriksa setiap sudut ruangan (`inRing`), perangkat (`inRing`), dan `f.outline` (`ringInRing`), sehingga `fitsBuilding`/`inBuilding` tetap terpenuhi terhadap `floorShape`; dengan `carry` (`:284-291`), terjaga bila `carry` transformasi seragam yang cocok dengan `pts`.
  3. *Operasi lantai & penggabungan:*
     - `addFloor(bid, name, copyLevel, at, shapeFrom)` (`:323-354`): mengambil `shape` dari `shapeFrom` sebelum level bergeser (`:328`), memasangnya pada lantai baru `level` (`:347`), menyaring salinan ruangan dari `src` dengan `fitsBuilding(..., { outline: shape ?? b.outline, holes })` (`:333,336`), tidak menyalin perangkat, menggeser lantai lain bersama `outline` dan isinya (`up`), lalu `fixStairs` (`src/dataStairs.ts:83`) hanya menyisipkan salinan tangga bila `fitsBuilding(ring, floorShape(b, l))`.
     - `swapFloors` (`:356-368`) dan `removeFloor` (`:374-391`): memindah/menghapus `Floor.outline` bersama isi lantainya; `fixStairs` tetap menjaga `:83`.
     - `mergeFloors` (`:440-460`): bentuk target ialah `merged = unionPolys(shapes)` (memuat tiap `shape` asal dalam aritmetika real) atau `b0.outline` (memuat semua `shape` menurut invarian 19); `holes` tidak berubah.
     - `mergeBuildings` (`:462-491`): untuk tiap level `l`, `shape = unionPolys(have.map(b => floorShape(b, l).outline))` memuat `floorShape(b, l)` tiap gedung asal (atau `ring` bila tak bersambung); `fixStairs` menjaga `:83`.
  $\blacksquare$
- **Celah toleransi, floating-point, & asumsi:** sama dengan invarian 3 (`2e-7°` di `inRing`/`strictIn`, pembulatan IEEE-754 ~1e-13° di koordinat kampus, komposisi toleransi bila `Floor.outline` berjarak $\le 2\text{e-}7^\circ$ di luar `b.outline` dilepas ke `null`, kuantisasi `0,1 mm` di `unionPolys`, asumsi `carry` selaras dengan geometri ruangan/perangkat, asumsi data awal/impor/`server` valid, dan `updateBuilding`/`updateFloor` tidak dipakai langsung untuk mengubah `outline`/`floors`).
- **Uji:** `tests/properties/counterexamples.prop.test.ts` (dua `REGRESI: inv 3 & 20`), `tests/properties/floorOps.prop.test.ts` (`REGRESI: addFloor(copyLevel, shapeFrom) ...`), `tests/floorShape.test.ts`, `tests/floorEditor.test.ts`.

### 21. Void = lubang pelat tanpa dinding (`storeys3d`)
- **Pernyataan formal:** Untuk setiap `void` pada lantai $L \ge 0$ gedung $b$ dengan $L \in b.\text{floors}$: poligon `void` menjadi lubang pada pelat $(b, L)$ (`kind: 'slab'`), dan tidak ada dinding yang dibuat darinya.
- **Status:** **DIBUKTIKAN dari definisi kode** (baris diverifikasi ulang di `beta`). `wall(...)` hanya dipanggil di `src/components/storeys3d.ts:97`, dan hanya untuk anggota `bRooms`, yang difilter `kind === 'room' || kind === 'corridor'` (`:79`). Void (`bVoids`, `:81`) hanya masuk ke `holes` pelat lantainya (`:95-96`). Lantai negatif dilewati (`:92`). $\blacksquare$ Tes unit di `tests/storeys3d.test.ts` (`01c00dc`).

### 22. Skala perangkat 3D dibatasi
- **Rumus** (`src/components/twin3dGeom.ts:89-92`): $\text{dim} = \max(w, d, h)$, $s = \min\left(\max\left(1, \frac{16}{\text{dim}\cdot\text{pxPerM}}\right), \max\left(1, \frac{2.4}{\text{dim}}\right)\right)$, dengan `DEV_MIN_PX = 16`, `DEV_MAX_M = 2.4`.
- **Status:** **DIBUKTIKAN aljabar** dari rumus tertutup:
  1. $s \ge 1$: perangkat tidak pernah diperkecil di bawah ukuran nyata.
  2. Jika $\text{dim} < 2.4\text{ m}$: $\text{dim} \cdot s \le 2.4\text{ m}$, jadi ukuran tampil dibatasi 2.4 m.
  3. Jika $\text{dim} \ge 2.4\text{ m}$: $s = 1$ (ukuran nyata).
  4. Ukuran tampil dalam piksel $\ge 16$ kecuali batas 2.4 m mengikat lebih dulu; itu terjadi hanya bila $\text{pxPerM} < 16 / 2.4 \approx 6.67$ (zoom sangat jauh).

---

## Invarian baru (23–28)

### 23. `edit(fn)` menulis ke dokumen bersama tepat `fn(d)`
- **Pernyataan formal:** misal $d$ = `get().data` saat `edit(fn)` dipanggil dan $n$ = `fn(d)` setelah `syncStairs`. Bila id unik per jenis di $n$, maka setelah transaksi `LOCAL`, untuk setiap jenis $K$: $\text{maps}.K = \{\text{key}(x) \mapsto x \mid x \in n.K\}$.
- **Status:** **DIBUKTIKAN bersyarat.**
- **Bukti** (`src/dataStore.ts:105-116`, `:160-175`): `pushDiff(m, prev, next)` melakukan `m.set(k, x)` untuk setiap `x ∈ next` yang berbeda referensi dari `before.get(k)`, lalu `m.delete(k)` untuk setiap kunci di `prev` yang tidak ada di `next`. Dengan **syarat** $\text{maps}.K = \{\text{key}(x) \mapsto x \mid x \in d.K\}$ sebelum transaksi: kunci di `next` yang tidak di-`set` sudah bernilai `x` (referensi sama); kunci yang di-`set` kini bernilai `x`; kunci di `prev` saja dihapus; kunci di luar `prev ∪ next` tidak ada. Jadi $\text{maps}.K$ tepat $n.K$. $\blacksquare$
- **Syarat:** (i) `d` cermin `maps`: `data` dibangun ulang secara sinkron di `afterTransaction` dari `maps` (`:209-217`), dan JavaScript berutas tunggal, jadi tidak ada transaksi lain di antara pembacaan `d` dan `ydoc.transact`. (ii) id unik di $n.K$. (iii) Semua penulisan klien lewat `edit`: tidak ada `maps.*.set/delete` atau `ydoc.transact` di `src` di luar `src/dataStore.ts` (diperiksa dengan grep), dan di dalamnya hanya `edit` (`LOCAL`), seed awal, dan `migrateDoc` (`SEED`). Syarat ini juga dipakai invarian 16, 24, dan 28. Bila ada dua entitas ber-id sama, yang terakhir menang dan yang lain hilang diam-diam (alasan `uid`, invarian 13).

### 24. Undo hanya mengurungkan edit lokal pengguna
- **Pernyataan formal:** `undo()`/`redo()` hanya membalik transaksi ber-origin `LOCAL` pada lima peta `KINDS`. Perubahan klien lain, migrasi `SEED` (`migrateDoc`), revert validator server, dan `log` tidak pernah diurungkan.
- **Status:** **DIBUKTIKAN bersyarat** (kontrak `Y.UndoManager`: hanya menangkap transaksi yang origin-nya ada di `trackedOrigins`, pada tipe di `scope`).
- **Bukti:** `undoManager = new Y.UndoManager(Object.values(maps), { trackedOrigins: new Set([LOCAL]), captureTimeout: 500, deleteFilter: canUndoDelete })` (`src/collab.ts:48-52`). Scope = tujuh peta (`logArr` tidak termasuk). Origin `LOCAL` hanya dipakai `edit` (`src/dataStore.ts:198`); seed awal dan `migrateDoc` memakai `SEED` (`:225`, `:176`). Transaksi dari server tiba ber-origin provider, bukan `LOCAL`. $\blacksquare$

### 25. Respons poll live yang lebih lama tidak menimpa yang lebih baru
- **Pernyataan formal:** misal poll ke-$i$ dan ke-$j$ dengan $i < j$ (nomor `mine`). Bila respons $j$ sudah diterapkan, respons $i$ yang tiba belakangan tidak mengubah `useLive`, dan galat poll $i$ tidak menyetel `ok: false`.
- **Status:** **DIBUKTIKAN.**
- **Bukti** (`src/live.ts:52-65`): `applied` hanya diberi nilai `mine` setelah `mine >= applied` (`:60-61`), jadi tidak turun. Pemeriksaan dan penugasan terjadi tanpa `await` di antaranya, jadi atomik di JavaScript berutas tunggal. Setelah $j$ diterapkan, `applied ≥ j > i`, sehingga respons $i$ keluar di `:60`, dan cabang galat mensyaratkan `mine > applied` (`:64`). $\blacksquare$

### 26. `addDevices` memberi IP otomatis yang belum dipakai
- **Pernyataan formal:** setiap perangkat baru tanpa `ip` eksplisit mendapat IP yang berbeda dari IP semua perangkat lama dan dari IP otomatis lain di batch yang sama, selama subnet lantainya memiliki < 245 host terpakai.
- **Status:** **DIBUKTIKAN bersyarat** + uji batas `freeIp` (level 0..199, himpunan terpakai berbentuk prefiks; bukti aljabar di invarian 13 yang membawa klaimnya).
- **Bukti** (`src/dataStore.ts:502`, `:513`): `ips` diinisialisasi dengan IP semua perangkat, dan setiap `freeIp(ips, level)` menambahkan hasilnya ke `ips`. Menurut invarian 13 (`freeIp`), hasilnya $\notin$ `ips` saat itu. $\blacksquare$
- **Syarat:** IP eksplisit (`it.ip`) **tidak** ditambahkan ke `ips`. Jadi batch yang mencampur IP eksplisit dan otomatis bisa memberi IP otomatis yang sama dengan IP eksplisit di batch itu. Tidak ada pemanggil yang mencampur: `ToolsTab` satu perangkat, tempel (`editorStore.ts:584`) memakai `ip: undefined`, `applyPlannedAps` tanpa `ip`, `SelectionInspector` satu perangkat tanpa `ip`.

### 27. `duplicates(plan, existing)` tepat himpunan nilai bentrok
- **Pernyataan formal:** $\text{duplicates}(p, E) = \{v \mid \exists i: p_i.\text{next} = v \land (v \in E \lor |\{j : p_j.\text{next} = v\}| \ge 2)\}$.
- **Status:** **DIBUKTIKAN** + **DIUJI exhaustif** (`duplicates(plan, existing) = …`, 3 nilai, panjang 0..4, 8 subset: 968 kasus).
- **Bukti** (`src/autoNumber.ts:38-47`), invarian loop: sebelum iterasi $k$, `seen` = $\{p_0..p_{k-1}\}$ dan `dup` = nilai di prefiks itu yang ada di $E$ atau muncul ≥ 2 kali di prefiks. Iterasi $k$ menambahkan $p_k$ ke `dup` tepat bila $p_k \in E$ atau $p_k \in$ `seen` (kemunculan ke-2 atau lebih). Di akhir loop prefiksnya seluruh rencana. $\blacksquare$

### 28. Aksi klien yang menghapus perangkat tidak meninggalkan kabel menggantung
- **Pernyataan formal:** setelah `edit` yang menghapus perangkat, setiap kabel di `data.links` memiliki kedua ujung di `data.devices`.
- **Status:** **DIBUKTIKAN** (analisis kasus atas `src/dataStore.ts`, `src/dataStairs.ts`, `src/dataSplit.ts`).
- **Bukti:** `prune` (`src/dataStore.ts:82-85`) menyisakan tepat kabel yang kedua ujungnya ada. Aksi yang memfilter `devices.features` dengan membuang elemen hanya `removeBuilding` (`:295`), `removeFloor` (`:365`), dan `removeItems` (`:564`), dan ketiganya membungkus hasilnya dengan `prune`. Semua aksi lain memetakan `devices` satu-satu (`map`), menambah (`addDevices`), atau tidak menyentuhnya (`dataStairs.ts`, `fixStairs`). Jadi tidak ada aksi lain yang mengurangi himpunan id perangkat. $\blacksquare$
- **Di luar cakupan:** `importAll` (`:681`) tidak memanggil `prune`; kabel yatim dari berkas impor ditolak server (`relation`, `server/validate.ts:76`). `addLink(a, b)` tidak memeriksa bahwa `a`/`b` ada; pemanggil hanya memberi id perangkat terpilih, dan server menolak ujung yang tidak ada.

### 29. Telemetri: rasio monoton & terbatas, nilai hilang netral, warna kompatibel mundur, dan `cableShapeKey` invarian
- **Pernyataan formal:**
  1. Untuk semua bilangan berhingga $a \le b$: `utilRatio(a) ∈ [0, 1]` dan `utilRatio(a) ≤ utilRatio(b)`; untuk $l_1 \le l_2$ dan $p_1 \le p_2$: `latencyLossRatio(l1, p1) ∈ [0, 1]` dan `latencyLossRatio(l1, p1) ≤ latencyLossRatio(l2, p2)`.
  2. Nilai hilang atau tak berhingga (`null`, `undefined`, `NaN`, `±Infinity`) menghasilkan netral: `utilRatio = null`, `latencyLossRatio(hilang, hilang) = null`, `utilWidthScale = CABLE_WIDTH_MIN (1.0)`, dan `gradientColor(hilang, pal) = pal.sig.unknown`.
  3. Dengan `telemetry = EMPTY_TELEMETRY` dan tanpa RTT live $\ge \text{WARN\_LATENCY\_MS}$, `deviceTelemetryStatus(d, live, EMPTY_TELEMETRY) === effStatus(d, live)`, warna `deviceColor('status', ...)` dan `linkTelemetry('status', ...)` identik dengan perilaku sebelum overlay telemetri, dan `widthScale === 1`.
  4. `cableShapeKey(cables)` tidak berubah saat hanya `color`, `widthScale`, `label`, `down`, atau `warn` yang berubah.
- **Status:** **DIBUKTIKAN** + **DIUJI properti**.
- **Bukti:**
  1. `clamp01(v)` (`src/telemetry.ts:58-61`) memetakan non-finite ke `0` dan bilangan berhingga ke $\min(1, \max(0, v)) \in [0, 1]$, monoton tak-turun. `utilRatio(u)` (`:64-67`) adalah `clamp01(u / 100)` (monoton karena $100 > 0$). `latencyLossRatio(lat, loss)` (`:70-80`) mengambil $\max(\text{rLat}, \text{rLoss})$ atas dua komposisi `clamp01` dengan penyebut positif (`LATENCY_MAX_MS = 50`, `LOSS_MAX_PCT = 5`); $\max$ dua fungsi monoton terbatas di $[0, 1]$ tetap monoton dan di $[0, 1]$.
  2. Cabang penjaga eksplisit di `utilRatio` (`:65`), `latencyLossRatio` (`:74-76`), `utilWidthScale` (`:85`), dan `gradientColor` (`:113`) mengembalikan nilai netral untuk `null`/`undefined`/non-finite.
  3. Dengan `EMPTY_TELEMETRY` (`devices`, `links`, `deviceUtil` kosong; `lnmsPorts`/`liveRtt` `undefined`) dan `live[id]?.rtt` kosong atau $< 10\text{ ms}$, seluruh cabang `warn` di `deviceTelemetryStatus` (`:176-185`) tidak terpenuhi sehingga mengembalikan `effStatus(d, live)`; akibatnya `deviceColor('status', ...)` (`:232-234`) dan `linkTelemetry('status', ...)` (`:287-288`, `widthScale = CABLE_WIDTH_MIN` di `:284`) hanya memakai status `down`/`none`/`up` dan warna jenis/backbone lama.
  4. `cableShapeKey` (`src/components/cables3d.ts:115-117`) hanya membaca `c.id`, `c.points[i][0]`, `c.points[i][1]`, `c.z0`, dan `c.off`; tidak membaca `color`, `widthScale`, `label`, `down`, atau `warn`. $\blacksquare$
- **Uji:** `tests/properties/telemetry.prop.test.ts` (`utilRatio`, `latencyLossRatio`, `utilWidthScale`, `gradientColor`, `clamp01`, kompatibilitas mundur `deviceTelemetryStatus`/`deviceColor`/`linkTelemetry`, dan `cableShapeKey`).

### 30. RF multi-band, material tembok, pelat antar lantai, & kompatibilitas mundur
- **Pernyataan formal:**
  1. Untuk geometri, daya pancar, tembok, dan pelat identik: $\text{RSSI}(6\text{ GHz}) \le \text{RSSI}(5\text{ GHz}) \le \text{RSSI}(2{,}4\text{ GHz})$ baik per AP (`rfRssiAt`) maupun gabungan sel (`computeCoverage`).
  2. Redaman material tembok monoton naik `glass (2) < drywall (3) < brick (6) < concrete (12)` dB sehingga RSSI monoton turun.
  3. Untuk $\text{slab}_2 \ge \text{slab}_1$, sinyal antar lantai memenuhi $\text{RSSI}(\text{slab}_2) \le \text{RSSI}(\text{slab}_1)$ pada tiap sel.
  4. Bila tidak ada field RF baru (`band`, `channel`, `wallMat`, `slabDb` semua `undefined`), `computeCoverage` menghasilkan `apCount`, `deadPct`, dan `rssi` tiap sel identik dengan rumus lama (`tx - 40 - 30·log10(d) - n·wallDb`), dan `planAps` identik/deterministik.
- **Status:** **DIBUKTIKAN** + **DIUJI properti**.
- **Bukti:**
  1. `BAND_FSPL_1M` (`src/rf.ts:12-16`) bernilai `40 < 46.4 < 48.0`. Pada `rfRssiAt` (`:90`) dan `rfSignalRaster` (`:103,115`), `fspl1m(band)` dikurangkan langsung dari `txPower`, sehingga $\text{RSSI}(6) < \text{RSSI}(5) < \text{RSSI}(2{,}4)$ di tiap sel; operasi $\max$ antar AP (`computeRfMetrics`, `:134-144`) dan pembulatan `Math.round` mempertahankan $\le$.
  2. `WALL_MAT_DB` (`src/rf.ts:18-23`) berurutan ketat $2 < 3 < 6 < 12$ dan dikurangkan pada `wallLoss`, sehingga RSSI monoton turun.
  3. `slabDb` dikurangkan langsung di `base = txPower - fspl1m(band) - (opts.slabDb ?? 0)` (`:103`) dan `rfRssiAt` (`:90`), sehingga monoton tak-naik terhadap `slabDb`.
  4. Bila tidak ada field RF baru pada lantai `level ± 1`, `hasRfOverrides` (`src/rf.ts:69-76`) mengembalikan `false`. Maka `computeCoverage` (`src/coverage.ts:106-120`) hanya memakai AP di lantai sama (`sameFloorAps`), `band = '2.4'` (`fspl1m = 40`), `slabDb = 0`, `dzM = 0`, dan `wallMats` semuanya `undefined` (`wallLossDb(undefined, wallDb) = wallDb`), dengan `Math.hypot(dx, dy, 0) === Math.hypot(dx, dy)`. `planAps` (`src/apPlanner.ts:112-135`) memanggil `apSignalRaster` tanpa `opts`, sehingga identik pula. $\blacksquare$
- **Uji:** `tests/properties/rf.prop.test.ts` (monoton jarak, material, band 6/5/2.4 GHz, `slabDb`, dan kesetaraan `computeCoverage`/`planAps` tanpa field RF baru), `tests/rf.test.ts` (regresi data seed `gedung-a`).

### 31. Anggaran daya PoE & panjang kabel UTP (`src/poe.ts`, `src/checks.ts`)
- **Pernyataan formal:**
  1. `poeUsage(swId, devices, links).used` sama dengan jumlah `devicePoeDrawW(p)` atas himpunan tetangga UTP unik `p ≠ swId` (kabel ganda tidak dihitung dua kali; `fiber`/`wireless` diabaikan) dan tidak bergantung urutan `links` atau `devices` (dengan id perangkat unik).
  2. Ambang PoE: `over ⟺ budget ≠ null ∧ used > budget` (> 100%); `warn ⟺ budget ≠ null ∧ ¬over ∧ budget > 0 ∧ 10·used ≥ 9·budget` (90%–100%). Ambang panjang kabel UTP di `findIssues`: `> 100 m` → `'err'`, `90 m < m ≤ 100 m` → `'warn'`, `≤ 90 m` atau bukan UTP → tidak ada isu.
  3. Semua isu `'err'` di `findIssues` selalu muncul sebelum `'warn'` (invarian 18).
- **Status:** **DIBUKTIKAN** + **DIUJI properti**.
- **Bukti:**
  1. `poeUsage` (`src/poe.ts:45-61`) menyaring `l.kind === 'utp'`, mengumpulkan id tetangga $\ne \text{switchId}$ ke `Set<string>`, lalu menjumlahkan `devicePoeDrawW` menurut `[...peerIds].sort()`. Karena himpunan dan urutan penjumlahannya kanonik, hasil tidak bergantung permutasi input (juga bebas perbedaan pembulatan floating-point) dan kebal terhadap tautan UTP ganda.
  2. Ambang PoE langsung dari definisi `over` (`:64`) dan `warn` (`:66`); ambang kabel UTP langsung dari `src/checks.ts:75-83` (`m > 100` → `'err'`, `else if m > 90` → `'warn'`).
  3. Baris terakhir `findIssues` (`src/checks.ts:86`) mengurutkan `sev === 'err'` sebelum `'warn'` (invarian 18). $\blacksquare$
- **Uji:** `tests/properties/poe.prop.test.ts` (`poeUsage`, batas 90%/100%, batas 90/100 m + urutan `err` sebelum `warn`, dan `cableBom`).

### 32. Validasi & keamanan pin isu spasial (`server/pins.ts`, `server/validate.ts`, `src/pins.ts`)
- **Pernyataan formal:**
  1. Setiap pin yang diterima validator server menunjuk `building` yang ada dan `level` yang terdaftar di `b.floors` (kecuali pembaruan pin lama berlevel yatim di `(building, level)` yang sama); penghapusan gedung/lantai yang masih dirujuk pin ditolak, dan gedung baru yang ditolak membuang pin perujuknya secara berantai.
  2. Nilai `author` pin dipaksa oleh server: `who.name` saat `add`, dan dipertahankan sama dengan `oldVal.author` saat `update`.
  3. Pengirim berperan `viewer` (atau origin tak dikenal via `makeWhoOf`) ditolak saat menambah, mengubah, maupun menghapus pin.
- **Status:** **DIBUKTIKAN bersyarat** (semantik observer Yjs & flush mikrotugas berjalan, seperti invarian 2 & 17) + **DIUJI properti**.
- **Bukti:**
  1. `checkEntity` memanggil `CHECKS.pins = checkPin` (`server/validate.ts:78`, `server/pins.ts:24-33`) lalu `relation` (`:104-109`) yang memeriksa `has('buildings', p.building)` dan `levelOk`. `stillReferenced` (`:117`) dan `removedFloorInUse` (`:129`) mengembalikan penghapusan gedung/lantai yang masih dirujuk `pins`. `flush` (`:211`) menyapu `pins` yang merujuk gedung baru yang ditolak.
  2. Pada observer `pins` (`:240-243`), setiap tulisan yang lolos `checkEntity` dihitung `author = expectedPinAuthor(ch.action, ch.oldValue, who.name)` (`server/pins.ts:36-39`); bila `cur.author !== author`, `pinFix` menimpanya di `flush` (`:189-193`) dengan origin `SERVER`.
  3. `'pins'` termasuk dalam `KINDS` (`server/kinds.ts`), sehingga cabang `who.role === 'viewer'` (`server/validate.ts:231-234`) menolak `add`, `update`, maupun `delete` dan mengembalikan nilai lama di `flush`. $\blacksquare$
- **Uji:** `tests/properties/pins.prop.test.ts` (`clampPinTitle`, `clampPinNote`, `sortPins`, `pinsToGeoJSON`, `checkPin`, `expectedPinAuthor`, dan validator server `pins`), `tests/pins.test.ts` (unit validator + `dataStore` undo/redo + `removeFloor`/`removeBuilding`).

### 33. Kodek & validasi tampilan tersimpan (`TwinView`) (`src/twinView.ts`, `server/validate.ts`)
- **Pernyataan formal:**
  1. Untuk setiap state ternormalisasi $v = \text{normalizeTwinView}(v_0)$, $\text{resolveTwinView}(\text{decodeTwinView}(\text{encodeTwinView}(v))) = v$ (dan $\text{decodeTwinView}(\text{encodeTwinView}(v)) = v$ bila `v.bid !== ''` dan `v.traceSel !== null`).
  2. Untuk setiap string sebarang $s$, `decodeTwinView(s)` tidak pernah melempar dan setiap field yang dikembalikan berada dalam batas skema (`bid` $\le 80$ tanpa karakter kontrol, `level` $\in [0, 200]$ bulat, `mode` $\in \{\text{terurai}, \text{tembus}, \text{potong}\}$, `explode` $\in [0, 3]$, `lat` $\in [-90, 90]$, `lng` $\in [-180, 180]$, `zoom` $\in [1, 22]$, `pitch` $\in [0, 85]$, `bearing` $\in [-180, 180]$, `colorMode` sah, `section` di $[0, 1]$ dengan `min ≤ max`).
  3. Di server (`Y.Map('views')`), jika `v.bid` tidak kosong maka `buildings` harus memuat `v.bid`; penghapusan gedung ber-view ditolak dan penolakan gedung baru menyapu view perujuknya.
- **Status:** **DIBUKTIKAN bersyarat** (round-trip atas domain state ternormalisasi; rujukan `bid` di bawah semantik observer Yjs & flush mikrotugas) + **DIUJI properti**.
- **Bukti:**
  1. `normalizeTwinView` (`src/twinView.ts:79-110`) mengklem dan membulatkan tiap field numerik ke presisi kanonik (`explode`/`zoom`/`section`: 2 desimal, `lat`/`lng`: 6 desimal, `pitch`/`bearing`: 1 desimal) dan memaksa `level = 0` saat `bid === ''`. `encodeTwinView` (`:143-177`) menuliskan nilai kanonik yang sama ke `URLSearchParams` (hanya menghilangkan `b` bila kosong dan `tr` bila `null`). `decodeTwinView` (`:203-264`) mengurai tiap kunci dengan presisi/batas identik, dan `resolveTwinView` (`:129-140`) melengkapi `bid = ''`/`traceSel = null` yang dihilangkan sehingga kembali tepat ke $v$.
  2. `decodeTwinView` memeriksa `typeof search !== 'string'`, membungkus `new URLSearchParams` dalam `try/catch` (`:207-212`), dan hanya menetapkan field bila lolos `safeId`, `/^\d+$/` + batas bulat, `strictBool`, `includes`, `strictNum(lo, hi)`, dan `parseSection` (`rMin <= rMax`, $[0, 1]$).
  3. `server/validate.ts:96` memeriksa `v.bid ? has('buildings', v.bid) : true`; `stillReferenced` (`:117`) menahan penghapusan gedung yang dirujuk `views`; `flush` (`:212`) membuang `views` yang merujuk gedung baru yang ditolak. $\blacksquare$
- **Uji:** `tests/properties/twinView.prop.test.ts` (round-trip 200 run, fuzz string acak 300 run, nilai asing, kompatibilitas URL lama), `tests/viewsValidator.test.ts` (validator server `views`, `viewer`, `stillReferenced`, kaskade).

### 34. Bidang & kotak potong 3D (`src/components/twin3dSection.ts`, `src/components/twin3dGeom.ts`)
- **Pernyataan formal:**
  1. Bila `state.active === false`, `buildPlanes(state, bounds) = []` dan `pointInSection(x, y, z, planes) === true` untuk semua $(x, y, z) \in \mathbb{R}^3$.
  2. Bila bidang potong aktif (`planes.length > 0`), setiap hasil `pickTwinAt(ray, devs, polys, tier, f, planes)` berada di sisi sah potongan: `pointInSection(res.x, res.y, res.z0·f + res.off + res.fh·f, planes)` bernilai `true` (tidak pernah mengenai perangkat atau pelat di bagian yang terpotong).
- **Status:** Tidak aktif **DIBUKTIKAN**; `pick` **DIBUKTIKAN bersyarat** (dalam toleransi numerik `1e-6` dari `clipRayToPlanes`) + **DIUJI properti**.
- **Bukti:**
  1. `buildPlanes` (`src/components/twin3dSection.ts:74`) langsung mengembalikan `[]` saat `!state.active`. Loop `pointInSection` (`:92-97`) berjalan 0 kali atas `[]` dan mengembalikan `true`.
  2. Pada `pickTwinAt` (`src/components/twin3dGeom.ts:124-156`), saat `planes.length > 0`, `clipRayToPlanes` (`twin3dSection.ts:100-120`) menghitung interval $[t_{\min}, t_{\max}]$ tempat sinar $o + t d$ memenuhi $n \cdot (o + t d) + c \ge -10^{-6}$ untuk semua bidang; bila kosong, `pickTwinAt` langsung mengembalikan `null`. Kandidat perangkat (`:129-141`) menolak $t > t_{\max} + 10^{-6}$ dan memajukan $t < t_{\min} - 10^{-6}$ ke $t_{\min}$ hanya jika titik $o + t_{\min} d$ masih berada di dalam `d.box`. Kandidat pelat/anak tangga (`:151`) menolak $t < t_{\min} - 10^{-6}$ atau $t > t_{\max} + 10^{-6}$. Maka setiap hit yang dikembalikan memiliki parameter $t \in [t_{\min} - 10^{-6}, t_{\max} + 10^{-6}]$, sehingga titik hit tidak berada di sisi terpotong (hingga toleransi $10^{-6}$). $\blacksquare$
- **Uji:** `tests/properties/twin3dSection.prop.test.ts` (non-aktif, titik dalam/luar rentang, `clipSegmentToPlanes`, `sectionGuideSegments`, unit `pickTwin`, dan properti `pickTwinAt` 150 run).

### 35. Edit perangkat langsung di tampilan 3D (`src/components/twin3dEdit.ts`, `src/components/twin3dGeom.ts`, `src/dataStore.ts`)
- **Pernyataan formal:**
  1. Untuk setiap koordinat lokal $(x, y) \in [-500, 500]^2\text{ m}$ di sekitar jangkar kampus, round-trip `toLocal(toLngLatFrame(anchor)([x, y]))` berjarak $< 1\text{ mm}$ dari $(x, y)$ (dan sebaliknya `distM(ll, toLngLat(toLocal(ll))) < 1 mm`).
  2. Satu aksi seret perangkat di 3D menghasilkan tepat satu langkah pada `undoManager.undoStack` (dan satu `undo()` mengembalikan posisi semula).
  3. Penambahan maupun pemindahan perangkat di 3D tidak dapat menempatkan perangkat di luar `floorShape` lantainya.
- **Status:** Round-trip **DIUJI properti** (invers analitik Web Mercator; galat aktual bergantung aritmetika IEEE-754); satu seret = satu undo & `floorShape` **DIBUKTIKAN bersyarat** (kontrak `Y.UndoManager` satu klien & invarian 20/23).
- **Bukti & alasan:**
  1. `localFrame(anchor)` (`src/components/twin3dGeom.ts`) menghitung $[(c_x - o_x)/s, (o_y - c_y)/s]$ dari `MercatorCoordinate.fromLngLat`, dan `toLngLatFrame(anchor)` (`src/components/twin3dEdit.ts:16-23`) menghitung `new MercatorCoordinate(o_x + x·s, o_y - y·s, 0).toLngLat()`. Secara analitik keduanya saling invers; di IEEE-754 dalam rentang $\pm 500\text{ m}$ diuji properti 150 run selalu $< 1\text{ mm}$.
  2. Selama seret berlangsung, `computeDrag3dEntries` (`:60-69`) adalah fungsi murni yang tidak menulis ke `useDataStore`/`ydoc`. Saat dilepas, tepat satu panggilan `moveDevices(entries)` menjalankan satu `edit()` (invarian 23) sehingga menambah tepat 1 entri undo setelah `stopCapturing()` (invarian 14).
  3. `canPlaceDevices3d` (`:72-75`) memeriksa `entries.every(([, p]) => inBuilding(p, floorShape(building, level)))`, dan aksi store `addDevices`/`moveDevices` menegakkan penjaga `inBuilding(..., floorShape(...))` yang sama (invarian 20). $\blacksquare$
- **Uji:** `tests/properties/twin3dEdit.prop.test.ts` (round-trip 150 run, `canEditIn3d` 150 run, `mapTwin3dClick` 100 run, dan uji integrasi `floorShape` + 1 seret = 1 undo).

### 36. Perbandingan snapshot versi (`diffData`) & endpoint baca-saja (`src/diff.ts`, `server/versions.ts`)
- **Pernyataan formal:**
  1. *Refleksif:* $\text{diffData}(x, x)$ menghasilkan `added = removed = modified = []` untuk seluruh 5 jenis entitas dan `counts = {0, 0, 0, 0}`.
  2. *Simetri:* untuk setiap $(a, b)$ ber-id unik per jenis, $\text{added}(a, b) = \text{removed}(b, a)$, $\text{removed}(a, b) = \text{added}(b, a)$, dan $\text{modified}(a, b) = \text{modified}(b, a)$.
  3. *Partisi:* untuk tiap jenis, `added`, `removed`, `modified` saling lepas; entitas yang id-nya ada di $a$ maupun $b$ tidak pernah masuk `added` atau `removed`.
  4. *Endpoint `GET /api/versions/:id/data` hanya-baca & terjaga:* menolak tanpa sesi (`401`), id non-numerik / > 20 digit (`400`), snapshot > 10 MiB (`413`), dan tidak mengubah `Y.Doc` live maupun tabel SQLite.
- **Status:** `diffData` **DIBUKTIKAN** (asumsi id unik per snapshot) + **DIUJI properti**; endpoint **DIBUKTIKAN dari definisi kode** + **DIUJI** (`401`/`400`/`404`/hanya-baca di `tests/server.test.ts`; batas `413` 10 MiB diverifikasi dari kode).
- **Bukti:**
  1–3. `diffByKey` (`src/diff.ts:48-71`) memetakan $A$ dan $B$ ke `Map` berdasar id (jadi urutan dan duplikat terakhir menang), lalu mengklasifikasikan setiap kunci di $A \cup B$ ke tepat satu dari 4 kasus saling lepas: $B \setminus A$ (`added`), $A \setminus B$ (`removed`), $A \cap B$ dengan `canonicalJson(prev) !== canonicalJson(cur)` (`modified`), atau $A \cap B$ dengan `canonicalJson` sama (tak berubah). Menukar $(A, B)$ menukar $B \setminus A \leftrightarrow A \setminus B$ dan mempertahankan ketaksamaan `canonicalJson`, serta ketiganya diurutkan dengan `.sort()`. Untuk $A = B$, $A \setminus A = \emptyset$ dan `canonicalJson(x) === canonicalJson(x)`, sehingga semua himpunan kosong. $\blacksquare$
  4. Di `server/versions.ts:81-107`: `:84` mengembalikan `401` bila `!can(user, 'viewer')`; `:91` mengembalikan `400` bila `!VERSION_ID_RE.test(id)` (`/^\d{1,20}$/`); `:96-98` dan `:104` mengembalikan `413` bila hasil dekompresi atau payload JSON melebihi `MAX_SNAPSHOT_BYTES = 10 MiB`; satu-satunya akses data adalah `SELECT ... FROM versions WHERE id = ?` (`:92`), tanpa mutasi `doc` maupun DB. $\blacksquare$
- **Uji:** `tests/properties/diff.prop.test.ts` (refleksif, simetri, partisi, invarian urutan kunci `canonicalJson`), `tests/diff.test.tsx` (unit & UI tidak memutasi `dataStore`), `tests/server.test.ts:171-203` (`401`, `400`, `404`, `200`, dan bukti `Y.Doc` live tak berubah).

### 37. Penempatan rak & deteksi tumpang-tindih U (`src/rack.ts`, `src/checks.ts`)
- **Pernyataan formal:**
  1. `slotsOverlap(a, b)` simetris: $\text{slotsOverlap}(a, b) = \text{slotsOverlap}(b, a)$ untuk semua pasangan $(a, b)$.
  2. Perangkat tanpa `uPos` sah (`uPos === undefined` atau bukan bilangan bulat $\ge 1$) tidak pernah bertabrakan (`slotsOverlap = null`) dan tidak pernah masuk `overlaps` maupun `overflows` di `groupRacks`.
  3. `groupRacks(devices, maxU)` mempartisi tepat perangkat yang memiliki `rackName(d) !== ''` ke grup `(building, rack.trim().toLowerCase())` saling lepas, dengan tiap perangkat di grup masuk tepat satu dari `placed` atau `unplaced`.
- **Status:** **DIBUKTIKAN** + **DIUJI properti**.
- **Bukti:**
  1. `slotsOverlap` (`src/rack.ts:78-90`) mengembalikan `null` jika `!uRange(a) || !uRange(b)` atau `rackFaceOf(a) !== rackFaceOf(b)` (keduanya simetris), dan jika sama menghitung `fromU = max(ra.start, rb.start)`, `toU = min(ra.end, rb.end)`, `face = fa = fb`, yang seluruhnya simetris terhadap $(a, b)$.
  2. `uRange(d)` (`:71-75`) mengembalikan `null` bila `uPos` hilang atau bukan integer $\ge 1$, sehingga `slotsOverlap` mengembalikan `null` dan `groupRacks` (`:110-112`) memasukkannya ke `unplaced` (tidak pernah diuji di loop `overlaps` `:125-136` maupun `overflows` `:138-140`).
  3. Loop `groupRacks` (`:96-103`) melewati perangkat dengan `rackName(d) === ''` dan menempatkan setiap perangkat lainnya ke tepat satu bucket berkunci `rackKey(d.building, name)`. Dalam tiap bucket (`:110-122`), setiap perangkat masuk `unplaced` bila `!uRange(d)` dan `placed` selainnya, sehingga $\sum_g (|g.\text{placed}| + |g.\text{unplaced}|) = |\{d : \text{rackName}(d) \ne \text{""}\}|$. $\blacksquare$
- **Uji:** `tests/properties/rack.prop.test.ts` (simetri `slotsOverlap`, bebas tabrakan tanpa `uPos`, sisi `front`/`rear`, partisi & invarian permutasi `groupRacks`, serta integrasi `rackIssues`/`findIssues`).

### 38. Penggaris 3D (`src/components/twin3dRuler.ts`)
- **Pernyataan formal:** Untuk titik ukur $a, b, c$ di gedung `building` dan fungsi $m(a, b) = \text{measureRuler3d}(a, b, \text{building})$:
  1. *Simetris:* $m(a, b) = m(b, a)$ (komponen `dxy`, `dz`, `total` identik).
  2. *Non-negatif:* `dxy ≥ 0`, `dz ≥ 0`, `total ≥ 0`, dan `total ≥ max(dxy, dz)`.
  3. *Ketaksamaan segitiga:* $d_z(a, c) \le d_z(a, b) + d_z(b, c)$ (tepat), serta $d_{xy}(a, c) \le d_{xy}(a, b) + d_{xy}(b, c)$ dan $\text{total}(a, c) \le \text{total}(a, b) + \text{total}(b, c)$ (tepat pada lintang tetap; hingga toleransi $\sim 10^{-3}\text{ m}$ pada rentang kampus karena `mPerDeg` memakai rata-rata lintang tiap pasangan).
  4. *Independen faktor terurai:* `dz` dan `rulerRealZ` tidak bergantung pada faktor terurai $k$, sedangkan `rulerRenderZ(p, 0) = rulerRealZ(b, p)`.
- **Status:** Simetris, `≥ 0`, dan `Δz` **DIBUKTIKAN**; ketaksamaan segitiga **DIBUKTIKAN bersyarat** + **DIUJI properti**.
- **Bukti:**
  1. Pada `measureRuler3d` (`src/components/twin3dRuler.ts:36-45`), `(a.pt[1] + b.pt[1]) / 2` komutatif sehingga `m = mPerDeg(...)` identik untuk $(a, b)$ dan $(b, a)$; `Math.hypot(-u, -v) === Math.hypot(u, v)` dan `Math.abs(zb - za) === Math.abs(za - zb)`, sehingga `dxy`, `dz`, dan `total` identik.
  2. `Math.hypot` dan `Math.abs` selalu $\ge 0$ untuk masukan berhingga, dan $\sqrt{d_{xy}^2 + d_z^2} \ge \max(d_{xy}, d_z)$.
  3. Untuk `dz`, $|z_c - z_a| \le |z_b - z_a| + |z_c - z_b|$ berlaku eksak pada $\mathbb{R}$. Untuk `dxy` dan `total`, dengan skala $(m_x, m_y)$ konstan keduanya adalah norma Euklides di $\mathbb{R}^2$ dan $\mathbb{R}^3$ sehingga memenuhi ketaksamaan segitiga secara eksak; variasi $\cos(\text{lat})$ antar pasangan titik di rentang kampus ($|\Delta\text{lat}| \le 0{,}02^\circ$) memberi selisih relatif $< 4 \times 10^{-5}$ (diuji dengan toleransi $10^{-3}\text{ m}$).
  4. `rulerRealZ` (`:26`) dan `measureRuler3d` (`:36-45`) tidak menerima maupun membaca faktor terurai $k$ (`explodeFactor`), sedangkan pada $k = 0$, `explodeFactor(0) = 1` sehingga `rulerRenderZ(p, 0) = z0 + off + fh = elevation(b, level) + rulerOffset(p) = rulerRealZ(b, p)`. $\blacksquare$
- **Uji:** `tests/properties/twin3dRuler.prop.test.ts` (simetris, $\ge 0$, ketaksamaan segitiga, $\Delta z = 0$ di lantai/offset sama, dan independensi faktor terurai $k$, 120 run masing-masing).

### 39. Undo dua klien dan batas riwayat (`tests/collabUndo.test.ts`, `tests/diff.test.tsx`, `tests/server.test.ts`)
- **Pernyataan:** `Y.UndoManager` (`src/collab.ts:48-52`, `trackedOrigins: LOCAL`, `captureTimeout: 500`, `deleteFilter: canUndoDelete`, `MAX_UNDO = 200`) tidak menghapus entitas ketika klien pemenang konflik melakukan `undo()`, membatasi tumpukan undo klien 200 langkah, dan `HistoryPanel` mengosongkan tumpukan undo klien setelah pemulihan versi berhasil. Status: **DIPERBAIKI + DIUJI** (bukan bukti formal).
- **Akar masalah bug 2b/3b dan perbaikan (K7):** `collab.ts:9-10` dan `dataStore.ts:124` menyimpan objek utuh per kunci `Y.Map`. Pada konflik dua klien atas kunci yang sama (A menang, item B kalah disisipkan di antara item awal dan item A), `Y.UndoManager` menolak memulihkan item awal karena ada item klien lain (default `ignoreRemoteMapChanges: false`), tetapi tetap menghapus item aktif milik A sehingga entitas lenyap di kedua klien. `ignoreRemoteMapChanges: true` tidak dipilih karena menyebabkan `undo()` A menimpa hasil menang B (kasus 2a, 3a, 4b). `canUndoDelete` (`src/collab.ts:36-46`) memblokir penghapusan item aktif `Y.Map` saat `undo()` bila tidak ada pengganti aktif di kanannya (`!hasLiveRight`) dan rantai kirinya menunjukkan sisipan bersamaan (ketidakcocokan `left` dengan `origin`). Entitas tetap ada dengan nilai pemenang A; entitas lain tanpa konflik di transaksi yang sama tetap mundur (kasus 3d).
- **Kasus yang diuji (`tests/collabUndo.test.ts`, `tests/diff.test.tsx`):**
  1. Entitas berbeda: undo A hanya membalik edit A; edit B utuh (sesuai invarian 24).
  2. A memindah X, B mengganti nama X saat terputus. Bila B menang (2a), pindah A hilang diam-diam sebelum undo (objek utuh per kunci) dan undo A tidak menimpa hasil B. Bila A menang (2b, **DIPERBAIKI**), undo A tidak lagi menghapus X dari kedua klien; X tetap ada pada posisi pemenang A.
  3. A dan B mengedit X bersamaan. Bila B menang (3a), undo A tidak menimpa hasil B. Bila A menang (3b, **DIPERBAIKI**), undo A tidak menghapus X; X tetap ada. Untuk edit beruntun A1 → A2 saat B menyela (3c), undo ke-1 mundur ke A1 dan undo ke-2 tidak menghapus X. Pada transaksi campuran SW berkonflik + AP tidak berkonflik (3d), undo membalik AP tanpa menghapus SW.
  4. Pemulihan versi: pada klien lain (`RESTORE` ditiru di B), undo A tidak memunculkan entitas pra-pemulihan (4a) dan tidak menimpa edit B pasca-pemulihan (4b). Pada klien pemulih di `HistoryPanel.tsx:124`, `clearUndo()` mengosongkan `undoStack`/`redoStack` dan memperbarui `useUndo` bila `api.restore` berhasil (diuji di `tests/diff.test.tsx`).
  5. `captureTimeout`: dua edit dalam 500 ms menjadi satu langkah undo (5a); jeda 600 ms memisahkannya (5b).
  6. Tambah baru tetap dihapus saat `undo()` & kembali saat `redo()`, dan edit berurutan pada entitas milik B tetap mundur (regresi invarian 14).
  7. Batas tumpukan undo (`src/collab.ts:30,56-58`): 205 langkah menyisakan 200 langkah terbaru; 5 terlama dibuang.
- **Batas bukti:** urutan konflik diuji lewat `clientID` klien B (±1 dari A). Pemulihan versi di `collabUndo.test.ts` ditiru di klien, sementara `HistoryPanel` diuji lewat mock `api.restore` di `happy-dom`; alur WebSocket nyata antartab browser belum diuji otomatis. Klien lain yang sedang online tidak otomatis mengosongkan tumpukan undo-nya saat admin memulihkan versi (ditutup kasus 4a/4b).
- **Batas versi (`server/versions.ts`):** 101 versi otomatis menyisakan 100; yang terlama dibuang. Versi manual (`auto = 0`) tidak dipangkas (perilaku terdokumentasi, bukan bug).
- **Batas yang diketahui setelah perbaikan K7** (ditemukan peninjau PR #55; K7 tidak mengubah ketiganya):
  - **F1 — dua edit beruntun A, B menang di tengah:** A men-set SW-1 → SW-A1 (A menang atas B yang men-set SW-B), lalu A men-set SW-A2. Undo ke-1 kembali ke SW-A1. Undo ke-2 tidak berbuat apa-apa: `canUndoDelete` (`src/collab.ts:36-46`) menolak item SW, sehingga SW tetap SW-A1 dan tumpukan undo habis. Perangkat tidak lagi hilang (sebelum K7 hilang di kedua klien), tetapi nilai awal SW-1 tidak dikembalikan. Dikunci tes: `3c` (`tests/collabUndo.test.ts`) untuk SW-A1 di kedua klien; kosongnya tumpukan tidak di-assert.
  - **F2 — tumpukan campuran dengan entitas tanpa konflik:** tumpukan [AP-A0, SW-A1 (menang konflik), SW-A2]. Undo ke-2 menolak item SW, lalu Yjs melanjutkan pop sehingga AP-A0 ikut dibalik ke nilai awalnya dalam satu klik. Belum dikunci tes (`3d` hanya mencakup AP dan SW dalam satu transaksi, bukan dua langkah beruntun).
  - **Pra-ada, tidak diubah K7 — LWW per kunci objek utuh:** `Y.Map` menyimpan objek utuh per entitas dan tidak menggabung per field (`src/collab.ts:10`), sehingga jika B menang, edit A pada field lain milik entitas itu hilang sebelum undo (`2a`). Dugaan peninjau bahwa dua undo A menimpa SW-B dengan SW-1 belum tereproduksi (empat varian skrip sementara: SW-B tetap). Belum dikunci tes.

---

## Contoh balasan (dulu `it.fails`, kini semua tertutup)

Pembaruan ini sempat menambah empat `it.fails` di `tests/properties/counterexamples.prop.test.ts`; tiga di antaranya (invarian 2 ×2, invarian 10) sudah diperbaiki dan kini tes `REGRESI`; invarian 7(c) dinyatakan ulang dengan batas toleransi dan kini `it` biasa. Tidak ada yang terbuka.

| Invarian | Input | Uji |
|---|---|---|
| 2 | gedung `name` 201 karakter + ruangan yang menunjuknya, satu transaksi editor | `inv 2: gedung ditolak + ruangan sah …` |
| 2 | perangkat `type: 'toaster'` + kabel ke perangkat itu, satu transaksi editor | `inv 2: perangkat ditolak + kabel sah …` |
| 7(c) | `rectRing(P(0,0), P(10, 0.02))` (10 m × 2 cm) | `inv 7c: polysOverlap(A, A) …` |
| 10 | void `[4,6]²` di lantai 10 × 10 m, $a = P(4.3, 5.7)$, $b = P(8.25, 1.25)$, sel 0,5 m | `inv 10: rute kabel dari perangkat di dalam void …` |

Diperbaiki dalam pembaruan ini (tes `REGRESI`): level lantai tak kontigu di server (invarian 1, `0c9cf14`) dan `setStairRange` pada tangga terkunci (invarian 16, `44fa721`).

---

## Batasan yang diketahui (tidak diperbaiki)

1. **Revert validator per-entitas, bukan per-transaksi** (`server/validate.ts`, `attachValidator` di `:135`). Validator memeriksa tiap `key` secara terpisah dan mengembalikan entitas yang gagal. Transaksi yang mengubah banyak entitas sekaligus bisa menyisakan keadaan yang saling tak konsisten: satu entitas dikembalikan, entitas lain yang bergantung padanya tetap berlaku. Penghapusan berantai dikecualikan lewat `stillReferenced`, tetapi revert per-transaksi belum diterapkan.
2. **`fixStairs` mengisi celah tangga di seluruh gedung** pada setiap operasi lantai (`src/dataStairs.ts:63`, dipanggil dari `src/dataStore.ts` di `:322, :338, :359, :428, :459`). Ini **disengaja**, bukan bug yang belum diperbaiki.

---

## Pemetaan commit perbaikan

| Commit | Isi | Invarian |
|---|---|---|
| `958fda9` | level lantai & tangga saat sisip/tukar/gabung/hapus lantai | 1, 2, 3, 4, 20 |
| `8fc4cd0` | bentuk lantai di editor (mode, onion skin, cek) | 3, 19 |
| `f3fb95a` | bentuk lantai yang diseret tidak jadi target snap dirinya | 3 |
| `8153748` | `polysOverlap` cekung berimpit, `routeOnGrid` satu segmen ortogonal, potongan split tanpa duri | 7, 8, 10 |
| `09b4a89` | bentuk lantai tak boleh memotong takik gedung cekung; nama potongan split unik per batch; `ringInRing` | 3, 8, 19 |
| `4f34270` | entitas berlevel yatim bisa diedit di tempat; bentuk lantai bersilang ditolak | 1, 2, 19 |
| `01c00dc` | gedung kopong; void & halaman dalam jadi lubang pelat; dinding = pecahan tinggi lantai | 6, 21 |

Pemetaan di atas berasal dari judul commit dan `git show --stat`. Pemetaan baris per baris belum diverifikasi ulang.

Cek mandiri: `grep -rn "REGRESI\|it.fails" tests/properties` (tidak ada `it.fails` tersisa).

---

## Regresi dari perbaikan lama

Uji di `tests/regress.test.ts` (tahap 1), `tests/regress2.test.ts` (statis/murni) dan `tests/render.test.tsx` (komponen; docblock `@jest-environment @happy-dom/jest-environment` + `@testing-library/react`, uji node lain tidak tersentuh). Status: **TERUJI** = gagal pada perilaku sebelum perbaikan (perbaikan dibalik sementara, uji merah), lalu hijau. Satu-satunya perubahan kode produksi: `roomsHere`/`devicesHere` diekspor di `src/editorStore.ts` (commit `7b6d8bb`, sudah ada di sejarah).

| Commit | Uji | Status |
|---|---|---|
| `17a076e` | `localFrame` = proyeksi Mercator (properti, 100 run) | TERUJI |
| `7b6d8bb` | `roomsHere`/`devicesHere` hanya lantai aktif | `roomsHere`/`devicesHere` diuji di sini; bagian Void/bayangan lantai bawah diuji di `regress2.test.ts` (lihat tahap 2) |
| `13a280c` | tombol Urungkan toast tak membatalkan edit lain | TERUJI |
| `081475f` | salinan lantai selisih cm = satu tangga lurus (properti); lajur berdampingan tetap U | TERUJI |
| `81d712c` | nudge tidak menggeser perangkat dalam ruangan dua kali; `importAll` normalisasi sudah dicakup `floorOps.prop.test.ts` | TERUJI |
| `81d712c` | crash Origin `/collab` (konfigurasi dev server lama, sejarah; kini di `server/index.ts`) dan penjaga gedung kosong (`App.tsx`, JSX) | **tidak diuji** (server dev / JSX tanpa setup render) |
| `b8fd241` | `{!!a.suppressed && ...}` di `AlarmDetail` (tidak diekspor, JSX) | TERUJI di `render.test.tsx` (tahap 2) |
| `12cdf63` | putar peta 90° ada di `useMemo` dalam `MapPanel.tsx` | TERUJI di `render.test.tsx` lewat `campusBearing` (tahap 2) |
| `ba29861` | `refreshMetrics` coba lagi tiap 5 dtk, satu timer, berhenti saat sukses | TERUJI |
| `b9bee66` | `straightenLink` (karakterisasi; commit ini memperkenalkan fiturnya, tak ada perilaku lama untuk dibandingkan) | Karakterisasi |
| `b9bee66` | sisanya (`cableSnap`, `wallSnap`, tautan tangga `links`) | **tidak diuji**; model `links` tangga sudah digantikan migrasi v2 |

### Tahap 2 (`test/regress-2`)

Dependensi dev baru, versi dipin: `happy-dom@21.0.4`, `@testing-library/react@16.3.2`, `@testing-library/dom@10.4.1`. Konfigurasi tes (kini `jest.config.mjs`) menyertakan `*.test.tsx`. Semua uji di bawah **diverifikasi merah** dengan membalik baris perbaikannya (bukan seluruh commit), lalu hijau.

Perubahan kode produksi (tanpa perubahan perilaku): `campusBearing` diekstrak dan diekspor di `src/screens/MapPanel.tsx` (dulu `src/pages/`); `voidRingsOf`/`belowRoomsOf` diekstrak ke `src/editorLayers.ts` dan dipanggil dari `MapView.tsx`.

| Commit | Uji | Status |
|---|---|---|
| `b8fd241` | detail alarm `suppressed = 0` tak mencetak teks "0"; `1` menampilkan pemberitahuan (`AlarmSplit`) | TERUJI |
| `caafcfb` | pill status Shell: Live / Offline mengikuti metrik, ping live, dan Yjs (kini `StatusPill`) | TERUJI |
| `e3ad5b6` | `<main>` Shell berkelas `relative` untuk `bleed` false/true/'split' | TERUJI |
| `12cdf63` | `campusBearing`: properti 90° bila memanjang utara-selatan (koreksi cos lintang), selain itu 0° | TERUJI |
| `604181d` | `createLabels3dLayer.onAdd` memberi `isolation: isolate` pada elemen label | TERUJI |
| `06b097d` | menu klik-kanan terbuka di atas marker DOM, di kanvas, dan tidak di elemen lain | TERUJI |
| `6323f41` | `beforeunload` tetap dicegah setelah undo saat offline (origin `undoManager`) | TERUJI |
| `dfddb2b` | tab Kiosk: `aria-controls` ↔ `aria-labelledby`, panah/Home/End memindahkan fokus | TERUJI |
| `eaa1e79` | daftar alarm Kiosk `tabIndex=0` + nama; tabpanel aktif `tabIndex=0` | TERUJI |
| `7b6d8bb` | Void tersembunyi = tanpa lubang; bayangan lantai bawah mengikuti layer (`voidRingsOf`/`belowRoomsOf`, properti). Penyambungan memo `lay` di `MapView.tsx` tidak diuji | TERUJI (fungsi murni) |
| `0d5ddb1` | setiap paket yang diimpor `server/**` ada di `dependencies` | TERUJI |
| `d3f46c6` | `server/**` hanya `import type` dari `src/` | TERUJI |
| `9298569` | `keepAliveTimeout` >= 65 dtk, `headersTimeout` lebih besar (dibaca dari `server/index.ts`, yang berjalan saat diimpor) | TERUJI |

Dilewati (tak ada perilaku yang bisa dicek tanpa WebGL/peramban sungguhan, atau murni gaya):

- `4bee937`, `bd4433f`: padding kamera dan penundaan sampai `moveend` ada di efek `MapView.tsx` yang menyatu dengan instans maplibre (butuh peta WebGL).
- `3f5dda7`, `d5e0a95`, `acaa05f`, `4415600`, `74821ce`, `b592575`: rotasi env-map, shader pemangkasan garis, urutan layer, prioritas klik layer, dan transparansi 3D semuanya GPU/layer maplibre, tanpa logika murni.
- `169a576`: wilayah gulir Akses dan target 44px (`pointer-coarse`) hanya kelas CSS/atribut di halaman besar; media query tak dievaluasi happy-dom.
- `948fbff`, `e3b96ec`, `c25b928`: label segmen dan patah baris toolbar = lebar layout.
- `f3904c5`, `4bd9039`, `666a689`, `ea86976`, `72db440`, `8846499`, `0988418`: atribusi/popup/warna/tata letak panel, murni visual.
- `4e670aa`, `e14630d`, `07c1074`: radius sudut, murni gaya (aturan radius sudah dijaga `tests/radius.test.ts`).
- `7977013`, `05088ee`, `dfaa1b4`, `9656aef`, `6323f41` (bagian dock/offset/a11y): warna baris tabel, pita blur, kontras gelap, CLS grafik, tombol 44px, offset toolbar: CSS dan atribut ARIA statis.
- `b9bee66`, `81d712c`: sisa yang sudah dicatat di atas (`cableSnap`, `wallSnap`; Origin `/collab` dan penjaga gedung kosong).
