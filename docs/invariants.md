# Invarian Implisit `campus-netmap` (`feat/v4-twin`)

> **Prinsip kejujuran verifikasi:** Pengujian berbasis properti (`fast-check`) adalah pencarian contoh balasan terarah (falsifikasi statistik), **bukan** bukti formal. Untuk domain diskret kecil digunakan pemeriksaan exhaustif (*small-scope*), untuk relasi matematis tertutup ditulis bukti aljabar ringkas, dan untuk invarian yang dilanggar dicatat contoh balasan minimalnya serta diuji sebagai `it.fails(...)` di `tests/properties/`.

---

## Ringkasan Status

| # | Invarian | Modul | Status |
|---|---|---|---|
| 1 | Level lantai unik & kontigu `0..n-1` | `src/dataStore.ts`, `server/validate.ts` | **DILANGGAR** (`removeFloor`, `mergeBuildings`, `server/validate.ts`) / **DIUJI properti** (subset operasi aman) |
| 2 | Referensi `building`, `level`, `room`, `a`/`b` selalu valid | `src/dataStore.ts`, `server/validate.ts` | **DILANGGAR** (`server/validate.ts`, `addRooms`) |
| 3 | `Floor.outline` selalu di dalam `building.outline` & memuat isi lantainya | `src/dataStore.ts`, `src/geo.ts`, `server/validate.ts` | **DILANGGAR** (`setFloorOutline` gedung non-konveks, `addFloor(copyLevel, shapeFrom)`, `mergeBuildings`) |
| 4 | Salinan tangga per lantai berjejak sama, properti `SHARED` identik, dan tidak melompati lantai | `src/stairs.ts`, `src/dataStairs.ts`, `src/dataStore.ts` | **DIUJI properti** (`syncStairs`) / **DILANGGAR** (`addFloor(at)`, `swapFloors`, `mergeFloors`) |
| 5 | Anak tangga teratas selalu `STEP_CLEAR` di bawah puncak pelat atas $\forall k$ | `src/components/storeys3d.ts`, `src/links.ts` | **DIBUKTIKAN aljabar** + **DIUJI properti** |
| 6 | Dinding 3D tidak menembus pelat lantai atas $\forall k$ | `src/components/storeys3d.ts`, `src/links.ts` | **DIBUKTIKAN aljabar** ($\text{floorH} \ge 2.43\text{ m}$) / **DILANGGAR** ($\text{floorH} < 2.43\text{ m}$) |
| 7 | Simetri, dinding bersama, & refleksivitas `polysOverlap` | `src/geo.ts`, `src/checks.ts` | **DILANGGAR** (poligon konkaf identik) + **DIUJI properti** |
| 8 | Konservasi luas `splitPolygon` & non-overlap antar potongan | `src/split.ts`, `src/dataSplit.ts` | **DIUJI properti** (`splitPolygon`) / **DILANGGAR** (duplikasi nama batch `splitRooms`) |
| 9 | Sel coverage & AP planner menghormati lubang (`holes`) dan `Floor.outline`; partisi `buildCoverage3d` utuh | `src/coverage.ts`, `src/apPlanner.ts` | **DIBUKTIKAN aljabar** (partisi 3D) + **DIUJI properti** + **DIUJI exhaustif** (`rssiBand`) |
| 10 | `routeOnGrid` ortogonal, bebas `void`/`holes`, tanpa simpul kolinear berurutan | `src/cableRoute.ts` | **DIUJI properti** (pusat sel) / **DILANGGAR** (titik bebas di baris/kolom sel sama) |
| 11 | `migrateStairs` idempoten & deterministik terhadap permutasi input | `src/stairs.ts` | **DIBUKTIKAN aljabar** + **DIUJI properti** |
| 12 | `rev` membalik arah `stairRun`, `stairParts`, & panah tangga | `src/stairs.ts`, `src/geo.ts` | **DIUJI exhaustif** (`shape × axis × rev`) + **DIUJI properti** |
| 13 | Keunikan ID, `freeIp`, & nama penomoran otomatis | `src/dataUtil.ts`, `src/autoNumber.ts`, `src/dataStore.ts` | **DIUJI properti** (`freeIp`, `autoNumber`) / **Risiko kolisi probabilistik** (`newId`) |
| 14 | Undo/Redo CRDT satu klien kembali ke snapshot semula | `src/collab.ts`, `src/dataStore.ts` | **DIUJI properti** |
| 15 | Status live tunggal `up \| down \| none` & pembagian `floorTier` | `src/live.ts`, `src/components/twin3d.ts`, `src/topology/classify.ts` | **DIBUKTIKAN aljabar** + **DIUJI exhaustif** (`floorTier`, 216 kasus) + **DIUJI properti** |
| 16 | Ruangan `locked` kebal terhadap aksi edit ruangan | `src/dataStore.ts`, `src/split.ts` | **DIUJI properti** (aksi ruangan) / **DILANGGAR** pada level gedung/lantai (`removeFloor`, `setOutline`) |
| 17 | Keamanan server validator: `makeWhoOf` fail-closed, peran `viewer` ditolak, log append-only | `server/validate.ts` | **DIBUKTIKAN aljabar** (`makeWhoOf`) + **DIUJI properti** (`attachValidator`) |
| 18 | Konsistensi port (`portUsage`, `portKey`, `portConflict`) & urutan isu (`findIssues`) | `src/ports.ts`, `src/links.ts`, `src/checks.ts` | **DIBUKTIKAN aljabar** (`portKey`, `portUsage`) + **DIUJI properti** |

