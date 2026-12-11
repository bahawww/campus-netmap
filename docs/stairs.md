# Tangga pintar

Status: Desember 2026, branch `fix/stairs`. Dokumen ini mencatat masalah tangga lama (dengan bukti di kode), aturan yang dipakai sekarang beserta sumbernya, dan cara kerja tangga baru di editor, server/MCP, denah 2D, dan 3D.

## Ringkasan

Pengguna hanya menaruh tangga. Sistem menghitung sendiri jumlah anak tangga, tinggi tanjakan (optrede), lebar injakan (antrede), bordes, dan bentuk (lurus, bordes tengah, atau U) dari ukuran jejak dan tinggi lantai. Tidak ada lagi isian ukuran anak tangga dan tidak ada peringatan ukuran di editor. Kalau jejak terlalu kecil, panel menawarkan satu tombol "Perbesar otomatis".

Satu sumber rumus untuk semua: `server/stairCalc.ts` (modul murni tanpa impor). Editor (`src/stairs.ts`), denah 2D (`src/stairPlan2d.ts`), 3D (`src/components/storeys3d.ts`), validator dan MCP (`server/mcpMap.ts`) semuanya memanggil modul ini.

## Masalah pada kode lama

| No | Masalah | Bukti (kode sebelum `fix/stairs`, alpha 2865047) | Akibat |
|---|---|---|---|
| 1 | Rumus disalin dua kali | `src/stairs.ts` `stairSpec` dan `server/mcpMap.ts` `stairWarning` + `FLIGHT` (salinan sendiri; server mengabaikan `rev`) | Editor dan MCP bisa beda pendapat tentang tangga yang sama |
| 2 | Bordes pakai pecahan tetap | `FLIGHT`: bordes tengah 0,4/0,2/0,4, U 0,8 lajur + 0,2 bordes | Bordes terlalu dangkal di jejak pendek, terlalu dalam di jejak panjang; tidak tergantung lebar lajur |
| 3 | Basement dianggap tinggi 0 | `elevation()` mengembalikan 0 untuk level < 0, jadi `riseBetween(B1, 0) = 0` | Spesifikasi dan peringatan tangga basement salah |
| 4 | Peringatan dihitung ganda dan terlalu ketat | `validateMap` memeriksa setiap salinan, termasuk salinan teratas yang tidak punya lajur sendiri; ambang injakan < 25 cm | Data seed: 12 peringatan `stair_size`. Data live alpha: 189 dari 240 peringatan |
| 5 | Tanjakan ganjil dibagi rata | Dua lajur selalu setengah tinggi | Lajur kedua mendapat tanjakan pecahan |
| 6 | 3D berupa balok padat | `stairStepFeatures`: tiap anak tangga balok dari pelat lantai sampai puncak anak tangga; pelat lantai atas tidak berlubang; tanpa pagar | Anak tangga teratas tertanam di pelat lantai atas, terlihat seperti tumpukan balok |
| 7 | Simbol 2D tidak mengikuti gambar kerja | Panah per lajur terpisah, tanpa garis potong, tanpa NAIK/TURUN | Sulit membaca arah naik dan tangga yang bertumpuk di beberapa lantai |
| 8 | Pengguna mengatur ukuran sendiri | Panel menampilkan peringatan merah optrede/antrede tanpa jalan keluar | Membingungkan orang awam |

## Aturan yang dipakai

| Besaran | Nilai | Sumber |
|---|---|---|
| Tinggi tanjakan (optrede) | 15 sampai 18 cm, dipilih sedekat mungkin ke 17 cm | Permen PUPR 14/PRT/M/2017 Lampiran II (persyaratan tangga) |
| Lebar injakan (antrede) | ideal 30 cm (PUPR: minimal 30 cm), maksimum 32 cm | Permen PUPR 14/PRT/M/2017 Lampiran II |
| Kemiringan | maksimum 35° | Permen PUPR 14/PRT/M/2017 Lampiran II |
| Rumus langkah | 2R + G ≈ 63 cm (60 sampai 65) | Rumus Blondel, Neufert |
| Lajur per bordes | maksimum 16 tanjakan, lebih dari itu perlu bordes | Praktik umum perancangan (Neufert); PUPR mensyaratkan bordes, angka 16 adalah pilihan proyek ini |
| Kedalaman bordes | sama dengan lebar lajur, 0,9 sampai 1,5 m | Neufert |
| Landai | maksimum 1:12 (8,3%) | Permen PUPR 14/PRT/M/2017 (ram) |
| Simbol denah | garis jalan dengan bulatan di pangkal dan kepala panah di ujung; garis potong miring setinggi kira-kira 1 m (di sini 1,2 m); bagian di atas bidang potong putus-putus | DIN 1356-1 / Neufert |

