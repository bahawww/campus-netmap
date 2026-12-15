# Pengerasan twin: mode edit peta dan kinerja 3D

Status: rencana, belum ada kode yang diubah. Ditulis 2026-12-03.
Basis: `origin/beta` di `dee737e` (Merge PR #50 `fix/twin-click-pick`). Semua rujukan `berkas:baris` di bawah diambil dari `d3bdf90`. Isi `src/` dan `server/` di `d3bdf90` sama persis dengan `dee737e`; selisih keduanya hanya berkas tes. Jadi nomor baris berlaku untuk `beta`.
Worktree: `/opt/campus-netmap-v4`. Rencana sebelumnya (`.scratch/v4/PLAN.md`) tidak diubah.

## 1. Ringkasan dan tujuan

Dokumen ini menindaklanjuti dua daftar temuan tinjauan: Daftar A (mode edit peta) dan Daftar B (optimasi three.js/3D). Setiap klaim sudah dicek dengan membaca kode. Hasilnya ada di bagian 3. Ada klaim yang benar, ada yang hanya sebagian benar, ada yang salah, dan ada yang tidak bisa dicek tanpa menjalankan aplikasi di GPU asli.

Tujuan pekerjaan ini:
1. Logika "apa yang kena klik" (perangkat, kabel, lantai, gedung) cukup ditulis di satu tempat, diuji, dan konsisten antara klik, seret, dan hover. Ini sekaligus memperbaiki satu bug nyata di mode edit 3D.
2. Area sentuh tetap besar di layar sentuh, walaupun area klik mouse sudah dikecilkan.
3. Biaya hover dan pick kabel di 3D turun.
4. Mulai ada tes interaksi otomatis (klik dan seret) dan tes undo dua pengguna.
5. Masalah data (pemeriksaan denah) terlihat langsung di peta.
6. Semua keputusan yang mengubah tampilan atau perilaku besar diserahkan ke user, lengkap dengan rekomendasi.

Rencana ini tidak menambah fitur di luar Daftar A dan Daftar B. Satu temuan baru dari verifikasi (satu mesh per kabel) hanya dicatat sebagai keputusan terbuka. Temuan itu tidak dijadwalkan.

## 2. Catatan untuk pelaksana (manusia atau agent)

- **Cabang dan PR.** Setiap butir dikerjakan di cabang baru dari `origin/beta`, bukan dari cabang worktree ini. Satu butir menjadi satu PR kecil ke `beta`. Commit dan PR tidak boleh memuat trailer AI (`Co-Authored-By`, "Generated with", dan sejenisnya).
- **Batas lingkungan.** `main` dan prod `:5173` tidak disentuh sampai user meminta. Jangan build di `/opt/campus-netmap`, karena `dist` prod di sana sudah basi. Deploy berurutan: alpha `:5175`, lalu beta `:5174` dengan backup data lebih dulu.
- **Gerbang kualitas.** Gerbang dijalankan lewat Docker Node 22, sama dengan `.github/workflows/ci.yml`. Bagian 10 memuat perintahnya.
- **Knowledge graph.** Graph graphify di `/opt/campus-netmap/graphify-out` dibangun dari `main` dan basi untuk v4. Sebelum memakai `graphify query`, jalankan `graphify update .` di `/opt/campus-netmap-v4`. Setelah mengubah kode, jalankan perintah itu sekali lagi.
- **Glosarium dan ADR.** `/opt/GLOSSARY.md` dan `/opt/docs/adr/` belum ada. Jangan merujuk ke keduanya. Kalau sebuah keputusan di bagian 8 diambil, catat di `docs/` proyek ini atau di deskripsi PR.
- **Data uji.** Tes interaksi (A6) dan pengukuran (F0) tidak boleh menulis ke data alpha, beta, atau prod. Pakai instance sekali pakai, dengan cara yang dijelaskan di A6.

## 3. Hasil verifikasi per butir

Status: **Benar**, **Sebagian** (inti benar tetapi ada detail yang salah atau kurang), **Salah**, **Belum terverifikasi** (perlu data runtime atau GPU asli).

| Butir | Status | Bukti dan koreksi |
|---|---|---|
| A1 MapView besar, prioritas pick tersebar | **Benar**, dengan tambahan | `src/components/MapView.tsx` memang 1421 baris. Ada tiga jalur pick: `onClick` (`:745-837`), `startGrab` (`:853-908`), dan `onMouseMove` (`:1011-1042`). Urutan prioritas ketiganya tidak sama. Daftar perbedaannya ada di bawah tabel. |
| A2 3D belum bisa diedit penuh | **Benar** | `Tool` memang punya 13 jenis (`src/editorStore.ts:14`). Di 3D hanya `select`, `device`, dan `link` yang diizinkan (`src/components/twin3dEdit.ts:8`), dan itu pun hanya di mode ruangan (`:11-13`). Alat lain memaksa tampilan kembali ke 2D dengan pesan "Alat gambar poligon/lantai memakai tampilan 2D" (`MapView.tsx:221-229`). Tabel audit per alat ada di A2. |
| A3 hit-area baru diperkecil | **Benar** | `devices-hit` `circle-radius` 10 (`MapView.tsx:1306`), `links-hit` `line-width` 12 (`:1271`), `CABLE_PICK_PX = 4` (`:106`). Semua nilai lama (16, 22, 8) tercatat di commit `d3bdf90`. Belum ada `pointer: coarse` di mana pun di `src`. Dua tambahan: `CABLE_PICK_PX` menimpa nilai bawaan 8 di `cables3d.ts:451`, dan pick perangkat 3D tidak memakai toleransi piksel. Pick itu memakai kotak model yang dijepit minimal `DEV_MIN_PX = 16` (`twin3dGeom.ts:90,107-110`). |
| A4 pemeriksaan hanya berupa daftar | **Benar** | `findIssues` ada di `src/checks.ts:16`. Hasilnya dihitung dengan jeda 400 ms di `src/components/editor/ctx.ts:54-55` dan hanya dipakai `CheckTab.tsx`. Klik item daftar memanggil `goTo` (`CheckTab.tsx:32`). Di peta belum ada penanda. `Issue` sudah membawa `bid`, `level`, dan `ids` (`checks.ts:11`), jadi cukup untuk menaruh penanda. |
| A5 undo dan kolaborasi | **Sebagian** | Undo memakai `Y.UndoManager` dengan `trackedOrigins: LOCAL` dan `captureTimeout: 500` (`src/collab.ts:30`). Undo satu klien sudah dibuktikan dan diuji (invarian 14 dan 24 di `docs/invariants.md`), tetapi undo dua klien belum pernah diuji. Klaim tentang "batas riwayat" perlu dikoreksi: tumpukan undo **tidak punya batas**. `MAX_AUTO = 100` di `server/versions.ts:15,28` hanya membatasi versi otomatis. Versi manual dan versi "Sebelum dikembalikan" (`server/versions.ts:122`) bertambah tanpa batas. Daftar versi dibatasi 150 baris (`:86`), dan log riwayat di klien dibatasi 300 baris (`collab.ts:63`). |
| A6 tes interaksi otomatis | **Sebagian** | Benar bahwa tes sekarang menguji fungsi murni (vitest, `tests/**`). Salah bahwa Playwright "sudah dipakai" sebagai alat proyek. Playwright bukan dependensi proyek. Ia dijalankan di container sekali pakai oleh `scripts/ui-gate.sh`, dengan skrip `scripts/ui-gate.mjs` (screenshot dan axe, login lewat kredensial dari berkas di luar repo). |
| B1 peta dasar = beban terbesar | **Belum terverifikasi** | Angka "~300 draw call 3D" dan "~88% draw call dari peta dasar" adalah data runtime dari sesi lain, dan tidak bisa dicek dari kode. Dari kode, label (`symbol`) dan bangunan 3D (`fill-extrusion`) peta dasar sudah dibuang (`MapView.tsx:98-100`), dan warnanya sudah diredam (`src/basemap.ts`). Lihat juga temuan kabel di bagian 4. |
| B2 lantai/dinding transparan, bukan instance | **Sebagian, usulannya salah arah** | Benar bahwa `transparent: true`, `depthWrite: false`, dan `DoubleSide` dipakai (`twin3dScene.ts:90-93`). Tetapi geometri **sudah digabung per jenis untuk semua lantai sekaligus**: satu mesh pelat, satu dinding, satu anak tangga, satu garis tepi, dan satu garis tebal (`twin3dScene.ts:205-216`). Gedung terpilih hanya sekitar 5 draw call. Usulan "gabung per lantai" malah menambah draw call. Masalah yang tersisa adalah urutan transparansi (`renderOrder` tetap 1-5 per material, tanpa sortir per segitiga). Itu soal ketepatan visual, bukan kinerja. |
| B3 render hanya saat perlu | **Sebagian, jumlahnya salah** | `triggerRepaint` ada 8 kali di `twin3dScene.ts` (`:361-403`) dan 0 kali di berkas `twin3d*.ts` lain. Di semua berkas `*3d.ts` totalnya sekitar 23. Tidak ada loop render saat kamera diam, dengan dua pengecualian. Pertama, `cables3d.ts:419` meminta frame terus **hanya selama jejak kabel aktif** (denyut bergerak). Kedua, animasi sementara: tween terurai dan orbit (`twin3d.ts:110-153`). Poll status live setiap 10 detik (`src/live.ts:50,69`) memicu `setDevices` lalu `triggerRepaint` (`twin3dScene.ts:363-368`): satu frame per poll, bukan loop. Status: terverifikasi dari kode, belum diukur. |
| B4 LOD perangkat | **Sebagian** | Benar bahwa model sudah digabung (`deviceModels3d.ts:74`) dan di-instance per tipe (`twin3dScene.ts:234-240`). Klaim "tidak ada versi jarak jauh" kurang tepat. LOD tingkat gedung sudah ada: di bawah `LOD_ZOOM = 17.5` (`MapView.tsx:110`) layer twin tidak menggambar apa pun (`twin3dScene.ts:324`), dan gedung tampil sebagai balok massing. Perangkat hanya digambar untuk gedung terpilih (`MapView.tsx:408`). Batas segitiga per model sudah diuji (body ≤ 600, LED ≤ 200; `tests/deviceModels3d.test.ts:113-118`). |
| B5 pick kabel di CPU tiap pick | **Benar, dan lebih berat dari yang ditulis** | `pick` memproyeksikan semua kabel lewat `projectPolyline` setiap kali dipanggil, tanpa cache (`cables3d.ts:451-484`). Di `onMouseMove` 3D, `layer.pick` twin dipanggil **dua kali** per gerakan mouse (`MapView.tsx:1021` dan `:1033`), ditambah satu pick kabel. Semua ini juga berjalan di mode lihat, bukan hanya di mode edit. |
| B6 bayangan = instance lingkaran | **Benar** | `shadowMesh` adalah satu `InstancedMesh` berisi `CircleGeometry(1, 16)` untuk perangkat yang tidak dipasang di plafon (`twin3dScene.ts:120-121,241-246,288-301`). Biayanya satu draw call. |

**Perbedaan urutan pick yang ditemukan (A1):**
1. Mode edit 3D, alat `select`: kabel dipilih lewat `pickCable(e.point)` **tanpa** level lantai (`MapView.tsx:812`). Akibatnya, cek "kabel tertutup lantai" (`cableHiddenByFloor`) yang dipakai di mode lihat (`:758`) tidak berlaku di sini. Klik pada lantai bisa memilih kabel di belakangnya. Ini bug yang sama dengan yang diperbaiki PR #50, tetapi di jalur edit.
2. Hover 3D memanggil `layer.pick` dua kali (`:1021` hanya perangkat, `:1033` penuh). Padahal `pickTwinAt` selalu mendahulukan perangkat (`twin3dGeom.ts:129-142`), jadi satu pick penuh sudah cukup.
3. Cek hover kabel 3D memakai `e.features` mentah (`:1033`), sedangkan klik memakai `hits(e)` yang menyaring layer terkunci atau tersembunyi (`:744`).
4. Hover 2D di mode edit hanya mengenali perangkat dan ruangan (`:1017`), padahal klik juga memilih kabel dan pintu (`:791`).
5. Seret 3D hanya mengenal perangkat (`:860-875`). Seret 2D mengenal perangkat, kabel terpilih, dan ruangan terpilih (`:876-906`).

## 4. Temuan baru dari verifikasi (tidak dijadwalkan)

**Satu mesh dan satu material per kabel.** `cables3d.ts:355-388` membuat satu `THREE.Mesh` dengan satu `ShaderMaterial` untuk setiap kabel. Setiap frame, uniform setiap kabel juga diperbarui satu per satu (`:411-415`). Kabel yang dikirim ke layer berasal dari semua link kampus yang tidak disembunyikan (`MapView.tsx:479`). Artinya, draw call 3D tumbuh sebanding dengan jumlah kabel. Dugaan kuat: inilah sumber angka "~300 draw call 3D" di B1. Dugaan ini belum diukur; F0 mengukurnya. Karena kabel tidak ada di Daftar A atau B, penggabungan kabel menjadi satu mesh hanya dicatat sebagai keputusan K6.

## 5. Urutan fase dan alasannya

| Fase | Butir | Alasan urutan |
|---|---|---|
| 0 (paralel, tanpa ubah kode produk) | F0 ukur (pengganti B3), A5 tes undo | Keduanya tidak mengubah perilaku. F0 memberi angka dasar untuk B1, B5, dan K6. A5 hanya menambah tes. |
| 1 | A1a ekstraksi `resolvePick`, lalu A1b penyeragaman | Semua butir pick lain (A3, B5, A2) menyentuh kode yang sama. Kalau pick sudah ada di satu fungsi murni, perubahan berikutnya kecil dan bisa diuji. A1a sengaja tanpa perubahan perilaku supaya review dan rollback mudah. |
| 2 | A3 area sentuh, B5 cache proyeksi kabel | A3 cukup mengubah nilai di satu tempat setelah A1. B5 dikerjakan setelah A1b karena A1b sudah mengurangi jumlah panggilan pick, sehingga ukuran manfaat B5 jadi jujur. |
| 3 | A6 tes interaksi browser | Harness e2e paling berguna sebagai pagar sebelum perubahan UI di fase 4. Logika pick sudah stabil di fase 1-2. |
| 4 | A2 (pin di 3D), A4 penanda masalah di peta | Keduanya perubahan UI yang terlihat. Keduanya dijaga oleh tes A1 dan A6. |
| 5 (menunggu keputusan user) | B1, B2, B4, K6 | Semuanya mengubah tampilan atau butuh angka GPU asli. Tidak dikerjakan tanpa keputusan di bagian 8. |

Usulan awal tinjauan (A1, lalu A3, lalu B3) dipertahankan untuk A1 dan A3. B3 diubah menjadi pengukuran saja (F0), karena kode tidak menunjukkan loop render saat diam. Satu-satunya loop adalah jejak kabel, dan loop itu memang disengaja.

## 6. Rincian butir kerja

### F0. Ukur dulu (pengganti B3). Ukuran S. Tanpa dependensi.
- **Tujuan:** angka dasar untuk empat hal: frame yang digambar saat kamera diam, draw call per frame dengan kabel tampil dan disembunyikan, jumlah link, dan waktu `pick` kabel per gerakan mouse.
- **Perubahan:** tidak ada di kode produk. Buat skrip Playwright sekali pakai di `.scratch/twin-hardening/measure.mjs`, dijalankan di container yang sama dengan `ui-gate.sh`. Lewat `page.addInitScript`, bungkus `drawArrays`, `drawElements`, dan varian `*Instanced` di `WebGLRenderingContext.prototype` dan `WebGL2RenderingContext.prototype` untuk menghitung panggilan per `requestAnimationFrame`. Skenario: buka `/digital-twin` di gedung yang padat kabel, aktifkan 3D, diam 12 detik (mencakup satu poll 10 detik), sembunyikan kabel, diam lagi, lalu aktifkan jejak kabel dan diam 5 detik. Waktu pick diukur dengan patch lokal sementara (tidak di-commit) berupa `performance.mark` di sekitar `pickCable`, atau lewat profil DevTools di mesin user.
- **Data:** jumlah kabel menentukan hasilnya, jadi instance ukur diisi salinan data beta, bukan `public/data`. Ambil salinan itu lewat `node server/cli.ts export` (hanya baca, `server/cli.ts:18-20`) dari salinan direktori data beta, lalu impor ke instance sekali pakai. Setiap angka dilaporkan bersama jumlah link dan perangkat yang sedang tampil.
- **Risiko:** angka dari SwiftShader headless hanya sah untuk *jumlah* draw call dan frame, bukan untuk waktu GPU.
- **Cara uji:** jalankan dengan image dan cara pasang yang sama dengan `scripts/ui-gate.sh` (`mcr.microsoft.com/playwright:v1.56.1-noble`, lalu `npm i playwright@1.56.1` di direktori sementara di dalam container): `docker run --rm --network host --ipc host --user "$(id -u):$(id -g)" -e HOME=/tmp -e BASE_URL=http://127.0.0.1:5176 -v /opt/campus-netmap-v4/.scratch/twin-hardening:/w:ro mcr.microsoft.com/playwright:v1.56.1-noble sh -c 'mkdir -p /tmp/w && cd /tmp/w && npm init -y >/dev/null && npm i --silent playwright@1.56.1 >/dev/null && cp /w/measure.mjs . && node measure.mjs'`. Targetnya instance sekali pakai (lihat A6).
- **Selesai bila:** tabel angka ditambahkan ke bagian 11 dokumen ini. Kalau ternyata ada frame saat diam di luar poll, jejak, atau animasi, buka butir perbaikan baru dengan bukti.

### A1a. Ekstraksi `resolvePick` tanpa perubahan perilaku. Ukuran M. Tanpa dependensi.
- **Tujuan:** satu fungsi murni yang menentukan target klik, seret, dan hover. Perilaku lama dipertahankan persis, termasuk lima perbedaan di bagian 3.
- **Perubahan:** berkas baru `src/components/mapPick.ts` berisi `resolvePick(input)`. Input:
  - `feats` hasil `hits(e)` yang sudah disaring;
  - `twin: TwinHit | null` dari satu panggilan `layer.pick`. Di A1a, setiap pemanggil tetap memakai argumen `devicesOnly` yang sekarang. `onClick` memakai `pick(e.point, sim)` (`MapView.tsx:753`), dan di mode simulasi argumen itu membuat level lantai kosong, sehingga cek tutup lantai kabel terlewati. Penyeragaman ini baru dilakukan di A1b;
  - `cable: (floorLevel?: number) => string | null`, ditulis sebagai fungsi malas (*thunk*) karena pick kabel adalah bagian yang mahal;
  - konteks `{ purpose: 'click' | 'grab' | 'hover', editing, tool, sim, show3d, overview, bmode, buildingId, level, selectedIds }`.

  Output berupa satu union: `device | cable | door | room | pin | riser | floor | mass | building | none`, masing-masing dengan id, level, dan gedung. A4 nanti menambah anggota `issue` ke union ini. Mode pra-pick (penggaris twin, penempatan pin, `planMove`) dan semua aksi (memilih, menambah perangkat, `linkClick`, popup kabel) tetap di `MapView.tsx`. `onClick`, `startGrab`, dan `onMouseMove` diubah supaya memanggil `resolvePick`. `mapTwin3dClick` di `twin3dEdit.ts` tetap dipakai untuk memetakan target ke aksi edit 3D.
- **Risiko:** regresi halus di jalur yang jarang dipakai: simulasi, riser lintas lantai, mode gedung, klik gedung lain, dan pin. Mitigasinya adalah tes karakterisasi per jalur, ditulis sebelum handler diubah.
- **Cara uji:** buat `tests/mapPick.test.ts` dengan pola `tests/properties/twin3dEdit.prop.test.ts` (data buatan, tanpa WebGL). Setiap perbedaan lama diberi nama tes `PERILAKU LAMA: ...` supaya A1b tinggal membaliknya. Jalankan `docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v /opt/campus-netmap-v4:/app -w /app node:22 npx vitest run tests/mapPick.test.ts`, lalu gerbang penuh. Uji manual: daftar M1 di bagian 7.
- **Selesai bila:** ketiga handler hanya memakai `resolvePick` untuk menentukan target, tes hijau, gerbang hijau, dan uji manual M1 tidak menunjukkan perubahan perilaku.

### A1b. Penyeragaman prioritas pick. Ukuran S. Bergantung pada A1a.
- **Tujuan:** hilangkan perbedaan 1-3 dari bagian 3. Perbedaan 4 dan 5 menunggu keputusan K1.
- **Perubahan:**
  - Pada jalur edit 3D, kirim level lantai hasil `twin` ke pick kabel. Ini membetulkan `MapView.tsx:812`.
  - Hover 3D memakai satu `layer.pick` penuh, lalu `kind === 'device'` untuk hover perangkat dan level lantainya untuk cek kabel. Ini menggantikan dua panggilan di `:1021` dan `:1033`.
  - Cek hover kabel memakai `hits(e)`.
  - `onClick` memakai satu pick penuh, juga di mode simulasi. Akibatnya, toggle kabel di mode simulasi 3D ikut menerapkan cek tutup lantai.
- **Risiko:** user bisa merasakan bahwa klik pada lantai, di mode edit 3D maupun mode simulasi 3D, tidak lagi memilih kabel di belakang lantai itu. Ini memang tujuannya, tetapi tetap ditulis di deskripsi PR.
- **Cara uji:** ubah tes `PERILAKU LAMA` yang relevan menjadi perilaku baru. Tambah tes untuk kabel di bawah lantai yang lebih tinggi pada mode edit, dengan pola `tests/cables3d.test.ts:168-176` (`cableHiddenByFloor`). Jalankan gerbang penuh dan uji manual M1.
- **Selesai bila:** tes hijau, dan setiap gerakan mouse di 3D memanggil `layer.pick` twin tepat satu kali. Cek dengan hitungan panggilan di tes, atau dengan profil F0.

### A3. Area sentuh terpisah untuk `pointer: coarse`. Ukuran S. Bergantung pada A1a.
- **Tujuan:** mouse tetap presisi (10, 12, dan 4 px), sedangkan layar sentuh memakai nilai lama yang besar (16, 22, dan 8 px).
- **Perubahan:** tambah hook `useCoarsePointer()` dengan pola `useSyncExternalStore` yang sama dengan `useWide` (`src/splitNav.ts:36-42`), memakai media query `(pointer: coarse)`. Media query ini membaca pointer utama, jadi laptop layar sentuh dengan mouse tetap dianggap presisi. Di `MapView.tsx`, `circle-radius` untuk `devices-hit` (`:1306`) dan `line-width` untuk `links-hit` (`:1271`) mengikuti hook itu. `CABLE_PICK_PX` menjadi nilai turunan (4 atau 8) dan diteruskan ke pick kabel. Pick perangkat 3D tidak diubah, karena kotak minimal 16 px juga menentukan ukuran tampil model (`deviceXform` dipakai untuk render dan pick). Kalau 16 px terlalu kecil untuk jari, itu diputuskan lewat K2.
- **Risiko:** di tablet, area 22 px kembali bisa membuat klik gedung atau lantai "salah kena" kabel. Bug itulah yang diperbaiki PR #50. Risiko ini diterima secara sadar untuk sentuh, karena jari memang tidak presisi.
- **Cara uji:** tes unit kecil untuk fungsi pemilih nilai (`coarse` lalu nilai besar). Di Playwright, buat konteks dengan `hasTouch: true` dan `isMobile: true`, lalu pastikan `matchMedia('(pointer: coarse)').matches` bernilai benar. Uji manual M2 di perangkat sentuh asli.
- **Selesai bila:** nilai berubah sesuai jenis pointer, gerbang hijau, dan M2 lulus.

### B5. Cache proyeksi kabel per frame. Ukuran S. Bergantung pada A1b, dan pada F0 untuk angka.
- **Tujuan:** beberapa pick dalam frame yang sama (hover, klik, seret) tidak memproyeksikan ulang semua kabel.
- **Perubahan:** di `src/components/cables3d.ts`, tambah helper murni kecil, misalnya `memoProjection(project)`. Helper ini menyimpan hasil proyeksi terakhir bersama kunci `frame`, lebar, dan tinggi kanvas, lalu memanggil `project` (fungsi proyeksi yang disuntikkan) hanya kalau kuncinya berubah. Di `createCables3dLayer`, tambah penghitung `frame` yang naik di `render()` (`:405`), `rebuild`, `writeZ`, dan `applySection`. `pick()` (`:451`) cukup menyambungkan helper itu ke loop proyeksi yang sudah ada. Pick via GPU tidak dikerjakan, kecuali F0 menunjukkan ribuan kabel dan pick tetap mahal setelah cache. Kalau begitu, ajukan butir baru.
- **Risiko:** proyeksi basi kalau posisi kabel berubah tanpa render, misalnya pada tween terurai. Mitigasinya: setiap fungsi yang mengubah posisi juga menaikkan `frame`.
- **Cara uji:** di `tests/cables3d.test.ts`, uji `memoProjection` dengan proyektor penghitung. Dua panggilan dengan kunci sama harus memproyeksi satu kali, dan kunci baru (frame, lebar, atau tinggi berubah) harus memproyeksi ulang. Jangan memata-matai ekspor `projectPolyline`. Panggilan di dalam modul memakai ikatan lokal, jadi *spy* tidak akan menangkapnya. `pick()` juga tidak bisa diuji tanpa WebGL, karena mengembalikan `null` sebelum `render()` mengisi `hasMatrix` (`:452`). Ukur ulang dengan F0.
- **Selesai bila:** tes hijau, dan waktu pick per gerakan mouse di F0 turun. Angka sebelum dan sesudah dicatat di PR.

### A6. Tes interaksi di browser. Ukuran M. Bergantung pada A1a. Paling berguna setelah A3.
- **Tujuan:** tes otomatis untuk klik pilih perangkat, klik pilih kabel, seret perangkat, Esc saat menyeret (posisi kembali), dan undo setelah seret. Semuanya dimulai dari 2D. Ditambah satu tes asap 3D: masuk 3D, klik lantai, lantai aktif berubah, dan tidak ada error konsol.
- **Perubahan:**
  - Skrip `scripts/e2e-interact.mjs` dan pembungkus `scripts/e2e-interact.sh` dengan pola `ui-gate.sh`: container Playwright sekali pakai, kredensial dari berkas di luar repo (`GATE_CRED_FILE`). Playwright tetap bukan dependensi proyek.
  - Instance sekali pakai: `docker run` image `campus-netmap:gate` dengan `NETMAP_DATA` menunjuk ke direktori sementara dan port terpisah (misalnya `5176`). Data awalnya diimpor dari `public/data` lewat `node server/cli.ts import` (server harus mati saat impor). User dibuat dengan `node server/cli.ts user add e2e editor`, dengan kata sandi dari stdin.
  - Koordinat klik: kamera dikunci lewat URL `/digital-twin?lat=&lng=&z=&p=0&br=0`, lalu titik layar perangkat dihitung di tes dengan rumus Web Mercator. Rumus itu wajib memperhitungkan padding peta `padLeft`/`padRight` (`MapView.tsx:144-145,241`). Opsi ini dipilih karena tidak menambah kait (*hook*) tes ke kode produk. Kalau ternyata rapuh, alternatifnya kait `window.__netmapTest` yang hanya aktif dengan parameter URL. Itu perlu keputusan K5.
- **Risiko:** tes rapuh karena animasi kamera. Pakai `reducedMotion: 'reduce'` seperti `ui-gate.mjs:18`, lalu tunggu peta `idle`. Risiko lain: data terkirim ke instance yang salah. Skrip harus menolak berjalan kalau `BASE_URL` berporte 5173, 5174, atau 5175.
- **Cara uji:** `GATE_CRED_FILE=/path/di/luar/repo BASE_URL=http://127.0.0.1:5176 scripts/e2e-interact.sh`. Sengaja balik satu prioritas di cabang uji, misalnya kembalikan bug `:812`, dan pastikan tes gagal.
- **Selesai bila:** skrip lulus dua kali berturut-turut pada instance bersih, gagal pada regresi yang disengaja, dan cara menjalankannya tertulis di kepala skrip. Tes ini tidak masuk CI GitHub, karena CI tidak punya server dan kredensial. Statusnya gerbang lokal sebelum deploy alpha.

### A2. Mode edit 3D. Audit dan satu perbaikan kecil. Ukuran S. Bergantung pada A1a.

Audit kode per alat (keadaan `beta` saat ini):

| Alat | Di 3D | Catatan |
|---|---|---|
| `select` | Jalan, sebagian | Memilih perangkat dan kabel (`twin3dEdit.ts:51-55`), dengan Shift untuk toggle. Menyeret perangkat di bidang lantai, divalidasi `floorShape` (`MapView.tsx:860-875,919-927`). Ruangan dan tangga tidak bisa dipilih: klik lantai berarti kosongkan pilihan. Belokan kabel tidak bisa diseret. Bug kabel tertutup lantai ada di `:812` (diperbaiki A1b). |
| `device` | Jalan | Klik pelat atau pelat hantu menambah perangkat di titik itu (`twin3dEdit.ts:45-49`). |
| `link` | Jalan, perlu uji manual | Klik perangkat menjadi ujung kabel (`twin3dEdit.ts:42-44`). Garis pratinjau (`linkFrom` ke kursor) adalah layer 2D MapLibre, jadi di tampilan miring kemungkinan tergambar di tanah, bukan di ketinggian lantai. Perlu uji manual M3. |
| `pin` | Dipaksa ke 2D | Padahal penempatan pin di mode lihat 3D sudah jalan dan mengambil level dari hasil pick (`MapView.tsx:774-785`). |
| `ruler` | Dipaksa ke 2D | Di 3D sudah ada penggaris twin terpisah (`twin.rulerActive`, `MapView.tsx:746-750`), tetapi tidak terhubung ke alat editor `ruler`. |
| `rect`, `poly`, `brect`, `bpoly`, `door`, `stair`, `void`, `split` | Dipaksa ke 2D | Ditolak oleh `EDIT_3D_TOOLS`. Mode gedung (`bmode`) juga selalu 2D. |

- **Tujuan butir ini:** perbaikan paling murah dengan risiko rendah, yaitu alat `pin` di mode edit tidak lagi memaksa 2D. Alat lain menunggu keputusan K3.
- **Perubahan:** tambahkan `'pin'` ke `EDIT_3D_TOOLS` (`src/components/twin3dEdit.ts:8`). Cabang pin di `onClick` sudah menangani 3D (`MapView.tsx:774-785`) dan berjalan sebelum cabang edit 3D (`:811`).
- **Risiko:** kecil. `interactiveLayerIds` di mode edit sudah memuat `pins-hit` (`:1161`).
- **Cara uji:** `tests/properties/twin3dEdit.prop.test.ts:65-76` membaca `EDIT_3D_TOOLS`, jadi otomatis ikut berubah. Tambah satu tes eksplisit bahwa `canEditIn3d(true, 'pin', 'rooms', false, false)` bernilai `true`. Uji manual M3.
- **Selesai bila:** pin bisa ditaruh di lantai mana pun di mode edit 3D tanpa pindah ke 2D, dan gerbang hijau.

### A4. Penanda masalah di peta. Ukuran M. Bergantung pada A1a; sebaiknya setelah A6.
- **Tujuan:** objek bermasalah dari `findIssues` terlihat di peta saat mengedit. Klik penanda memilih objeknya.
- **Perubahan:**
  1. Pindahkan hasil `findIssues` dari state lokal `ctx.ts:54-55` ke store zustand kecil di `src/checks.ts` (misalnya `useIssues`). Jeda 400 ms tetap, dan `CheckTab` membaca dari store itu. Dengan begitu `findIssues` tidak dihitung dua kali; fungsi ini O(n²) per lantai untuk cek tumpang tindih.
  2. Fungsi murni `issueAnchor(issue, data): Pt | null` di `src/checks.ts`. Isu perangkat memakai titik perangkat. Isu ruangan memakai titik tengah ruangan. Isu kabel memakai titik tengah jalur. Isu bentuk lantai (`ids` kosong) memakai titik tengah `floorShape`.
  3. Di `MapView.tsx`, tambah satu sumber GeoJSON dan satu layer `circle` (merah untuk `err`, kuning untuk `warn`, dari palet `pal.sig`). Layer hanya tampil di mode edit, hanya untuk gedung dan lantai aktif, dan hanya di 2D. Penanda 3D ditunda (K4). Klik penanda memanggil `selectRooms(issue.ids)`, dan jalur ini masuk ke `resolvePick` sebagai target `issue`.
- **Risiko:** peta jadi ramai di lantai dengan banyak saran (`warn`). Takaran tampilannya diputuskan di K4. Risiko lain: warna baru menambah hitungan warna mentah di `scripts/ui-gate.colors`. Pakai token palet yang sudah ada, jangan hex baru.
- **Cara uji:** tes unit `issueAnchor` untuk keempat jenis isu, ditambah tes bahwa `CheckTab` masih menampilkan daftar yang sama. Tambah skenario e2e A6: buat dua perangkat dengan IP sama, lalu penanda muncul, dan klik penanda memilih keduanya. Jalankan `scripts/ui-gate.sh` (axe dan warna mentah).
- **Selesai bila:** penanda muncul dan bisa diklik, daftar `CheckTab` tidak berubah, gerbang dan `ui-gate` hijau.

### A5. Tes undo dua pengguna dan batas riwayat. Ukuran S-M. Tanpa dependensi (fase 0).
- **Tujuan:** mencatat perilaku nyata, bukan menebak. Tes ini tes **karakterisasi**: yang ditulis adalah hasil sebenarnya. Apakah hasil itu bisa diterima, user yang memutuskan di K7.
- **Perubahan:** buat `tests/collabUndo.test.ts` dengan pola `tests/apPlanner.test.ts:8-13`: stub `location` ke port mati, lalu impor `dataStore` dan `collab`. Klien A adalah `ydoc` aplikasi. Klien B adalah `Y.Doc` kedua. Keduanya disinkronkan lewat `ydoc.on('update')` dan `Y.applyUpdate(..., 'remote')`. Kasus yang diuji:
  1. A dan B mengedit entitas berbeda di lantai yang sama, lalu A undo. Hanya edit A yang mundur. Ini diharapkan sesuai invarian 24 dan boleh di-*assert*.
  2. A memindah perangkat X, lalu B mengganti nama X. Karena B menulis objek utuh per kunci (`collab.ts:9-10`), kedua edit menyentuh kunci yang sama. Lalu A undo. Catat apakah posisi X mundur dan apakah nama dari B hilang.
  3. A dan B mengedit X bersamaan tanpa sinkron, lalu sinkron (siapa menang), lalu A undo.
  4. Versi dipulihkan, lalu A undo. Catat apakah entitas dari sebelum pemulihan muncul kembali. `replaceAll` berjalan di server (`server/doc.ts`, dipanggil dari `server/versions.ts:117-124`) dan tidak bisa dipanggil pada `ydoc` klien. Karena itu pemulihan ditiru sebagai satu transaksi di doc B dengan origin `RESTORE` yang mengganti isi semua map. Kalau peniruan itu diragukan, jalankan kasus ini lewat harness `tests/server.test.ts`.
  5. Dua edit dalam 500 ms digabung menjadi satu langkah undo (`captureTimeout`).

  Untuk batas riwayat, tambah tes server di `tests/server.test.ts`: 101 versi otomatis disimpan, yang tersisa 100. Versi manual tidak dipangkas (didokumentasikan, bukan dianggap bug).
- **Risiko:** tidak ada risiko ke produk, karena butir ini hanya menambah tes. Hasil yang mengejutkan (misalnya kasus 2 atau 4 menimpa edit orang lain) menjadi butir perbaikan baru setelah K7.
- **Cara uji:** `docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v /opt/campus-netmap-v4:/app -w /app node:22 npx vitest run tests/collabUndo.test.ts tests/server.test.ts`.
- **Selesai bila:** kelima kasus punya tes hijau yang mencatat perilaku nyata, ringkasan hasilnya ditambahkan ke `docs/invariants.md` (invarian baru "undo dua klien"), dan K7 diajukan ke user dengan data itu.

### B1, B2, B4. Menunggu keputusan user (fase 5).
- **B1 (peta dasar saat 3D):** lihat K8. Kalau disetujui, perubahannya kecil (S): di efek `show3d`, ubah `setLayoutProperty(id, 'visibility', 'none')` untuk daftar layer peta dasar yang disepakati, atau redupkan lewat `muteStyleLayer`. Uji dengan F0 sebelum dan sesudah, ditambah screenshot terang dan gelap lewat `ui-gate.sh`.
  Ukuran S. Bergantung pada F0, G1, dan K8.
- **B2 (urutan transparansi):** bukan soal kinerja. Hanya dikerjakan kalau user melihat artefak urutan gambar (dinding tampak menembus pelat dari sudut tertentu). Opsinya dibahas di K9. Ukuran M. Bergantung pada K9.
- **B4 (LOD perangkat):** ditunda. LOD gedung sudah ada, perangkat hanya digambar untuk satu gedung, dan model sudah dibatasi 800 segitiga. Kerjakan hanya kalau F0 dan uji GPU asli (G2) menunjukkan perangkat sebagai beban nyata. Ukuran M. Bergantung pada F0, G2, dan keputusan user.

## 7. Perlu uji manual atau GPU asli dari user

| Kode | Apa yang diuji | Kapan |
|---|---|---|
| M1 | Klik, seret, dan hover di 2D dan 3D, mode lihat dan mode edit: perangkat, kabel, lantai, gedung lain, pin, riser, simulasi. Bandingkan dengan beta sebelum PR. | Setelah A1a (harus sama) dan A1b (hanya perbedaan 1-3 dan cek tutup lantai kabel di mode simulasi 3D yang berubah). |
| M2 | Ketuk perangkat dan kabel di tablet atau ponsel asli, 2D dan 3D. Apakah 16 px untuk perangkat 3D cukup untuk jari? | Setelah A3. |
| M3 | Alat `link` di 3D: apakah garis pratinjau tergambar di ketinggian yang benar? Alat `pin` di mode edit 3D. | Setelah A2. |
| G1 | FPS dan waktu frame di GPU asli (laptop kantor dan ponsel kelas menengah) di gedung terpadat, 3D aktif, kamera berputar (orbit). Kabel ditampilkan, lalu disembunyikan. | Sebelum keputusan K6 dan K8. |
| G2 | Sama seperti G1, dengan jejak kabel aktif dan coverage 3D aktif. | Sebelum B4 dibuka kembali. |

Pengukuran SwiftShader headless (F0) hanya sah untuk jumlah draw call dan frame. FPS selalu dari G1 dan G2.

## 8. Keputusan terbuka untuk user

| Kode | Pertanyaan | Rekomendasi |
|---|---|---|
| K1 | Apakah hover kabel di 2D mode edit perlu menunjukkan kursor (perbedaan 4)? Apakah seret di 3D perlu mendukung belokan kabel (perbedaan 5)? | Hover kabel: ya, dengan kursor `pointer` (bukan `grab`), karena kabel yang belum dipilih tidak bisa diseret. Seret belokan kabel di 3D: tidak sekarang, karena belokan butuh bidang lantai dan snapping 3D (ukuran L). |
| K2 | Apakah ukuran minimal perangkat 3D (16 px) juga harus diperbesar di layar sentuh? Ukuran ini mengubah tampilan, bukan hanya area pick. | Tunggu hasil M2. Kalau perlu, tambah toleransi pick saja (kotak pick diperbesar), tanpa mengubah ukuran model. |
| K3 | Alat gambar mana yang layak didukung di 3D? Hubungkan alat `ruler` editor dengan penggaris twin? | Hubungkan `ruler` ke penggaris twin (S). Alat gambar poligon (`rect`, `poly`, `void`, `stair`, `split`, `door`) tetap 2D. Menggambar di bidang miring sulit presisi, dan 2D sudah punya snapping dan panduan. |
| K4 | Penanda masalah: tampil selalu saat mengedit, atau hanya saat tab "Periksa" terbuka? Tampilkan juga `warn`, atau hanya `err`? Perlu penanda di 3D? | Selalu saat mengedit, untuk `err` dan `warn`, dengan `warn` digambar lebih kecil. Hanya 2D dulu. |
| K5 | Kalau perhitungan koordinat Mercator di A6 rapuh, bolehkah menambah kait tes `window.__netmapTest` yang hanya aktif lewat parameter URL? | Coba tanpa kait dulu. Kait hanya bila tes gagal karena koordinat, bukan karena bug. |
| K6 | (Temuan baru, di luar Daftar A/B.) Gabungkan semua kabel 3D menjadi satu mesh dan satu material, dengan warna dan mode per kabel lewat atribut? | Putuskan setelah F0 dan G1. Kalau kabel memang menjadi sumber utama draw call 3D, butir ini (M) kemungkinan lebih bermanfaat daripada B1, B2, atau B4. |
| K7 | Setelah hasil A5: kalau undo bisa menimpa edit orang lain pada entitas yang sama, atau memunculkan lagi data dari sebelum pemulihan versi, apakah itu diterima? Perlu batas tumpukan undo (misalnya 200 langkah) dan batas jumlah versi manual? | Batasi tumpukan undo (S, pangkas `undoStack` saat `stack-item-added`). Kosongkan tumpukan undo setelah pemulihan versi. Versi manual: beri batas tinggi (misalnya 500) atau biarkan, tergantung ukuran database. |
| K8 | (B1) Saat 3D aktif, redupkan atau sederhanakan peta dasar? Pilihannya: (a) biarkan; (b) sembunyikan layer detail (landuse kecil, jalan minor, air kecil) hanya di 3D; (c) ganti ke latar polos saat 3D. | Putuskan setelah F0 dan G1. Kalau peta dasar terbukti dominan, pilih (b): konteks jalan utama dan gedung tetap terlihat, dan perubahannya kecil serta mudah dibatalkan. |
| K9 | (B2) Kalau ada artefak urutan transparansi: pilih `alphaHash` (depth benar, tetapi tampak berbintik), `alphaToCoverage` (butuh MSAA pada konteks WebGL MapLibre), atau biarkan? | Biarkan, kecuali user melihat artefak. Kalau ada artefak, coba urutkan per lantai lebih dulu (pecah mesh per lantai hanya untuk dinding), karena gaya "kaca" adalah keputusan v4 yang harus dijaga. |

## 9. Di luar lingkup

- **Bayangan asli (B6).** Shadow map butuh satu render pass tambahan per frame dan pengaturan bias di dalam custom layer MapLibre. Manfaat visualnya kecil untuk perangkat seukuran 16 px. Bayangan lingkaran sekarang hanya satu draw call.
- **Pick kabel lewat GPU (bagian dari B5).** Tidak dikerjakan kecuali F0 menunjukkan cache CPU masih kurang pada jumlah kabel nyata.
- **Memecah `MapView.tsx` di luar urusan pick.** A1 hanya mengeluarkan logika pick. Memecah bagian lain (layer 3D, kamera, popup) bukan bagian dari dua daftar ini.
- **Menggambar poligon di 3D, seret ruangan dan belokan kabel di 3D.** Menunggu K1 dan K3. Kalau disetujui, masing-masing menjadi butir sendiri (L).
- **Tes e2e di CI GitHub.** CI tidak punya server data dan kredensial. A6 tetap menjadi gerbang lokal.

## 10. Strategi cabang dan PR, rollback, gerbang kualitas

**Cabang dan PR.** Satu butir menjadi satu cabang dari `origin/beta` dan satu PR ke `beta`. Nama cabang mengikuti pola yang sudah dipakai: `refactor/twin-resolve-pick` (A1a), `fix/twin-pick-unify` (A1b), `fix/map-coarse-hit` (A3), `perf/cables3d-pick-cache` (B5), `test/e2e-interact` (A6), `feat/twin-pin-3d` (A2), `feat/map-issue-markers` (A4), `test/collab-undo` (A5). Pesan commit dalam bahasa Indonesia, mengikuti gaya `fix(twin): ...`, tanpa trailer AI. Deskripsi PR memuat: butir mana, perubahan perilaku yang terlihat user (kalau ada), cara uji, dan hasil gerbang.

**Rollback.** Setiap PR kecil dan berdiri sendiri. Rollback dilakukan dengan `git revert <merge>` di `beta`, lalu deploy ulang alpha dan beta. A1b bisa di-revert tanpa A1a, karena A1a tidak mengubah perilaku. Sebelum deploy beta, backup data beta seperti biasa. Butir rencana ini tidak mengubah skema data, kecuali kalau K7 nanti menambah batas versi manual (itu PR sendiri dan butuh backup).

**Gerbang kualitas.** Semua perintah di bawah harus hijau sebelum PR dibuka. Perintahnya sama dengan `ci.yml`.

```bash
D='docker run --rm --user '"$(id -u):$(id -g)"' -e HOME=/tmp -v /opt/campus-netmap-v4:/app -w /app node:22'
$D npm run typecheck   # tsc app + node
$D npm run lint        # oxlint
$D npm test            # vitest run + scripts/check-topology.mts
$D npm run build       # tsc -b && vite build
```

Untuk butir yang mengubah UI (A3, A2, A4, dan B1 bila disetujui), jalankan juga `SKIP_STATIC=1 GATE_CRED_FILE=<di luar repo> BASE_URL=http://127.0.0.1:5175 scripts/ui-gate.sh` setelah deploy alpha. Gerbang lulus bila ratchet axe dan warna mentah tidak naik. Untuk butir yang menyentuh pick (A1a, A1b, A3, B5, A2, A4), jalankan juga A6 begitu harness-nya ada. Sebelum itu, jalankan uji manual M1.

## 11. Catatan hasil (diisi saat eksekusi)

- F0 (SwiftShader, data beta: 28 perangkat, 26 link, dataset kecil): 0 frame saat kamera diam (3D kabel tampil/sembunyi); jejak kabel aktif 625 draw call/frame; draw call 3D gedung terpadat 599 (kabel sembunyi) vs 625 (tampil). Kabel hanya 26 draw call (4,2%); peta dasar MapLibre ~583 (~93%). Pick kabel: selisih median +0,3 ms per mousemove. Rincian: `F0-result.md`. Jadi K6 TIDAK dipicu, B1/K8 punya dasar angka (jumlah draw call, bukan FPS GPU), manfaat B5 pada dataset ini kecil.
- A5: _belum dijalankan_.
