# Editor peta: rombak UX (plan, menunggu persetujuan)

Tanggal 2026-12-10. Repo `/opt/campus-netmap`, base `alpha` @ `8857c73`. Branch kerja: `editor-ux` (dari alpha).
Mockup: `.scratch/editor-ux/editor-mockup.html` (+ `mockup-desktop-light.png`, `mockup-desktop-dark.png`, `mockup-phone.png`).
Bukti kondisi sekarang: `.scratch/editor-ux/evidence/*.png`. Skrip lab: `.scratch/editor-ux/tools/`.

Lab: container `netmap-uxlab` di `127.0.0.1:5210`, image `campus-netmap:alpha-tembok-8857c73`, data = salinan DB alpha (`VACUUM INTO`) di scratchpad sesi; tabel `users/sessions` dikosongkan, admin `uilab` dibuat ulang lewat env. Password lab ada di file scratchpad `tools/labpass`, tidak pernah masuk repo. Data alpha/beta/prod tidak disentuh.

---

## 1. Masalah (terukur, bukan opini)

### 1.1 Terlalu banyak permukaan yang berebut
Saat mengedit ada 7 permukaan sekaligus: panel editor kiri (4 tab), dok bawah, bilah opsi tangga di atas dok, bilah status, pita "Selesai" atas, inspektor kanan, pemilih lantai kanan. Ditambah sidebar aplikasi 260 px. Peta tinggal ±50 % layar (`evidence/06-select-all.png`).

### 1.2 Perintah ganda, nama tidak konsisten
| Gejala | Lokasi |
|---|---|
| Bantuan ada 2 tombol | dok `Toolbar.tsx:95` dan kaki panel `EditorPanel.tsx` (ToggleButton) |
| Tambah perangkat ada 2 jalur | dok (1–4) dan formulir tab Alat `ToolsTab.tsx:43-113` |
| Salin/Tempel/Duplikat ada 3 tempat | tab Alat, inspektor multi, menu klik kanan |
| "Potong" = 2 hal beda | "Potong ruangan" (split, S) vs "Potong" (Ctrl+X) |
| "Kunci" = 2 hal beda | Kunci ruangan (L) vs Kunci alat (Q) |
| "Samakan tinggi" vs "Samakan panjang" | registry `editorCoreActions.ts` vs tombol `SelectionInspector.tsx:125` |
| Petunjuk alat ditulis 3 kali | `TOOLS` di `ToolsTab.tsx:20`, bilah status, HelpPanel |

Akar masalah: registry aksi (`src/editorActions.ts`) hanya memberi makan menu klik kanan + palette. Dok, petunjuk, HelpPanel `SHORTCUTS/FEATURES`, dan rantai `if` di `editorShortcuts.ts:61-78` ditulis tangan terpisah, jadi pasti melenceng.

### 1.3 Primitif campur aduk
Di editor saja ada 5 gaya kontrol: Astryx `Button/IconButton/ToggleButton/TabList`, adapter `editor/controls.tsx` (menebak label dari children), kelas tangan `tb()/tbSel` di `Toolbar.tsx:12-20`, `<select>` native di dok, helper lama `seg/segBtn` di `ui.ts`. Checkbox 2 gaya (`Check` vs `label.chk` native, `StructureTab.tsx:348-349`). Teks tombol pakai awalan "+ ".

### 1.4 Cacat tata letak (lab 1440×900, terang)
- Dok meluap ke kanan: grid select dan urungkan/ulangi terpotong (`evidence/01-editor-struktur.png`). Breakpoint `min-[1200px]` membaca lebar viewport, bukan lebar area peta.
- Tab "Periksa" tersembunyi di balik panah gulir.
- Label segmen terpotong: "Ruan… Gedu…", "Rua… Kori…" (`evidence/06-select-all.png`).
- "4r·5p" tidak terbaca; kotak warna lantai kosong tanpa arti.
- Dua tombol putar 90° berikon sama.
- Mode tangga: 3 bilah bertumpuk di bawah (`evidence/07-stair-tool.png`).
- Inspektor multi: ikon rata/sebar membungkus ke 2 baris, tombol besar-besar seukuran aksi utama.

