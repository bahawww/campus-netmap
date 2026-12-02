# Invarian Implisit `campus-netmap` (`feat/v4-twin`, HEAD `a7de3ae`)

> **Prinsip kejujuran verifikasi:** Pengujian berbasis properti (`fast-check`) adalah pencarian contoh balasan terarah (falsifikasi statistik), **bukan** bukti formal. Hanya invarian dengan **bukti aljabar lengkap** (ditulis di dokumen ini) yang berstatus **DIBUKTIKAN**. Untuk domain diskret kecil dipakai pemeriksaan exhaustif (*small-scope*). Status **DIPERBAIKI** berarti contoh balasan yang dulu tercatat sebagai `it.fails` sudah diperbaiki dan kini diuji sebagai tes `REGRESI: ...` (atau tes biasa), tanpa bukti formal.

Dokumen ini diperbarui setelah perbaikan dari commit `958fda9` sampai `01c00dc`. Sebelumnya setiap contoh balasan berstatus `it.fails`; sekarang tidak ada lagi `it.fails` di `tests/properties/`.

---

## Ringkasan Status

| # | Invarian | Modul | Status |
|---|---|---|---|
| 1 | Level lantai unik & kontigu `0..n-1` | `src/dataStore.ts`, `src/dataFloor.ts`, `server/validate.ts` | **DIPERBAIKI + DIUJI properti** (`958fda9`, `4f34270`). Batasan: revert validator per-entitas (lihat Batasan) |
| 2 | Referensi `building`, `level`, `room`, `a`/`b` selalu valid | `server/validate.ts` | **DIPERBAIKI + DIUJI properti** termasuk ujung kabel `a`/`b` dan `a ≠ b` di server |
| 3 | `Floor.outline` di dalam `building.outline` & memuat isi lantainya | `src/dataStore.ts`, `src/dataFloor.ts`, `src/geo.ts`, `server/validate.ts` | **DIPERBAIKI + DIUJI properti** (`09b4a89`, `958fda9`, `4f34270`) |
| 4 | Salinan tangga per lantai berjejak sama, `SHARED` identik, tidak melompati lantai | `src/stairs.ts`, `src/dataStairs.ts`, `src/dataStore.ts` | **DIPERBAIKI + DIUJI properti** (`958fda9`); `syncStairs` **DIUJI properti** |
| 5 | Anak tangga teratas selalu `STEP_CLEAR` di bawah puncak pelat atas $\forall k$ | `src/components/storeys3d.ts`, `src/components/twin3d.ts` | **DIBUKTIKAN aljabar** + **DIUJI properti** |
| 6 | Dinding 3D tidak menembus pelat lantai atas $\forall k$, $\forall H > 0$ | `src/components/storeys3d.ts`, `src/components/twin3d.ts` | **DIBUKTIKAN aljabar** (rumus `01c00dc`) + **DIUJI properti** (`REGRESI`, `floorH < 2.43 m`) |
| 7 | Simetri, dinding bersama, & refleksivitas `polysOverlap` | `src/geo.ts`, `src/checks.ts` | (a) **DIUJI properti**; (c) **DIPERBAIKI + DIUJI properti** (`8153748`) |
| 8 | Konservasi luas `splitPolygon` & non-overlap antar potongan; nama batch unik | `src/split.ts`, `src/dataSplit.ts` | **DIPERBAIKI + DIUJI properti** (`8153748` duri nol-luas, `09b4a89` nama unik) |
| 9 | Sel coverage & AP planner menghormati lubang & `Floor.outline`; partisi `buildCoverage3d` utuh | `src/coverage.ts`, `src/apPlanner.ts` | **DIBUKTIKAN aljabar** (partisi 3D) + **DIUJI properti** + **DIUJI exhaustif** (`rssiBand`) |
| 10 | `routeOnGrid` ortogonal, bebas `void`/`holes`, tanpa simpul kolinear berurutan | `src/cableRoute.ts` | **DIPERBAIKI + DIUJI properti** (`8153748`; kasus titik bebas di baris sel sama kini tes biasa) |
| 11 | `migrateStairs` idempoten & deterministik | `src/stairs.ts` | **DIBUKTIKAN aljabar** + **DIUJI properti** |
| 12 | `rev` membalik arah `stairRun`, `stairParts`, & panah tangga | `src/stairs.ts`, `src/geo.ts` | **DIUJI exhaustif** (`shape × axis × rev`) + **DIUJI properti** |
| 13 | Keunikan ID, `freeIp`, & nama penomoran otomatis | `src/dataUtil.ts`, `src/autoNumber.ts`, `src/dataStore.ts` | **DIUJI properti** (`freeIp`, `autoNumber`); ID entitas **DIPERBAIKI + DIBUKTIKAN** per sesi (`uid`), antar-klien probabilistik 2⁻⁴¹ |
| 14 | Undo/Redo CRDT satu klien kembali ke snapshot semula | `src/collab.ts`, `src/dataStore.ts` | **DIUJI properti** |
| 15 | Status live tunggal `up \| down \| none` & pembagian `floorTier` | `src/live.ts`, `src/components/twin3d.ts`, `src/topology/classify.ts` | **DIBUKTIKAN aljabar** + **DIUJI exhaustif** (`floorTier`, 216 kasus) + **DIUJI properti** |
| 16 | Ruangan `locked` kebal terhadap aksi edit ruangan | `src/dataStore.ts`, `src/split.ts` | **DIUJI properti** (aksi ruangan). Operasi gedung/lantai **sengaja** tetap dapat mengubah ruangan terkunci (lihat Rincian) |
| 17 | Keamanan server validator: `makeWhoOf` fail-closed, peran `viewer` ditolak, log append-only | `server/validate.ts` | **DIBUKTIKAN aljabar** (`makeWhoOf`) + **DIUJI properti** (`attachValidator`). Batasan: revert per-entitas |
| 18 | Konsistensi port & urutan isu (`findIssues`) | `src/ports.ts`, `src/links.ts`, `src/checks.ts` | **DIBUKTIKAN aljabar** (`portKey`, `portUsage`) + **DIUJI properti** |
| 19 | Bentuk lantai sederhana (tanpa sisi bersilang) dan di dalam denah gedung (`ringInRing`) | `src/dataFloor.ts`, `src/geo.ts` | **DIPERBAIKI + DIUJI properti** (`4f34270`, `09b4a89`). Bukti tertulis bersyarat (lihat Rincian) |
| 20 | Isi lantai (ruangan & perangkat) di dalam `floorShape`; `addFloor(shapeFrom)` menyalin bentuk tanpa memindahkan isi keluar | `src/dataFloor.ts`, `src/dataStore.ts` | **DIPERBAIKI + DIUJI properti** (`958fda9`) |
| 21 | Void = lubang pelat tanpa dinding (`storeys3d`) | `src/components/storeys3d.ts` | **DIBUKTIKAN dari definisi kode** (filter dinding hanya `room`/`corridor`) + tes unit `tests/storeys3d.test.ts` (`01c00dc`) |
| 22 | Skala perangkat 3D dibatasi: skala ≥ 1, ukuran tampil ≤ 2.4 m bila perangkat < 2.4 m | `src/components/twin3dGeom.ts` | **DIBUKTIKAN aljabar** dari `deviceScale` (lihat Rincian) |