---

## Rincian Invarian

### 1. Level lantai unik dan kontigu `0..n-1`
- **Pernyataan formal:** Untuk setiap gedung $b$, $\text{levels}(b) = [f.\text{level} \mid f \in b.\text{floors}]$ memenuhi $|\text{levels}(b)| = n \ge 1$ dan himpunan terurutnya tepat sama dengan $\{0, 1, \dots, n-1\}$.
- **Status:** **DILANGGAR** (umum) / **DIUJI properti** (subset operasi aman tanpa `removeFloor` lantai terakhir).
- **Uji properti:** `tests/properties/floorOps.prop.test.ts` (`fc.commands`, `numRuns: 50`, `maxCommands: 15`) membuktikan invarian terjaga selama `removeFloor` dibatasi pada $n > 1$ dan hanya memakai operasi lantai pada satu gedung.
- **Contoh balasan minimal (DILANGGAR):**
  1. `src/dataStore.ts:343-357` (`removeFloor`): Pada gedung dengan $b.\text{floors} = [\{\text{level}: 0, \text{name}: \text{'L1'}\}]$, memanggil `removeFloor('b1', 0)` menghasilkan `b.floors = []` ($n = 0$), melanggar `v.floors.length >= 1` di `server/validate.ts:49`. Diuji pada `it.fails` di `tests/properties/floorOps.prop.test.ts`.
  2. `server/validate.ts:39,49`: `checkEntity` menerima gedung dengan `floors: [{ level: 0, name: 'L1' }, { level: 0, name: 'L1-dup' }]` (duplikat) maupun `[{ level: 0, name: 'L1' }, { level: 5, name: 'L6' }]` (melompati level 1..4). Diuji pada `it.fails` di `tests/properties/validate.prop.test.ts`.

### 2. Referensi entitas (`building`, `level`, `room`, `a`/`b`) selalu valid
- **Pernyataan formal:**
  - $\forall r \in \text{rooms} \cup \text{devices} \cup \text{doors}: \exists b \in \text{buildings}: b.\text{id} = r.\text{building} \land r.\text{level} \in \{f.\text{level} \mid f \in b.\text{floors}\}$.
  - $\forall d \in \text{doors}: \exists r \in \text{rooms}: r.\text{id} = d.\text{room}$.
  - $\forall l \in \text{links}: \exists d_a, d_b \in \text{devices}: d_a.\text{id} = l.a \land d_b.\text{id} = l.b$.