### 1.5 Baseline angka (lab, Chromium headless; dipakai relatif sebelum/sesudah)
| Metrik | Sekarang |
|---|---|
| Kontrol di dok | 24 |
| Tombol di halaman saat mode edit, tanpa pilihan (termasuk chrome aplikasi) | 49 |
| Lebar peta terlihat di 1440 (di antara panel) | tanpa pilihan ±856 px (59 %), dengan pilihan ±536 px (37 %) |
| Geser 17 objek pakai panah, 20× | 4,2 s total, 48 long task, frame p50 83 ms (12 fps) → ±200 ms per langkah |
| Seret pegangan pindah, 60 gerakan | frame p50 16,7 ms, 0 long task; belum terbukti objek benar-benar bergeser di headless, diukur ulang di P0 |
| Chunk JS editor (minified) | EditorPanel 168 KB + editorActions 62 KB + Toolbar 14 KB = 244 KB |

Sebab 200 ms per langkah belum dibuktikan. Dugaan: `useEditorCtx` (`editor/ctx.ts:19`) berlangganan seluruh `data`, jadi seluruh panel + inspektor render ulang tiap transaksi. Fase P6 mengukur dulu, baru memperbaiki.

---

## 2. Arah desain

Satu aturan per area (lihat mockup):
- **Atas kiri = di mana saya.** Pemilih gedung + segmen lantai (L1 L2 +) + tombol cari aksi (Ctrl+K).
- **Atas kanan = sesi.** Kolaborator, status simpan, urungkan/ulangi, Selesai.
- **Kiri = apa yang ada (Lapisan).** Pohon objek lantai aktif per jenis, cari, mata/gembok saat hover, baris "Periksa denah · N masalah" di kaki.
- **Kanan = apa yang sedang diubah (Properti).** Selalu ada. Tanpa pilihan: properti lantai + gedung + aksi tingkat lantai. Ada pilihan: properti objek + aksi kontekstual.
- **Bawah = alat.** Dok 10 alat + opsi alat aktif sebaris di dok yang sama. Bilah status: petunjuk di kiri, sakelar Snap/Grid/Ortho/Magnet di kanan, satu tombol bantuan.

Aturan visual (bukan selera, dicek detektor):
- Token `--color-*` saja, palet Kertas & Kobalt tidak diubah. Radius ikut `docs/ui-radius.md`.
- Tinggi kontrol: 42 px dok, 30 px baris panel, 44 px di `pointer-coarse`. Satu tinggi per peran.
- Huruf pintasan selalu tampil kecil (mono 9 px) di pojok tombol dok; segitiga pojok = alat punya varian.
- Aktif = isi kobalt + ikon putih. Sakelar (snap dll.) = titik status + teks, bukan tombol berwarna kedua.
- Angka `tabular-nums`, satuan sebagai sufiks redup di dalam isian; label isian bisa diseret (scrub) seperti Figma.
- Aksi di panel = baris berikon + pintasan di kanan, primitif yang sama dengan menu klik kanan dan palette. Tidak ada tombol "+ Teks".
- Tanpa label terpotong di 1280–1920 dan 390 px. Teks panjang pindah ke tooltip/`title`, bukan dipotong.
- Responsif (container query, bukan lebar viewport): kolom tengah < 700 px (mis. 1280 px: 1280 − 56 − 288 − 320 ≈ 616) → Lapisan menyempit jadi strip 44 px berisi tombol "Lapisan" yang membuka panel di slot yang sama (bukan overlay), dan opsi alat pindah ke baris kedua di permukaan dok yang sama. < 700 px lebar layar → tata letak ponsel. `[` sembunyikan Lapisan, `]` sembunyikan Properti (pintasan yang sudah ada).
- Tanpa overlay baru. Popover yang dipakai hanya yang sudah ada: menu klik kanan, palette Ctrl+K, tooltip, daftar pilihan (select). Varian alat tampil sebaris di dok, bukan flyout.

---

## 3. Peta pindah fitur (tidak ada yang hilang)

Uji `tests/editorHomes.test.ts` (P1) gagal bila ada aksi tanpa rumah atau nama ganda.