---

## Rincian Invarian

### 1. Level lantai unik dan kontigu `0..n-1`
- **Pernyataan formal:** Untuk setiap gedung $b$, $\text{levels}(b) = [f.\text{level} \mid f \in b.\text{floors}]$ memenuhi $|\text{levels}(b)| = n \ge 1$ dan himpunan terurutnya tepat sama dengan $\{0, 1, \dots, n-1\}$.
- **Status:** **DIPERBAIKI + DIUJI properti.**
- **Perbaikan:**
  - `958fda9` menjaga level saat sisip, tukar, gabung, dan hapus lantai (`src/dataStore.ts`, `src/dataStairs.ts`, `src/dataFloor.ts`, `server/validate.ts`).
  - `4f34270` mengizinkan entitas lama berlevel yatim diedit di tempat (escape hatch).
- **Uji:** `tests/properties/validate.prop.test.ts:177` (`REGRESI: checkEntity ... floors[].level duplikat atau melompat`); `tests/properties/floorOps.prop.test.ts:348` (`REGRESI: removeFloor harus menjaga minimal 1 lantai`).
- **Contoh balasan yang dulu gagal (kini diperbaiki):**
  1. `removeFloor` pada gedung satu lantai menghasilkan `floors = []`. Kini ditolak; tes `floorOps.prop.test.ts:348`.
  2. `checkEntity` menerima `floors` duplikat `level: 0` atau lompatan `0 → 5`. Kini ditolak; tes `validate.prop.test.ts:177`.