- **Status:** **DILANGGAR** pada validasi server (`server/validate.ts`).
- **Uji properti:** `tests/properties/validate.prop.test.ts` (`numRuns: 50` untuk key/koordinat, `10` untuk `level` tak ada); `tests/properties/floorOps.prop.test.ts` (`fc.commands`, `numRuns: 50`).
- **Contoh balasan minimal (DILANGGAR):**
  1. `server/validate.ts:72-78` (`relation`): `device` dengan `properties.level = 1` pada gedung `b1` yang hanya memiliki `floors = [{ level: 0, name: 'L1' }]` lolos `checkEntity(doc, 'devices', 'd1', bad) === null`! (`relation` hanya mengecek `has('buildings', p.building)`). Diuji pada `it.fails` di `tests/properties/validate.prop.test.ts`.
  2. `server/validate.ts:82-89` (`stillReferenced`): Gedung `b1` memiliki `floors: [0, 1]` dan ruangan `r2` di `level: 1`. Klien mengirim update `b1` dengan `floors: [0]` (menghapus lantai 1 yang masih dipakai `r2`). `attachValidator` menerima transaksi tersebut karena perbaikan `removedFloorInUse` (`f0f0999`) belum masuk ke `feat/v4-twin`. Diuji pada `it.fails` di `tests/properties/validate.prop.test.ts`.

### 3. `Floor.outline` di dalam `building.outline` dan memuat seluruh isi lantai (fitur `13238b7`)
- **Pernyataan formal:** $\forall b \in \text{buildings}, \forall f \in b.\text{floors}$: jika `f.outline` ada, maka $\text{poly}(f.\text{outline}) \subseteq \text{poly}(b.\text{outline})$, dan $\forall e \in (\text{rooms} \cup \text{devices})$ pada $(b.\text{id}, f.\text{level})$, $e$ memenuhi `fitsBuilding`/`inBuilding` terhadap `floorShape(b, f.level)`.
- **Status:** **DIUJI properti** (untuk aksi dasar `setFloorOutline` konveks & `addRooms`/`addDevices`/`setOutline`) / **DILANGGAR** pada 3 kasus tepi.
- **Uji properti:** `tests/properties/geo.prop.test.ts` (`numRuns: 150`), `tests/properties/floorOps.prop.test.ts` (`fc.commands`, `numRuns: 50`).
- **Contoh balasan minimal (DILANGGAR):**
  1. `src/dataStore.ts:622` (`setFloorOutline`): Hanya mengecek simpul `pts.every(p => inRing(p, b.outline))`. Pada gedung bentuk-L (`[P(0,0), P(20,0), P(20,10), P(10,10), P(10,20), P(0,20)]`), segitiga `[P(2,2), P(18,8), P(8,18)]` semua titik sudutnya di dalam L, tetapi titik tengah sisi miring `P(13,13)` keluar dari denah gedung! `setFloorOutline` mengembalikan `true`. Diuji pada `it.fails` di `tests/properties/floorOps.prop.test.ts`.
  2. `src/dataStore.ts:298-322` (`addFloor` dengan `copyLevel` & `shapeFrom`): Lantai 0 memakai denah besar (`0..30 m`) berisi ruangan di `(18..24 m)`, lantai 1 ber-outline kecil (`0..10 m`). Memanggil `addFloor('b1', 'L3', 0, undefined, 1)` menyalin ruangan `(18..24 m)` ke lantai 2 yang ber-outline `(0..10 m)`. Diuji pada `it.fails` di `tests/properties/floorOps.prop.test.ts`.
  3. `src/dataStore.ts:426-448` (`mergeBuildings`): Gedung `b1` punya `floors[0].outline = (0..10 m)`, gedung `b2` punya ruangan `rB` di `(22..26 m)` pada lantai `0`. `mergeBuildings('b1', ['b2'])` mempertahankan `b1.floors[0].outline` sementara `rB` dipindah ke `b1` lantai `0` di luar `floorShape(b1, 0)`. Diuji pada `it.fails` di `tests/properties/floorOps.prop.test.ts`.