| Fitur | Sekarang | Sesudah |
|---|---|---|
| Pilih V, Ukur M, Pin isu | dok | dok (Pin dapat pintasan `I`) |
| Ruangan kotak B / poligon P | 2 tombol dok | 1 alat "Ruangan" + opsi sebaris Kotak/Poligon; B dan P tetap |
| Tangga T, Void O, Pintu D, Potong ruangan S | dok | dok; S diganti nama "Belah ruangan" |
| Kunci alat Q | tombol dok | opsi sebaris saat alat gambar aktif, nama "Tahan alat" |
| Opsi tangga (bentuk, tujuan, landai) | bilah melayang di atas dok | opsi sebaris di dok |
| Router/Switch/AP/Server 1–4 | 4 tombol dok | 1 alat "Perangkat" + segmen jenis sebaris; pintasan tetap 1–4 (tidak ada huruf baru: `a` dipakai ketik sudut saat menggambar, `editorShortcuts.ts:23`) |
| Kabel K, jenis kabel baru | dok + tab Alat | dok + opsi sebaris |
| Lebar pintu baru | tab Alat | opsi sebaris saat alat Pintu |
| Snap F3, Ortho F8, Magnet, Grid | dok (meluap) | bilah status kanan |
| Mode fokus X, Zoom F | dok | bilah status + pintasan; tetap di registry |
| Urungkan/Ulangi | dok | atas kanan |
| Bantuan ? | dok + kaki panel | satu tombol di bilah status; isinya digenerate dari registry |
| Selesai, Urungkan semua, status simpan, kolaborator/ikuti | pita atas + menu ⋮ | atas kanan (Urungkan semua tetap di menu ⋮ yang sama) |
| Data & riwayat, akun | kaki panel | menu ⋮ atas kanan → tampil di panel kanan (inline) |
| Gedung aktif, nama, gedung baru | tab Struktur | pemilih gedung atas kiri; nama + gedung baru di Properti (tanpa pilihan) |
| Mode Ruangan/Gedung/Lantai | segmen di tab Struktur (terpotong) | aksi "Ubah bentuk gedung/lantai" di Properti; mode gedung tetap memakai dok versi gedung |
| Fasad & kolom 3D, Gabung/hapus gedung | lipatan tab Struktur | bagian "Gedung" di Properti tanpa pilihan |
| Daftar lantai, ganti nama, urut naik/turun, hapus, warna | tab Struktur | segmen lantai atas kiri + bagian "Lantai" di Properti; urut/hapus/gabung di menu baris lantai |
| Tinggi lantai, redaman pelat, bentuk lantai | tab Struktur | Properti (tanpa pilihan) |
| Tambah lantai (posisi, salin denah, samakan ukuran) | formulir tab Struktur | tombol "+" segmen lantai → formulir sebaris di Properti |
| Gabung lantai | mode centang tab Struktur | aksi di Properti lantai |
| Denah latar (PlanPanel), Bayangan lantai bawah | tab Struktur / Alat | Properti lantai |
| Tambah perangkat cepat (formulir gedung+ruangan) | tab Alat | palette "Tambah perangkat ke ruangan…" + chip "Tambah di ruangan ini" di Properti ruangan |
| Rencana AP otomatis, Stamp, Rutekan semua kabel | tab Alat | Properti lantai → "Isi lantai" |
| Layer tampil/kunci per kategori (LayersPanel) | tab Alat | header grup di Lapisan (mata/gembok per grup + per objek) |
| Cari (ListTab) | tab Cari | kolom cari + pohon di Lapisan; `/` fokus cari, makna sama dengan `/` di mode lihat (`DigitalTwin.tsx:468`) |
| Periksa (CheckTab) + Perbaiki | tab Periksa | kaki Lapisan; klik = daftar masalah sebaris di Lapisan, Perbaiki tetap |
| Inspektor ruangan/perangkat/pintu/kabel/tangga | portal kanan / sebaris | Properti, disusun ulang per bagian |
| Rata & sebar, samakan ukuran, putar/balik, gabung Ctrl+J | inspektor multi | Properti multi: bar ikon satu baris + baris aksi |
| Ubah massal perangkat/kabel, sambung switch terdekat, isi port | inspektor | Properti multi (bagian sama) |
| Penomoran otomatis, larik, salin ke lantai, panjang sisi, rak | inspektor | Properti (bagian lipat, bawaan tertutup kecuali relevan) |
| Ganti nama F2 | isian inspektor | nama di header Properti + klik dua kali label di peta |
| Fitur GOAT F01–F27 dan editor-pro W1–W6 | tersebar | tidak berubah perilakunya; rumah UI mengikuti baris di atas |
| Menu klik kanan 3D, edit 3D (`twin3dEdit`) | ada | memakai primitif menu yang sama; alat 3D = subset dok (select/device/link/pin/ruler) |

---

## 4. Fondasi teknis

### 4.1 Registry jadi satu-satunya sumber
`EditorAction` (`src/editorActions.ts`) ditambah: `icon?: Icon`, `hint?: string` (petunjuk bilah status), `surfaces?: ('dock'|'options'|'status'|'menu'|'props')[]`, `when?: 'rooms'|'building'|'both'`. Alat jadi entri registry (`tool:<id>`).
Turunan otomatis: dok, opsi sebaris, menu klik kanan, palette, bilah status, HelpPanel, dan dispatcher pintasan (rantai `if` di `editorShortcuts.ts` dihapus, sisa kasus khusus seperti ketik ukuran tetap).
Uji: label unik, `keys` unik per mode, tiap aksi punya ≥1 `surfaces`, pintasan di HelpPanel = pintasan di dispatcher.