### 2. Referensi entitas (`building`, `level`, `room`) selalu valid
- **Pernyataan formal:**
  - $\forall r \in \text{rooms} \cup \text{devices} \cup \text{doors}: \exists b \in \text{buildings}: b.\text{id} = r.\text{building} \land r.\text{level} \in \{f.\text{level} \mid f \in b.\text{floors}\}$.
  - $\forall d \in \text{doors}: \exists r \in \text{rooms}: r.\text{id} = d.\text{room}$.
  - $\forall l \in \text{links}: \exists d_a, d_b \in \text{devices}: d_a.\text{id} = l.a \land d_b.\text{id} = l.b$ (**belum diuji ulang**).
- **Status:** **DIPERBAIKI + DIUJI properti** untuk `building`, `level`, `room`, dan ujung kabel `a`/`b`. Server kini juga menolak kabel ke perangkat itu sendiri (`a = b`), yang sebelumnya hanya dicegah di klien. Properti `tests/properties/validate.prop.test.ts`: kabel diterima ⇔ kedua ujung ada ∧ `a ≠ b` (dicek pada semua 4×4×3 kombinasi ujung/jenis). Data live alpha & beta: 0 kabel ke diri sendiri dari 26. Belum diberlakukan di server: pasangan kabel ganda (klien menolak; cek server butuh pindai semua kabel).
- **Perbaikan:** `958fda9` (`server/validate.ts`) dan `4f34270`.
- **Uji:** `tests/properties/validate.prop.test.ts:161` (`REGRESI: checkEntity harus menolak ruangan/perangkat/pintu di level lantai yang tidak ada di building.floors`); `tests/properties/validate.prop.test.ts:187` (`REGRESI: attachValidator harus menolak penghapusan lantai ... saat ruangan/perangkat di lantai itu masih ada`).
- **Contoh balasan yang dulu gagal (kini diperbaiki):**
  1. `device` dengan `level = 1` pada gedung tanpa lantai 1 lolos `checkEntity`. Kini ditolak (`validate.prop.test.ts:161`).
  2. Penghapusan lantai 1 yang masih dipakai `r2` lolos `attachValidator`. Kini ditolak lewat `removedFloorInUse` (`server/validate.ts:98`) dan tes `validate.prop.test.ts:187`.

### 3. `Floor.outline` di dalam `building.outline` dan memuat seluruh isi lantai
- **Pernyataan formal:** $\forall b \in \text{buildings}, \forall f \in b.\text{floors}$: jika `f.outline` ada, maka $\text{poly}(f.\text{outline}) \subseteq \text{poly}(b.\text{outline})$, dan $\forall e \in (\text{rooms} \cup \text{devices})$ pada $(b.\text{id}, f.\text{level})$, $e$ memenuhi `fitsBuilding`/`inBuilding` terhadap `floorShape(b, f.level)`.
- **Status:** **DIPERBAIKI + DIUJI properti** untuk tiga contoh balasan di bawah.
- **Perbaikan:**
  - `8fc4cd0` dan `f3fb95a` menambah bentuk lantai di editor, termasuk mode dan cek; `f3fb95a` mencegah bentuk yang diseret menjadi target snap dirinya sendiri.
  - `09b4a89` mencegah bentuk lantai memotong takik gedung cekung (`setFloorOutline`, `src/geo.ts`).
  - `4f34270` menolak bentuk lantai bersilang (bowtie).
  - `958fda9` memperbaiki `mergeBuildings` dan `addFloor(shapeFrom)` (`src/dataStore.ts`, `src/dataFloor.ts`).
- **Uji:** `tests/properties/floorOps.prop.test.ts:424` (`REGRESI: setFloorOutline ... sisinya keluar dari denah gedung`), `:447` (`REGRESI: addFloor(copyLevel, shapeFrom) ...`), `:358` (`REGRESI: mergeBuildings ...`); `tests/properties/geo.prop.test.ts` (`numRuns: 150`).
- **Contoh balasan yang dulu gagal (kini diperbaiki):**
  1. `setFloorOutline` pada gedung bentuk-L menerima segitiga yang sisi miringnya keluar dari denah (titik tengah sisi `P(13,13)`). Kini ditolak (`floorOps.prop.test.ts:424`).
  2. `addFloor(copyLevel, shapeFrom)` menyalin ruangan keluar dari `Floor.outline` lantai baru. Kini dijaga oleh uji (`floorOps.prop.test.ts:447`).
  3. `mergeBuildings` memindahkan ruangan keluar dari `floorShape` lantai hasil. Kini dijaga (`floorOps.prop.test.ts:358`).