### 4. Konsistensi salinan tangga per lantai
- **Pernyataan formal:** Untuk setiap `sid` di `stairIndex(rooms)`: semua salinan $f \in \text{segs}(\text{sid})$ memiliki `geometry` serta properti `SHARED` (`shape`, `ramp`, `axis`, `rev`, `name`, `locked`, `color`) identik; setiap lantai di rentang $[\min L, \max L]$ tepat muncul satu kali tanpa melompati lantai dan tanpa duplikasi pada lantai yang sama.
- **Status:** **DIUJI properti** (`syncStairs` & `stairInfo`) / **DILANGGAR** (`addFloor(at)`, `swapFloors`, `mergeFloors`).
- **Uji properti:** `tests/properties/stairs.prop.test.ts` (`numRuns: 120`).
- **Contoh balasan minimal (DILANGGAR):**
  1. `addFloor('b1', 'Sisipan', undefined, 1)` saat ada tangga di `[0, 1]` → salinan menjadi `[0, 2]` (melompati lantai `1`).
  2. `swapFloors('b1', 1, 2)` saat ada tangga di `[0, 1]` → salinan menjadi `[0, 2]` (melompati lantai `1`).
  3. `mergeFloors('b1', [0, 1])` saat ada tangga di `[0, 1]` → menghasilkan 2 poligon tangga dengan `stair` ID sama bertumpuk pada `level = 0`.
  Ketiganya diuji pada `it.fails` di `tests/properties/floorOps.prop.test.ts`.

### 5. Anak tangga teratas selalu `STEP_CLEAR` di bawah puncak pelat atas $\forall k \ge 0$
- **Pernyataan formal:** Untuk setiap tangga pada lantai $L \ge 0$ menuju $L_{\text{above}} > L$ dengan $\text{totalRise} = \text{elevation}(b.\text{id}, L_{\text{above}}) - \text{elevation}(b.\text{id}, L) > 0$, dan untuk setiap faktor terurai $k \ge 0$ ($f = 1 + k(Z_{\text{EXAG}} - 1)$):
  $$\max_{s \in \text{steps}(L)} \text{top}(s, k) = \text{elevation}(b.\text{id}, L_{\text{above}}) \cdot f + \text{SLAB\_H} - \text{STEP\_CLEAR}.$$
- **Status:** **DIBUKTIKAN aljabar** + **DIUJI properti** (`tests/properties/storeys3d.prop.test.ts`, `numRuns: 100`).
- **Bukti aljabar:**
  Pada `src/components/twin3d.ts:18`, $\text{top}(p, k) = p.z_0 \cdot f + p.\text{offTop} + p.\text{fh} \cdot f$.
  1. Untuk pelat lantai tujuan (`kind = 'slab'` di $L_{\text{above}}$), `src/components/storeys3d.ts:94` menetapkan $z_0 = \text{elevation}(b.\text{id}, L_{\text{above}})$, $\text{offTop} = \text{SLAB\_H}$, $\text{fh} = 0$, sehingga $\text{top}_{\text{slab}}(k) = \text{elevation}(b.\text{id}, L_{\text{above}}) \cdot f + \text{SLAB\_H}$.
  2. Untuk anak tangga tertinggi (`i = n - 1`, $t_1 = 1$, $z_{\text{To}} = \text{totalRise}$) di `src/components/storeys3d.ts:51,61,68`, $z_0 = \text{elevation}(b.\text{id}, L)$, $\text{offTop} = \text{SLAB\_H} - \text{STEP\_CLEAR}$, dan $\text{fh} = \text{totalRise} = \text{elevation}(b.\text{id}, L_{\text{above}}) - z_0$. Substitusi menghasilkan:
     $$\text{top}_{\text{step,max}}(k) = z_0 f + (\text{SLAB\_H} - \text{STEP\_CLEAR}) + (\text{elevation}(b.\text{id}, L_{\text{above}}) - z_0) f = \text{top}_{\text{slab}}(k) - \text{STEP\_CLEAR}\quad \forall f.\;\blacksquare$$