Sumber:
- Permen PUPR No. 14/PRT/M/2017 tentang Persyaratan Kemudahan Bangunan Gedung: https://peraturan.bpk.go.id/Details/104477/permen-pupr-no-14prtm2017-tahun-2017
- Lampiran II Permen PUPR 14/2017 (PDF): https://spi.unej.ac.id/wp-content/uploads/2021/10/Lamp2-PermenPUPR14-2017.pdf
- Ringkasan konvensi gambar tangga DIN 1356-1: https://www.ingenieurkurse.de/technische-darstellungen-bauwesen/darstellung-und-kennzeichnung-bautechnischer-objekte-und-symbole-in-bauzeichnungen/darstellung-von-treppen.html

Contoh: lantai 3,5 m memberi 21 tanjakan @ 16,7 cm. Dengan injakan 30 cm, 2R + G = 63,3 cm. Tangga U ideal = lajur 11 + 10 tanjakan, jejak kira-kira 4,2 × 2,5 m. Tangga lurus satu lantai penuh butuh 6 m dan tetap tanpa bordes, jadi Otomatis lebih memilih U atau bordes tengah.

## Cara kerja `stairLayout`

Masukan: panjang dan lebar jejak (m), tinggi lantai ke lantai (m), bentuk yang diminta (`auto` atau bentuk tetap), landai atau tidak.

1. Jumlah tanjakan `riserCount(rise)`: tinggi tanjakan sedekat mungkin ke 17 cm, tidak lebih dari 18 cm.
2. Untuk tiap bentuk dibuat tata letak: lajur (posisi sepanjang dan melintang jejak, tinggi awal dan akhir), bordes, dan sisa jejak yang rata dengan lantai atas. Lajur pertama mendapat tanjakan ganjil. Injakan = ruang yang tersedia dibagi jumlah injakan, maksimum 32 cm; sisa panjang menjadi bordes yang lebih dalam atau sisa lantai atas.
3. Kelas: `ok` (injakan ≥ 28 cm, lajur ≥ 0,9 m, tiap lajur ≤ 16 tanjakan), `compact` (injakan ≥ 22 cm, lajur ≥ 0,7 m), `tight` (lebih kecil).
4. Otomatis memilih kelas terbaik lebih dulu, lalu nilai kenyamanan (injakan di bawah 30 cm, lajur di bawah 1 m, lajur lebih dari 16 tanjakan). Seri: U, lalu bordes tengah, lalu lurus (U hemat tempat dan menumpuk rapi antar lantai).
5. `need` = ukuran jejak minimal supaya nyaman; dipakai tombol "Perbesar otomatis", alat gambar, dan `add_stair` MCP.

Test: `tests/stairCalc.test.ts` (unit dan property test fast-check: tanjakan selalu 15 sampai 18 cm, jumlah tanjakan per lajur = total, tinggi bersambung sampai lantai atas, semua bagian di dalam jejak, Otomatis tidak pernah memilih kelas lebih buruk dari bentuk tetap, memperbesar ke `need` menghilangkan `tight`).

## Data lama (migrasi)

Arti field `shape` diubah tanpa menulis ulang data:

| `shape` tersimpan | Arti lama | Arti baru |
|---|---|---|
| kosong | lurus | Otomatis |
| `straight` / `landing` / `u` | bentuk itu | bentuk dikunci pengguna |

Tangga lama yang tersimpan tanpa `shape` otomatis menjadi Otomatis begitu kode ini jalan. Tidak ada data yang ditulis, jadi migrasinya idempoten dan tidak perlu backup. Pilihan "Lurus" sekarang disimpan sebagai `straight`. Hasil pada data seed `public/data`: peringatan `stair_size` turun dari 12 menjadi 0.

## Editor

- Alat Tangga (T): klik dua kali di satu titik (atau klik lalu Enter, atau "Taruh di sini" di layar sentuh) membuat tangga ukuran nyaman dengan ujung bawah di titik itu. Arah dipilih yang muat di lantai.
- Menyeret kotak tetap bisa. Kotak yang terlalu kecil diperbesar sendiri dari titik klik pertama sejauh muat.
- Panel Properti menampilkan ringkasan netral, misalnya "Otomatis: U · 21 anak tangga · tanjakan 16,7 cm · injakan 30 cm · bordes 1,2 m". Bentuk: Otomatis (bawaan), Lurus, Bordes tengah, U. Tombol "Perbesar otomatis" hanya muncul kalau ada ukuran lebih besar yang muat di semua lantai.
- Pemeriksaan denah tidak lagi memberi peringatan ukuran tangga.

## Server dan MCP

- `server/mcpMap.ts` memakai `server/stairCalc.ts`. Tinggi basement bertanda, sama dengan `levelZ` di editor.
- `validate_map`: `stair_size` hanya untuk salinan yang punya lantai di atasnya dan hanya bila `tight`.
- `add_stair`: `shape` bawaan `auto`. Jejak boleh `polygon`/`polygonM`, atau cukup `atM` (titik ujung bawah) + `dir` opsional. Jejak `tight` diperbesar sendiri bila muat.

## Denah 2D