### 4. Konsistensi salinan tangga per lantai
- **Pernyataan formal:** Untuk setiap `sid` di `stairIndex(rooms)`: semua salinan $f \in \text{segs}(\text{sid})$ memiliki `geometry` serta properti `SHARED` (`shape`, `ramp`, `axis`, `rev`, `name`, `locked`, `color`) identik; setiap lantai di rentang $[\min L, \max L]$ tepat muncul satu kali tanpa melompati lantai dan tanpa duplikasi.
- **Status:** `syncStairs` & `stairInfo` **DIUJI properti** (`tests/properties/stairs.prop.test.ts`, `numRuns: 120`). Tiga operasi lantai **DIPERBAIKI + DIUJI properti** (`958fda9`, `src/dataStairs.ts` +40 baris).
- **Uji:** `tests/properties/floorOps.prop.test.ts:308` (`REGRESI: addFloor(at) ... melompati lantai sisipan`), `:322` (`REGRESI: swapFloors ...`), `:336` (`REGRESI: mergeFloors ...`).
- **Contoh balasan yang dulu gagal (kini diperbaiki):** `addFloor(at)`, `swapFloors`, dan `mergeFloors` pada gedung ber-tangga. Ketiganya kini menjaga salinan tangga di rentang lantai yang benar.
- **Catatan:** `fixStairs` mengisi celah tangga di seluruh gedung pada tiap operasi lantai. Ini disengaja (lihat Batasan).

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
- **Pernyataan formal:** $\forall A, B$ poligon sederhana tak-kosong: (a) $\text{polysOverlap}(A, B) = \text{polysOverlap}(B, A)$; (b) $\text{area}(A \cap B) = 0 \implies \neg\text{polysOverlap}(A, B)$; (c) $\text{area}(A) > 0 \implies \text{polysOverlap}(A, A)$.
- **Status:** (a) **DIUJI properti**. (c) **DIPERBAIKI + DIUJI properti** (`8153748`, `src/geo.ts` +14 baris). Perbaikan mencakup kasus poligon konkaf berimpit yang sebelumnya salah dinyatakan tidak tumpang-tindih.
- **Uji:** `tests/properties/geo.prop.test.ts` (`numRuns: 150`). Kasus huruf-U (`it.fails` dulu) kini tes biasa: `polysOverlap(U, U) harus true untuk poligon huruf-U konkaf identik`.
- **Contoh balasan yang dulu gagal (kini diperbaiki):** Huruf-U konkaf $U = [(0,0),(6,0),(6,6),(4.5,6),(4.5,1.8),(1.5,1.8),(1.5,6),(0,6)]$ dulu menghasilkan `polysOverlap(U, U) === false`.

### 8. Konservasi luas `splitPolygon` dan keunikan nama batch `splitRooms`
- **Pernyataan formal:** Jika $\text{pieces} = \text{splitPolygon}(P, a, b) \ne \text{null}$: $|\text{pieces}| \ge 2$, $\forall q \in \text{pieces}: |q| \ge 3 \land \text{areaM2}(q) \ge 0.25$, $\forall i < j: \neg\text{polysOverlap}(q_i, q_j)$, dan $\sum_i \text{areaM2}(q_i) \le \text{areaM2}(P)$. Pada `splitRooms`, setiap bagian baru di satu lantai memiliki nama berbeda.
- **Status:** **DIPERBAIKI + DIUJI properti**. Geometri: `8153748` (`src/split.ts`) menghilangkan duri nol-luas. Nama batch: `09b4a89` (`src/dataSplit.ts`) membuat nama unik per batch.
- **Uji:** `tests/properties/split.prop.test.ts:142` (`REGRESI: memotong dua ruangan bernama sama dalam satu batch harus menghasilkan nama unik`); `tests/properties/split.prop.test.ts` (`numRuns: 100`).
- **Contoh balasan yang dulu gagal (kini diperbaiki):** `splitRooms([cut1, cut2])` dengan dua ruangan `'Lab'` menghasilkan dua `'Lab (2)'`. Kini nama unik.