### 6. Dinding 3D tidak menembus pelat lantai atas $\forall k \ge 0$
- **Pernyataan formal:** Untuk setiap dinding pada level $L < n-1$ dengan $\text{floorH}(b.\text{id}, L) = h$, $\forall k \ge 0$: $\text{base}_{\text{wall}}(k) < \text{top}_{\text{wall}}(k) < \text{base}_{\text{slab}}(L+1, k)$.
- **Status:** **DIBUKTIKAN aljabar** untuk $h \ge \frac{1.7}{0.7} \approx 2.429\text{ m}$; **DILANGGAR** untuk $h < 2.429\text{ m}$ (padahal `server/validate.ts:39` mengizinkan $h \in (0, 100)$).
- **Bukti aljabar (untuk $h \ge 2.429\text{ m}$):**
  Di `src/components/storeys3d.ts:11,78`, $\text{WALL\_MIN\_FH} = 0.3 + 0.9 + 0.5 = 1.7$, $\text{fh} = \max(0.7 h, 1.7)$. Saat $h \ge 1.7 / 0.7$, $\text{fh} = 0.7 h$, sehingga dengan $f = \text{explodeFactor}(k) \ge 1$:
  - $\text{top}_{\text{wall}}(k) - \text{base}_{\text{wall}}(k) = 0.7 h f - 1.2 \ge 1.7(1) - 1.2 = 0.5 > 0$.
  - $\text{base}_{\text{slab}}(L+1, k) - \text{top}_{\text{wall}}(k) = (z_0 + h)f - (z_0 f - 0.9 + 0.7 h f) = 0.3 h f + 0.9 > 0$. $\blacksquare$
- **Contoh balasan minimal (DILANGGAR):** `floorH = 1.0 m`, $k = 1$ ($f = 2$): $\text{fh} = 1.7$, maka $\text{top}_{\text{wall}}(1) = -0.9 + 1.7 \times 2 = 2.5\text{ m} > 2.0\text{ m} = \text{base}_{\text{slab}}(1, 1)$. Diuji pada `it.fails` (`numRuns: 20`) di `tests/properties/storeys3d.prop.test.ts`.

### 7. Simetri, dinding bersama, dan refleksivitas `polysOverlap`
- **Pernyataan formal:** $\forall A, B$ poligon sederhana tak-kosong: (a) $\text{polysOverlap}(A, B) = \text{polysOverlap}(B, A)$; (b) $\text{area}(A \cap B) = 0 \implies \neg\text{polysOverlap}(A, B)$; (c) $\text{area}(A) > 0 \implies \text{polysOverlap}(A, A)$.
- **Status:** (a) **DIUJI properti**; (c) **DILANGGAR** pada poligon konkaf yang `center(bbox)`-nya berada di luar poligon.
- **Uji properti:** `tests/properties/geo.prop.test.ts` (`numRuns: 150`).
- **Contoh balasan minimal (DILANGGAR):** Huruf-U konkaf identik $U = [(0,0),(6,0),(6,6),(4.5,6),(4.5,1.8),(1.5,1.8),(1.5,6),(0,6)]$ (skala meter terhadap origin kampus). Semua titik sudut berada tepat di tepi (`distToRing === 0`), tidak ada sisi yang saling memotong ketat (`cross`), dan `center(U)` jatuh di cekungan luar (`strictIn === false`), sehingga `polysOverlap(U, U) === false`. Diuji pada `it.fails` (`numRuns: 20`) di `tests/properties/geo.prop.test.ts`.