### 4.2 Satu primitif per peran (Astryx dulu)
| Peran | Primitif | Dihapus |
|---|---|---|
| Tombol alat dok | `ToolButton` (baru, kecil, di `editor/ui.tsx`) + Astryx `Tooltip` + `Kbd` | `tb()`, `TB`, `Tip`, `DockBelow` |
| Segmen | Astryx `SegmentedControl` (ikon + label, tanpa potong) | `seg`, `segBtn` di `ui.ts` |
| Angka | `NumScrub` (Astryx `NumberInput` + label seret) | `NumField` lama di editor |
| Pilihan | Astryx `Selector` | `<select>` native di dok & panel editor |
| Sakelar | Astryx `Switch` | checkbox `chk` native di editor |
| Baris aksi | `ActionRow` (dipakai Properti, menu klik kanan, palette) | tombol `secondary md` untuk aksi |
| Baris properti | `PropRow` (label 84 px + kontrol) | grid2/label campuran |
| Pohon Lapisan | Astryx `TreeList` (cek API saat P5; kalau tidak cocok, list ARIA `tree` sendiri) | `ListTab`, `LayersPanel` |
| Adapter | — | `editor/controls.tsx` (tebak label dari children) |

API Astryx dicek lewat skill `astryx` dan `node_modules` di container, bukan ditebak.

### 4.3 Data
Hanya UI. Tidak ada field baru, tidak ada migrasi. Preferensi per pengguna (lebar panel, jenis perangkat terakhir, grup lipat) di `localStorage` dengan try/catch. Kalau ternyata butuh data, berhenti dan ikuti aturan migrasi + uji kering.

---

## 5. Kecepatan kerja (yang benar-benar menghemat klik)
1. Huruf pintasan selalu terlihat di dok (belajar sambil kerja).
2. Properti selalu terbuka di kanan: tidak ada lagi "Tab ← / Properti →" bolak-balik.
3. Label isian bisa diseret; Tab/Shift+Tab pindah isian; Enter di peta = fokus isian pertama; Esc = kembali ke peta.
4. Klik dua kali label ruangan/perangkat di peta = ganti nama di tempat.
5. Chip "Tambah di ruangan ini" (AP/Switch/Pintu/Tangga): 1 klik, perangkat masuk ke ruangan + terpilih.
6. Menu klik kanan berikon, kontekstual per jenis objek, urutan sama dengan Properti.
7. `/` fokus cari Lapisan; klik baris = pilih + zoom; Shift = tambah pilihan.
8. Palette Ctrl+K menampilkan pintasan tiap aksi (sudah ada grup Editor; disamakan dengan registry baru).

---

## 6. Fase (tiap fase bisa dirilis ke alpha sendiri)