### 9. Coverage WiFi, lubang gedung, `Floor.outline`, dan `buildCoverage3d`
- **Pernyataan formal:**
  1. Setiap sel grid $c$ memenuhi $\text{inBuilding}(c, \text{floorShape}(b, L))$.
  2. `buildCoverage3d(cov, z0)` menghasilkan poligon tak tumpang-tindih dengan jumlah luas sama persis dengan jumlah luas sel grid (total maupun per `rssiBand`).
  3. `planAps` menurunkan `deadPct` secara monoton ketat per langkah dan menempatkan kandidat di dalam `floorShape(b, L)` serta di luar `stair`/`void`.
- **Status:** Partisi luas `buildCoverage3d` **DIBUKTIKAN aljabar**; lubang, `Floor.outline`, redaman tembok, dan `planAps` **DIUJI properti** (`tests/properties/coverage.prop.test.ts`, `numRuns: 30..80`); `rssiBand` **DIUJI exhaustif** pada 81 nilai integer (`-100..-20`).
- **Bukti aljabar (`buildCoverage3d`):** `buildCoverageGrid` memindai pasangan $(\text{row}, \text{col})$ secara leksikografis dengan sel persegi panjang disjoint $[\text{minX} + c s_x, \text{minX} + (c+1)s_x] \times [\text{minY} + r s_y, \text{minY} + (r+1)s_y]$. `buildCoverage3d` hanya menggabung run berurutan se-`rssiBand` menjadi satu persegi panjang. Karena setiap sel masuk tepat satu run, dan hasil gabungan adalah blok sel sebaris tanpa celah, persegi panjang hasil saling lepas interior dan $\sum \text{luas} = |\text{cells}| \cdot s_x s_y$ (total maupun per pita). $\blacksquare$

### 10. Ortogonalitas dan keabsahan rute kabel otomatis (`routeOnGrid`)
- **Pernyataan formal:** Untuk $g = \text{cableGrid}(\text{floor})$ dan titik terhubung $(a, b)$: setiap segmen lintasan $[a, \dots \text{via}, b]$ sejajar sumbu $X$ atau $Y$, tanpa simpul kolinear berurutan.
- **Status:** **DIPERBAIKI + DIUJI properti** (`8153748`, `src/cableRoute.ts` +6 baris). Kasus titik bebas di baris atau kolom sel yang sama, yang dulu `it.fails`, kini tes biasa (`tests/properties/cableRoute.prop.test.ts:100`). Uji pusat sel tetap ada di `:41`.
- **Contoh balasan yang dulu gagal (kini diperbaiki):** lantai $10 \times 10\text{ m}$, $a = (2.25, 2.30)$, $b = (6.25, 2.20)$ dulu menghasilkan jalur `[a, b]` dengan $\Delta y = 0.10\text{ m}$.

### 11. Idempotensi dan determinisme `migrateStairs`
- **Pernyataan formal:** $\forall \text{rooms}, \text{buildings}$: $\text{needsStairMigration}(\text{migrateStairs}(R, B)) = \text{false}$, $\text{migrateStairs}(\text{migrateStairs}(R, B), B) = \text{migrateStairs}(R, B)$, dan permutasi urutan $R$ menghasilkan himpunan entitas identik.
- **Status:** **DIBUKTIKAN aljabar** + **DIUJI properti** (`tests/properties/stairs.prop.test.ts`, `numRuns: 120`).
- **Bukti aljabar:** `migrateStairs` menjalankan `v1 = migrateLegacy` lalu `v2 = migrateV2`. `migrateLegacy` memastikan semua tangga memiliki `stair` dan menghapus `links`/`toLevel`, sehingga `needsLegacy(v1) === false`. `migrateV2` menghapus `seq`/`flat`, sehingga `needsV2(v2) === false`. Karena kedua predikat `false`, panggilan kedua mengembalikan `v2` tanpa perubahan. Iterasi diurutkan deterministik dengan tie-breaker `id.localeCompare`. $\blacksquare$

### 12. Arah `rev` pada tangga (`stairRun`, `stairParts`, `stairSteps`)
- **Pernyataan formal:** $\forall \text{ring}, \text{shape} \in \{\text{'straight'},\text{'landing'},\text{'u'}\}, \text{axis} \in \{\text{false},\text{true}\}$: `rev = true` menukar `bottom` dan `top` pada `stairRun` serta membalik urutan titik pada `stairParts` dan arah panah pada `stairSteps`.
- **Status:** **DIUJI exhaustif** terhadap 12 kombinasi domain diskret (`3 shape × 2 axis × 2 rev`) pada 120 persegi panjang terputar acak (`tests/properties/stairs.prop.test.ts`).