### 8. Konservasi luas `splitPolygon` dan keunikan nama batch `splitRooms`
- **Pernyataan formal:** Jika $\text{pieces} = \text{splitPolygon}(P, a, b) \ne \text{null}$: $|\text{pieces}| \ge 2$, $\forall q \in \text{pieces}: |q| \ge 3 \land \text{areaM2}(q) \ge 0.25$, $\forall i < j: \neg\text{polysOverlap}(q_i, q_j)$, dan $\sum_i \text{areaM2}(q_i) \le \text{areaM2}(P)$. Pada `splitRooms`, setiap bagian baru di satu lantai memiliki nama berbeda.
- **Status:** Geometri `splitPolygon` **DIUJI properti** (`tests/properties/split.prop.test.ts`, `numRuns: 100`); keunikan nama batch **DILANGGAR**.
- **Contoh balasan minimal (DILANGGAR):** `src/dataSplit.ts:38` menginisialisasi `names` ulang di tiap iterasi `cuts`. Memotong dua ruangan bernama sama `'Lab'` dalam satu panggilan `splitRooms([cut1, cut2])` menghasilkan dua ruangan baru yang keduanya bernama `'Lab (2)'`. Diuji pada `it.fails` di `tests/properties/split.prop.test.ts`.

### 9. Coverage WiFi, lubang gedung, `Floor.outline`, dan `buildCoverage3d`
- **Pernyataan formal:**
  1. Setiap sel grid $c$ memenuhi $\text{inBuilding}(c, \text{floorShape}(b, L))$.
  2. `buildCoverage3d(cov, z0)` menghasilkan poligon-poligon tak tumpang-tindih dengan jumlah luas sama persis dengan jumlah luas sel grid (total maupun per `rssiBand`).
  3. `planAps` menurunkan `deadPct` secara monoton ketat per langkah dan menempatkan kandidat di dalam `floorShape(b, L)` serta di luar `stair`/`void`.
- **Status:** Partisi luas `buildCoverage3d` **DIBUKTIKAN aljabar**; lubang, `Floor.outline`, redaman tembok, dan `planAps` **DIUJI properti** (`tests/properties/coverage.prop.test.ts`, `numRuns: 30..80`); `rssiBand` **DIUJI exhaustif** pada 81 nilai integer (`-100..-20`).
- **Bukti aljabar (`buildCoverage3d`):** `buildCoverageGrid` memindai pasangan $(\text{row}, \text{col})$ secara leksikografis menaik dengan lebar tetap $s_x$ dan tinggi tetap $s_y$ di atas sel-sel persegi panjang disjoint $[\text{minX} + c \cdot s_x, \text{minX} + (c+1)s_x] \times [\text{minY} + r \cdot s_y, \text{minY} + (r+1)s_y]$. `buildCoverage3d` hanya menggabung run berurutan $(\text{row}, c_0 \dots c_1)$ yang se-`rssiBand` menjadi satu persegi panjang $[\text{minX} + c_0 s_x, \text{minX} + (c_1+1)s_x] \times [y_0, y_0 + s_y]$. Karena persegi panjang hasil merupakan union tepat blok sel sebaris tanpa celah dan setiap sel masuk tepat satu run, maka persegi panjang hasil saling lepas interior dan $\sum \text{luas} = |\text{cells}| \cdot s_x s_y$ (per pita maupun total). $\blacksquare$