`src/stairPlan2d.ts`, per salinan lantai:
- Lantai paling bawah: lajur pertama digambar sampai garis potong (kira-kira 1,2 m), sisanya putus-putus. Panah NAIK.
- Lantai tengah: semua garis penuh, garis potong, panah NAIK dan TURUN.
- Lantai paling atas: panah TURUN sepanjang jalan, tanpa garis potong.
- Tangga U: garis jalan berbelok di tengah bordes, ada garis celah tengah.

## 3D

`src/components/storeys3d.ts`:
- Anak tangga sungguhan: tiap injakan berupa prisma dengan bawah bertangga (pelat miring 12 cm), bukan balok dari lantai.
- Bordes pelat 15 cm. Sisa lantai atas rata dengan pelat lantai atas.
- Pagar sederhana (jenis `rail`) setinggi 0,9 m di sisi terbuka.
- Pelat lantai atas dilubangi di atas tangga, jadi anak tangga teratas tidak lagi tertanam di pelat.
- Test: `tests/stairs3d.test.ts`, `tests/storeys3d.test.ts`.

## Tangga yang digambar terpotong (server/stairMerge.ts)

Data live GKT (12 Des 2026) menggambar satu tangga U sebagai beberapa tangga terpisah dengan rentang lantai yang sama.
Tiap potongan lalu dianggap naik satu lantai penuh sendiri, jadi tampilannya janggal.

| Pola | Contoh | Hasil sebelum | Dirakit menjadi |
|---|---|---|---|
| A: lajur 2 lantai + "Bordes" 1 lantai | GKT data awal: lajur 3,81 × 1,65 m, bordes 0,9 × 3,29 m | U mini 2 lajur 0,78 m di dalam lajur; bordes tidak tergambar | U 4,71 × 3,29 m, lajur 1,59 m, injakan 32 cm |
| B: 2–3 lajur + bordes digambar sebagai landai (ramp), lantai sama | GKT live, 3 inti × 7 pasang lantai | Landai 2,1 × 7,7 m naik 3,5 m (45%), U mini di tiap lajur, 72 peringatan ukuran | U per inti, celah tengah sesuai gambar (1,5–4,6 m), lajur 2,3–3,1 m |

Aturan perakitan (tanpa menulis data; editor, 2D, 3D, PDF, dan validator server memakai fungsi yang sama):
- Potongan harus di gedung dan lantai yang sama, saling menempel (celah ≤ 30 cm), dan sejajar.
- Pola B butuh ≥ 2 lajur, ≥ 1 bordes landai di satu ujung, dua pita lajur dengan celah di tengah, dan mengisi ≥ 70% kotak pembungkus.
- Dirakit hanya bila hasilnya lebih nyaman (kelas fit lebih baik) daripada potongan terburuk. Tangga yang sudah benar tidak berubah.
- Pola A: lajur yang digambar menjadi lajur pertama dan naik menuju bordes. Pola B: arah naik ikut mata angin, sama di semua lantai. Lari timur–barat mulai di lajur selatan, naik ke bordes setengah lantai, lalu lajur utara ke lantai berikutnya. Lari utara–selatan mulai di lajur barat. Potongan lain tidak digambar sendiri dan tidak diberi peringatan.
- Pola C (MST): tiap lajur digambar sebagai tangga satu lantai, "Lantai 1 – Lantai 2" di samping "Lantai 2 – Lantai 3" (sejajar, panjang hampir sama, celah ≤ 30 cm, bentuk Otomatis). Lajur cukup panjang untuk tangga lurus berbordes: tiap tangga tetap di lajurnya, arah bergantian. Lajur pendek: dua lajur jadi satu tangga U per lantai, lajur pertama = lajur tangga bawah. Lajur kembar (digambar dua kali) ikut diserap.
- Tangga kembar (rentang lantai bertumpuk dengan jejak sama, mis. "Lantai 5–6" di [4,5,6] dan [5,6]) digambar sekali per lantai.
- Panel editor menulis "Bagian dari tangga di sebelahnya" pada potongan yang diserap.
- `scripts/stair-data-fix.mjs` merancang ulang data tangga live lewat MCP (dry run dengan `--dry-run`, versi rollback otomatis): tiap inti tangga yang terpotong-potong, punya bordes landai, atau jauh terlalu besar diganti satu tangga U (lajur 1,5 m, celah 20 cm, injakan 30 cm) di dalam jejak lama. Lari timur–barat naik dari lajur selatan dengan bordes di timur; lari utara–selatan naik dari lajur barat dengan bordes di utara. Op MCP `move_stair` menggeser jejak satu tangga di semua lantainya.

Cek pada data live GKT: 21 tangga rakitan, 0 pasangan lantai yang tidak layak (sebelumnya 72 peringatan `stair_size`).

## Belum dikerjakan

- Pagar keliling lubang tangga di lantai paling atas.
- Tangga putar/spiral dan tangga L (bordes sudut) belum ada sebagai bentuk.
- Pemeriksaan visual di browser sungguhan belum dilakukan dari lingkungan cloud (tidak ada browser Chromium).