### 13. Keunikan ID, `freeIp`, dan penomoran otomatis
- **Pernyataan formal:**
  - `freeIp(used, level)` menghasilkan IPv4 valid yang belum ada di `used` (selama $< 244$ alamat dipakai di subnet tersebut) dan menambahkannya ke `used`.
  - `readingOrder` selalu permutasi ID input dan deterministik.
- **Status:** `freeIp` dan `autoNumber` **DIUJI properti** (`tests/properties/floorOps.prop.test.ts` `numRuns: 150`, `tests/properties/autoNumber.prop.test.ts` `numRuns: 150`). **ID entitas DIPERBAIKI + DIBUKTIKAN (dalam satu sesi) + DIUJI properti** (`src/uid.ts`, `tests/properties/uid.prop.test.ts`). Semua pembuat ID (`newId`, `newStairId`, `deviceId`, ID kabel `l-`, perangkat `d-`, bookmark) memakai `uid(prefix) = prefix-T·S·R`, dengan T = `Date.now()` base36, S = penghitung sesi mod 46656 (3 digit base36, lebar tetap), R = 8 karakter dari `crypto.getRandomValues`.
  - *Bukti (satu klien):* dua panggilan berbeda i < j menghasilkan (T_i, S_i) = (T_j, S_j) hanya bila T_i = T_j dan j − i ≡ 0 (mod 46656), yaitu ≥ 46656 ID dalam satu milidetik. Panjang T tetap selama `Date.now()` < 36⁹ (tahun 5188) dan S berlebar tetap, jadi penggabungan string injektif. ∎
  - *Antar-klien:* probabilistik, R ≈ 41 bit; peluang bentrok untuk dua klien di milidetik dan nilai S yang sama ≈ 2⁻⁴¹.
  - Uji regresi: 50.000 ID dengan `Date.now` dibekukan semuanya unik (implementasi lama: 4 karakter acak, 36⁴ ≈ 1,7 juta ruang → bentrok hampir pasti pada 50.000 tarikan).

### 14. Undo / Redo CRDT satu klien
- **Pernyataan formal:** Pada satu klien tanpa konflik jarak jauh, dengan `undoManager.stopCapturing()` sebelum edit $E$: $\text{snap}(\text{undo}(E(S))) = \text{snap}(S)$ dan $\text{snap}(\text{redo}(\text{undo}(E(S)))) = \text{snap}(E(S))$.
- **Status:** **DIUJI properti** (`tests/properties/floorOps.prop.test.ts`, `numRuns: 40`).

### 15. Model status live tunggal, `floorTier`, dan topologi
- **Pernyataan formal:**
  - `effStatus(d, live) ∈ {'up', 'down', 'none'}`; `d.sim === true => effStatus === d.status`; `c = countStatus` memenuhi `c.up + c.down + c.none === c.total` dan `c.monitored === c.up + c.down`; `c.monitored === 0 => buildingHealth(c) === 'unknown'`.
  - `classifyTopology` invarian terhadap permutasi `nodes` dan `edges`.
  - Setiap bridge pada `findSpof(g).links` tidak punya sisi paralel dan penghapusannya menambah jumlah komponen terhubung tepat 1.
- **Status:** `effStatus`/`countStatus`/`buildingHealth` **DIBUKTIKAN aljabar** langsung dari `src/live.ts:76-88` + **DIUJI properti**. `floorTier` **DIUJI exhaustif** pada $3 \times 2 \times 6 \times 6 = 216$ kombinasi. `classifyTopology`, `patternHealth`, `findSpof`, `impactOf` **DIUJI properti** (`tests/properties/twin3d.prop.test.ts`, `numRuns: 120`).

### 16. Perlindungan ruangan `locked`
- **Pernyataan formal:** Ruangan dengan `locked: true` tidak termutasi nama, geometri, atau terhapus oleh `updateRoom`, `renameMany`, `setPts`, `removeItems`, `mergeRooms`, dan `splitRooms`.
- **Status:** **DIUJI properti** (`tests/properties/floorOps.prop.test.ts` `numRuns: 40`, `tests/properties/split.prop.test.ts` `numRuns: 100`).
- **Catatan (sengaja, bukan bug yang belum diperbaiki):** operasi tingkat gedung/lantai (`setOutline`, `swapFloors`, `mergeFloors`, `removeFloor`) tetap dapat memindah, mengubah level, atau menghapus ruangan terkunci.