### 10. Ortogonalitas dan keabsahan rute kabel otomatis (`routeOnGrid`)
- **Pernyataan formal:** Untuk $g = \text{cableGrid}(\text{floor})$ dan titik terhubung $(a, b)$: setiap segmen lintasan $[a, \dots \text{via}, b]$ sejajar sumbu $X$ atau $Y$, tanpa simpul kolinear berurutan.
- **Status:** **DIUJI properti** untuk titik di pusat sel (`tests/properties/cableRoute.prop.test.ts`, `numRuns: 80`); **DILANGGAR** untuk titik bebas yang jatuh di baris atau kolom sel yang sama.
- **Contoh balasan minimal (DILANGGAR):** `src/cableRoute.ts:113-116` (`simplifyPath` cabang `pts.length === 2`): pada lantai $10 \times 10\text{ m}$ (`cellM = 0.5`), $a = (2.25, 2.30)$ dan $b = (6.25, 2.20)$ berada pada baris sel sama ($r = 4$), sehingga `mergeCollinear` menyusutkan jalur ke 2 titik lalu `via = []`. Jalur `[a, b]` memiliki kemiringan $\Delta y = 0.10\text{ m}$ (bukan ortogonal). Diuji pada `it.fails` (`numRuns: 10`) di `tests/properties/cableRoute.prop.test.ts`.

### 11. Idempotensi dan determinisme `migrateStairs`
- **Pernyataan formal:** $\forall \text{rooms}, \text{buildings}$: $\text{needsStairMigration}(\text{migrateStairs}(R, B)) = \text{false}$, $\text{migrateStairs}(\text{migrateStairs}(R, B), B) = \text{migrateStairs}(R, B)$, dan permutasi urutan $R$ menghasilkan himpunan entitas identik.
- **Status:** **DIBUKTIKAN aljabar** + **DIUJI properti** (`tests/properties/stairs.prop.test.ts`, `numRuns: 120`).
- **Bukti aljabar:** `migrateStairs` menjalankan `v1 = migrateLegacy` lalu `v2 = migrateV2`. `migrateLegacy` memastikan semua tangga memiliki `stair` dan menghapus seluruh `links`/`toLevel`, sehingga `needsLegacy(v1) === false`. `migrateV2` menghapus seluruh `seq`/`flat` (mengonversi tangga tanpa lajur menjadi `'corridor'`), sehingga `needsV2(v2) === false`. Karena kedua predikat bernilai `false`, panggilan kedua mengembalikan referensi `v2` tanpa perubahan. Seluruh iterasi dalam `migrateLegacy` dan `migrateV2` diurutkan deterministik dengan tie-breaker `id.localeCompare`. $\blacksquare$

### 12. Arah `rev` pada tangga (`stairRun`, `stairParts`, `stairSteps`)
- **Pernyataan formal:** $\forall \text{ring}, \text{shape} \in \{\text{'straight'},\text{'landing'},\text{'u'}\}, \text{axis} \in \{\text{false},\text{true}\}$: `rev = true` menukar `bottom` dan `top` pada `stairRun` serta membalik urutan titik pada `stairParts` dan arah panah pada `stairSteps`.
- **Status:** **DIUJI exhaustif** terhadap seluruh 12 kombinasi domain diskret (`3 shape × 2 axis × 2 rev`) pada 120 persegi panjang terputar acak (`tests/properties/stairs.prop.test.ts`).

### 13. Keunikan ID, `freeIp`, dan penomoran otomatis
- **Pernyataan formal:**
  - `freeIp(used, level)` menghasilkan IPv4 valid yang belum ada di `used` (selama $< 244$ alamat dipakai di subnet tersebut) dan menambahkannya ke `used`.
  - `readingOrder` selalu permutasi ID input dan deterministik; `duplicates(plan, [])` kosong bila `step !== 0` dengan token angka.
- **Status:** `freeIp` dan `autoNumber` **DIUJI properti** (`tests/properties/floorOps.prop.test.ts` `numRuns: 150`, `tests/properties/autoNumber.prop.test.ts` `numRuns: 150`). Catatan: `newId()`, `newStairId()`, dan ID link/door masih memakai acak 3–4 digit base36 tanpa cek bentrok terhadap kunci yang ada (risiko kolisi probabilistik jika dipanggil berulang pada milidetik sama).

### 14. Undo / Redo CRDT satu klien
- **Pernyataan formal:** Pada satu klien tanpa konflik jarak jauh, dengan `undoManager.stopCapturing()` sebelum edit $E$: $\text{snap}(\text{undo}(E(S))) = \text{snap}(S)$ dan $\text{snap}(\text{redo}(\text{undo}(E(S)))) = \text{snap}(E(S))$.
- **Status:** **DIUJI properti** (`tests/properties/floorOps.prop.test.ts`, `numRuns: 40`).