| Fase | Isi | Selesai bila |
|---|---|---|
| **P0 Harness + perbaikan cepat** | Skrip tugas Playwright (gambar + namai ruangan, taruh AP di ruangan, kabel AP→switch, tambah lantai, perbaiki 1 masalah Periksa, ubah bentuk gedung) yang menghitung klik, ketukan, jarak kursor; skrip perf (nudge + seret); detektor potong/luap (pakai ulang `layout-polish/tools/detect.js`). Perbaikan: dok pakai container query, tab Periksa terlihat, label segmen tidak terpotong, satu tombol bantuan, "4r·5p" jadi "4 ruangan · 5 perangkat" di tooltip, ikon putar kiri/kanan beda, swatch kosong diberi arti, hapus awalan "+ ", nama: Belah ruangan / Potong, Tahan alat / Kunci, Samakan tinggi→panjang konsisten. | Angka baseline tersimpan di `.scratch/editor-ux/baseline.json`; detektor 0 temuan di editor 1280/1440/1920 |
| **P1 Registry** | §4.1. Alat, petunjuk, HelpPanel, dispatcher dari registry. | `editorHomes.test.ts` hijau; tidak ada perubahan perilaku pintasan (uji dispatcher lama vs baru) |
| **P2 Primitif + dok + status + atas** | §4.2 untuk dok; dok 10 alat + opsi sebaris; bilah status dengan sakelar; urungkan/ulangi + Selesai ke atas kanan; pemilih gedung + lantai ke atas kiri; bilah tangga dihapus. | Dok muat tanpa gulir di setiap lebar ≥ 1280 (aturan §2 responsif); 0 `<select>` native di dok |
| **P3 Properti kanan** | Panel kanan permanen; isi tanpa pilihan (lantai + gedung + "Isi lantai"); inspektor per jenis disusun ulang dengan `PropRow`/`NumScrub`/`ActionRow`; tab Alat dihapus. | Semua baris tabel §3 berstatus "Properti" bisa dijangkau (uji Playwright); tab Alat dan Struktur hilang |
| **P4 Lapisan kiri** | Pohon + cari + mata/gembok + kaki Periksa; tab Cari/Periksa/Struktur dihapus; sidebar aplikasi otomatis jadi rail 56 px saat edit. | Tidak ada TabList di editor; lebar peta terlihat di 1440 dengan pilihan ≥ 760 px (sekarang ±536), tanpa pilihan ≥ 760 px (sekarang ±856, turun ±80 px demi Properti yang selalu ada; `[`/`]` menyembunyikan panel untuk peta penuh) |
| **P5 Menu klik kanan + kecepatan** | §5 butir 3–8. | Klik per tugas inti turun ≥ 50 % vs baseline (skrip P0) |
| **P6 Ringan** | Profil nudge dulu; pecah `useEditorCtx` jadi selector per bagian; lazy-load bagian berat (rencana AP, denah latar, penomoran). | Nudge 17 objek ≤ 16 ms per langkah, 0 long task; chunk editor ≤ 244 KB (target −20 %) |
| **P7 Sapu akhir** | Ponsel (dok atas bisa digeser + lembar bawah Properti/Lapisan), 3D, mode gedung, tema gelap, keyboard saja, `pointer-coarse`, kontras. Deploy alpha. | Detektor 0 temuan di 390/768/1280/1440/1920 × terang/gelap; axe 0 pelanggaran serius di editor |

Gerbang tiap fase (wajib, di docker `node:22`): `npm ci && npm run typecheck && npm run lint && npm test` (suite penuh), skrip tugas + perf + detektor di lab, screenshot sebelum/sesudah, `graphify update .`. Deploy alpha mengikuti prosedur biasa: tag image lama `alpha-prev-<ts>`, backup DB `VACUUM INTO`, buat ulang container, cek jumlah objek sama. Beta/prod hanya kalau diminta.

Commit: pesan Bahasa Indonesia gaya repo, tanpa trailer AI, `git add` path eksplisit (`.scratch/` dan `public/data` tidak ikut).

---

## 7. Arti "100× lebih mudah, cepat, ringan" dalam angka
100× tidak bisa diukur jujur sebagai satu angka. Yang dijanjikan dan diukur:
- **Lebih mudah:** dok 24 → 10 kontrol; jumlah kontrol per keadaan (tanpa pilihan, 1 ruangan, multi) dihitung di P0 dan dibandingkan sesudahnya; tiap aksi punya satu nama dan satu rumah utama; 0 label terpotong.
- **Lebih cepat (kerja):** klik per tugas inti −50 % atau lebih, diukur skrip yang sama sebelum/sesudah.
- **Lebih cepat (mesin):** geser objek dengan panah dari ±200 ms ke ≤ 16 ms per langkah (±12×).
- **Lebih ringan:** chunk editor tidak membesar, target −20 %.

## 8. Risiko
- Memindah UI besar bisa mematahkan tes yang memakai label/role lama (mis. `tests/contextMenu3d.test.tsx`): diperbarui di fase yang sama, tidak dihapus.
- Pengguna yang sudah hafal tata letak lama: pintasan keyboard tidak berubah. Tambahan hanya `I` (Pin isu; `i` tanpa modifier kosong di seluruh `src`) dan `/` di mode edit (makna sama dengan mode lihat).
- Astryx `TreeList`/`NumberInput` mungkin tidak pas: dicek di awal P3/P4, cadangan primitif kecil sendiri.
- Ukuran pekerjaan besar (±7 fase). Tiap fase berdiri sendiri, jadi bisa berhenti di fase mana pun tanpa editor setengah jadi.

## 9. Keputusan yang perlu pemilik
1. **Tata letak:** A = Lapisan kiri + Properti kanan (mockup, rekomendasi) atau B = satu panel kanan dengan tab Lapisan | Properti (peta lebih lebar ±276 px, tapi bolak-balik tab lagi).
2. **Sidebar aplikasi saat edit:** otomatis jadi rail ikon 56 px (rekomendasi) atau tetap lebar.