### 17. Keamanan dan keselamatan tipe validator server
- **Pernyataan formal:** `makeWhoOf(conns)(origin)` bernilai `null` iff `origin ∈ {SERVER, RESTORE}`; selain itu selalu objek `Who`, dan origin tak dikenal selalu `UNKNOWN` (`role: 'viewer'`). Mutasi oleh `'viewer'`, mutasi log non-append, root tak dikenal, dan penghapusan berantai tak lengkap ditolak.
- **Status:** `makeWhoOf` **DIBUKTIKAN aljabar** dari `server/validate.ts:106-107`. `checkEntity` & `attachValidator` **DIUJI properti** (`tests/properties/validate.prop.test.ts`, `numRuns: 50..100`), dengan celah revert per-entitas tercatat di Batasan.

### 18. Kapasitas port (`portUsage`, `portKey`, `portConflict`) & urutan `findIssues`
- **Pernyataan formal:**
  - `portKey(portKey(s)) === portKey(s)` (idempoten); `portConflict(xs)` `true` iff ada 2 elemen ber-`portKey` sama.
  - Link `kind: 'wireless'` tidak mengubah `portUsage`; `used >= loose >= 0`; bila `total !== null`, `free = max(0, total - used)` dan `over = (used > total)`.
  - `findIssues` menempatkan seluruh `'err'` sebelum `'warn'`.
- **Status:** **DIBUKTIKAN aljabar** (`portKey` dan `portUsage` dari `src/links.ts:57-59` & `src/ports.ts:9-20`) + **DIUJI properti** (`tests/properties/checks.prop.test.ts`, `numRuns: 150`).

### 19. Bentuk lantai sederhana dan di dalam denah gedung
- **Pernyataan formal:** Untuk setiap `Floor.outline` $P$ pada gedung $B$: (a) $P$ adalah poligon sederhana (tidak ada dua sisi non-bertetangga yang bersilang, dan tidak ada sisi yang bersilang dengan sisi lain); (b) $P \subseteq B.\text{outline}$, diperiksa `ringInRing(P, B.outline)`.
- **Status:** **DIPERBAIKI + DIUJI properti**: `4f34270` menolak bentuk bersilang (`src/dataFloor.ts:30` `floorOutlineError`, `src/geo.ts` +2 baris), `09b4a89` menjaga takik cekung (`src/geo.ts:132` `ringInRing`).
- **Bukti tertulis (bersyarat):** `ringInRing(inner, outer)` memeriksa tiga hal: titik sudut dan titik tengah tiap sisi `inner` berada di `outer` (`inRing`), dan tidak ada sisi `inner` yang berpotongan dengan sisi `outer` (`cross`). Untuk poligon sederhana, jika kurva batas `inner` seluruhnya di dalam `outer` (yang simply connected), maka interior `inner` ikut di dalam `outer`. Kasus **kontak** (sisi kolinear atau titik sudut tepat di batas) tidak dibuktikan secara formal dan hanya diuji properti. Karena itu status tetap **DIUJI properti**, bukan **DIBUKTIKAN**.

### 20. Isi lantai di dalam `floorShape`; salin bentuk saat `addFloor(shapeFrom)`
- **Pernyataan formal:** Untuk setiap lantai $(b, L)$, setiap ruangan dan perangkat dengan `level = L` memenuhi `fitsBuilding`/`inBuilding` terhadap `floorShape(b, L)`. `addFloor(b, name, copyLevel, at, shapeFrom)` menyalin `Floor.outline` dari `shapeFrom` ke lantai baru; ruangan yang disalin tidak keluar dari bentuk itu.
- **Status:** **DIPERBAIKI + DIUJI properti** (`958fda9`, `src/dataFloor.ts:24-25` memfilter isi yang tidak cocok bentuk). Uji `tests/properties/floorOps.prop.test.ts:447`.

### 21. Void = lubang pelat tanpa dinding (`storeys3d`)
- **Pernyataan formal:** Untuk setiap `void` pada lantai $L$ gedung $b$: poligon `void` menjadi lubang pada pelat $(b, L)$ (`kind: 'slab'`), dan tidak ada dinding yang dibuat darinya.
- **Status:** **DIBUKTIKAN dari definisi kode**: `storeys3d.ts:81,95` menambah `void` sebagai lubang pelat; `storeys3d.ts:79` hanya memilih `kind === 'room' || 'corridor'` untuk dinding, sehingga `void` tidak memperoleh dinding. Ada tes unit di `tests/storeys3d.test.ts` (perubahan `01c00dc`). Tidak ada uji properti.