### 15. Model status live tunggal, `floorTier`, dan topologi
- **Pernyataan formal:**
  - `effStatus(d, live) ∈ {'up', 'down', 'none'}`; `d.sim === true => effStatus === d.status`; `c = countStatus` memenuhi `c.up + c.down + c.none === c.total` dan `c.monitored === c.up + c.down`; `c.monitored === 0 => buildingHealth(c) === 'unknown'`.
  - `classifyTopology` invarian terhadap permutasi array `nodes` dan `edges`.
  - Setiap bridge pada `findSpof(g).links` tidak punya sisi paralel dan penghapusannya menambah jumlah komponen terhubung tepat 1.
- **Status:** `effStatus`/`countStatus`/`buildingHealth` **DIBUKTIKAN aljabar** langsung dari definisi di `src/live.ts:76-88` + **DIUJI properti**; `floorTier` **DIUJI exhaustif** pada seluruh $3 \times 2 \times 6 \times 6 = 216$ kombinasi `(mode, activeBuilding, level, curLevel)`; `classifyTopology`, `patternHealth`, `findSpof`, `impactOf` **DIUJI properti** (`tests/properties/twin3d.prop.test.ts`, `numRuns: 120`).

### 16. Perlindungan ruangan `locked`
- **Pernyataan formal:** Ruangan dengan `locked: true` tidak termutasi nama, geometri, atau terhapus oleh `updateRoom`, `renameMany`, `setPts`, `removeItems`, `mergeRooms`, dan `splitRooms`.
- **Status:** **DIUJI properti** (`tests/properties/floorOps.prop.test.ts` `numRuns: 40`, `tests/properties/split.prop.test.ts` `numRuns: 100`). Catatan: operasi tingkat gedung/lantai (`setOutline`, `swapFloors`, `mergeFloors`, `removeFloor`) sengaja tetap dapat memindah/mengubah level/menghapus ruangan terkunci.

### 17. Keamanan dan keselamatan tipe validator server
- **Pernyataan formal:** `makeWhoOf(conns)(origin)` bernilai `null` iff `origin ∈ {SERVER, RESTORE}`; selain itu selalu objek `Who` dan untuk origin tak dikenal selalu `UNKNOWN` (`role: 'viewer'`). Mutasi oleh `'viewer'`, mutasi log non-append, root tak dikenal, dan penghapusan berantai tak lengkap dikembalikan.
- **Status:** `makeWhoOf` **DIBUKTIKAN aljabar** dari `server/validate.ts:106-107` (ekspresi kondisional tertutup tanpa cabang jatuh ke `null` selain `SERVER`/`RESTORE`); `checkEntity` & `attachValidator` **DIUJI properti** (`tests/properties/validate.prop.test.ts`, `numRuns: 50..100`), dengan celah relasi level & lantai tercatat di Invarian #1 & #2.

### 18. Kapasitas port (`portUsage`, `portKey`, `portConflict`) & urutan `findIssues`
- **Pernyataan formal:**
  - `portKey(portKey(s)) === portKey(s)` (idempoten); `portConflict(xs)` `true` iff ada 2 elemen ber-`portKey` sama.
  - Link `kind: 'wireless'` tidak mengubah `portUsage`; `used >= loose >= 0`; bila `total !== null`, `free = max(0, total - used)` dan `over = (used > total)`.
  - `findIssues` menempatkan seluruh `'err'` sebelum `'warn'`.
- **Status:** **DIBUKTIKAN aljabar** (`portKey` dan `portUsage` langsung dari `src/links.ts:57-59` & `src/ports.ts:9-20`) + **DIUJI properti** (`tests/properties/checks.prop.test.ts`, `numRuns: 150`).