### 22. Skala perangkat 3D dibatasi
- **Rumus** (`src/components/twin3dGeom.ts:86-91`): $\text{dim} = \max(w, d, h)$, $s = \min\left(\max\left(1, \frac{16}{\text{dim}\cdot\text{pxPerM}}\right), \max\left(1, \frac{2.4}{\text{dim}}\right)\right)$, dengan `DEV_MIN_PX = 16`, `DEV_MAX_M = 2.4`.
- **Status:** **DIBUKTIKAN aljabar** dari rumus tertutup:
  1. $s \ge 1$: perangkat tidak pernah diperkecil di bawah ukuran nyata.
  2. Jika $\text{dim} < 2.4\text{ m}$: $\text{dim} \cdot s \le 2.4\text{ m}$, jadi ukuran tampil dibatasi 2.4 m.
  3. Jika $\text{dim} \ge 2.4\text{ m}$: $s = 1$ (ukuran nyata).
  4. Ukuran tampil dalam piksel $\ge 16$ kecuali batas 2.4 m mengikat lebih dulu; itu terjadi hanya bila $\text{pxPerM} < 16 / 2.4 \approx 6.67$ (zoom sangat jauh).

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

Uji di `tests/regress.test.ts` (tahap 1), `tests/regress2.test.ts` (statis/murni) dan `tests/render.test.tsx` (komponen; `// @vitest-environment happy-dom` + `@testing-library/react`, uji node lain tidak tersentuh). Status: **TERUJI** = gagal pada perilaku sebelum perbaikan (perbaikan dibalik sementara, uji merah), lalu hijau. Satu-satunya perubahan kode produksi: `roomsHere`/`devicesHere` diekspor di `src/editorStore.ts` (commit `7b6d8bb`, sudah ada di sejarah).

| Commit | Uji | Status |
|---|---|---|
| `17a076e` | `localFrame` = proyeksi Mercator (properti, 100 run) | TERUJI |
| `7b6d8bb` | `roomsHere`/`devicesHere` hanya lantai aktif | `roomsHere`/`devicesHere` diuji di sini; bagian Void/bayangan lantai bawah diuji di `regress2.test.ts` (lihat tahap 2) |
| `13a280c` | tombol Urungkan toast tak membatalkan edit lain | TERUJI |
| `081475f` | salinan lantai selisih cm = satu tangga lurus (properti); lajur berdampingan tetap U | TERUJI |
| `81d712c` | nudge tidak menggeser perangkat dalam ruangan dua kali; `importAll` normalisasi sudah dicakup `floorOps.prop.test.ts` | TERUJI |
| `81d712c` | crash Origin `/collab` (`vite.config.ts`) dan penjaga gedung kosong (`App.tsx`, JSX) | **tidak diuji** (server dev / JSX tanpa setup render) |
| `b8fd241` | `{!!a.suppressed && ...}` di `AlarmDetail` (tidak diekspor, JSX) | TERUJI di `render.test.tsx` (tahap 2) |
| `12cdf63` | putar peta 90° ada di `useMemo` dalam `MapPanel.tsx` | TERUJI di `render.test.tsx` lewat `campusBearing` (tahap 2) |
| `ba29861` | `refreshMetrics` coba lagi tiap 5 dtk, satu timer, berhenti saat sukses | TERUJI |
| `b9bee66` | `straightenLink` (karakterisasi; commit ini memperkenalkan fiturnya, tak ada perilaku lama untuk dibandingkan) | Karakterisasi |
| `b9bee66` | sisanya (`cableSnap`, `wallSnap`, tautan tangga `links`) | **tidak diuji**; model `links` tangga sudah digantikan migrasi v2 |

### Tahap 2 (`test/regress-2`)

Dependensi dev baru, versi dipin: `happy-dom@21.0.4`, `@testing-library/react@16.3.2`, `@testing-library/dom@10.4.1`. `vitest.config.ts` kini juga menyertakan `*.test.tsx`. Semua uji di bawah **diverifikasi merah** dengan membalik baris perbaikannya (bukan seluruh commit), lalu hijau.

Perubahan kode produksi (tanpa perubahan perilaku): `campusBearing` diekstrak dan diekspor di `src/pages/MapPanel.tsx`; `voidRingsOf`/`belowRoomsOf` diekstrak ke `src/editorLayers.ts` dan dipanggil dari `MapView.tsx`.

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
