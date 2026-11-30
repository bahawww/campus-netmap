# Plan agy-nadhif-sonnet — Topologi + Admin + Laporan (functional UX)

Lensa: Topology.tsx, src/topology/*, Access.tsx, Laporan.tsx, report.ts, login/versi/backup/audit. Planning only. Skill intent: hallmark, design-taste-frontend, anti-slop. Copy tetap Indonesia.
Ringkas: halaman Topologi **tidak mengikuti tema** (hardcode slate/white/violet), sedangkan Access/Laporan sudah pakai token formwork. Itu temuan terbesar.

## A. Temuan (file:baris)

### Topologi
| # | Sev | Temuan | Lokasi |
|---|---|---|---|
| T1 | P0 | Tidak ada dark mode. Root `bg-white`, kartu `bg-white border-slate-200 text-slate-900`, frame `bg-slate-50`, panel info `text-slate-700`. Hanya MiniMap yang baca `dark`. Mode gelap = kanvas putih menyilaukan + toolbar floating tak terbaca. | Topology.tsx:71, 90, 91, 497, 450, 483, 337 |
| T2 | P0 | Status hanya dibedakan merah vs hijau (titik 10px) → buta warna merah/hijau gagal. Hijau `bg-emerald-600` vs merah `bg-red-600`. Hanya DOWN yang punya teks. UP tak punya bentuk/teks. | :75, :77 |
| T3 | P0 | Warna hardcode di 12+ tempat: ACCENT router `#d9480f`, switch `#1971c2`, server `#7048e8`, ap `#2f9e44`; KIND_COLOR; RING_COLOR ungu; HEALTH_COLOR; `#e03131`, `#f59f00`, `#1a63f5` untuk highlight. Tak ada satupun token. Ungu `#7048e8` dipakai untuk server DAN ring DAN pola → makna ganda. | :28-33, :48, :71, :123, :127 |
| T4 | P1 | Kartu 196×76 sarat: nama + chip tipe + chip DOWN + ikon peran + IP + lokasi + port + AP dalam 11px/9px. Teks 9px (`text-[9px]`) di bawah batas baca. Baris "lokasi" mengulang nama frame gedung (sudah ada di frame). | :71-87, :77, :79 |
| T5 | P1 | Ikon peran/pola pakai glyph Unicode `⟳ ⧉ ✱ ═ ⋔ ↔` + `✕ ⤢ ↓ → ▾ ▸` sebagai ikon. Render beda tiap font, tak terbaca screen reader, rawan "emoji icon" slop. Ganti lucide (`RefreshCw`, `Network`, `Star`, `Minus`, `GitFork`, `ArrowLeftRight`, `X`, `Maximize2`). | :36, :78, :345, :459-465, :484 |
| T6 | P1 | Toolbar floating satu baris `flex-wrap justify-center` memuat: cari, arah, per gedung, AP, label kabel, fit, "Topologi: …", 6 chip pola, teks sorotan. Di <1100px pecah jadi 3-4 baris & menutupi kanvas. Chip pola berwarna ungu+border status = 2 sinyal di satu elemen. | :450-481 |
| T7 | P1 | Chip pola: klik siklus "semua → satu per satu → mati" tanpa petunjuk selain `title` (tooltip tak ada di sentuh). Daftar detail pola hanya di tooltip & `<small>` panjang bisa overflow. | :435, :471-478 |
| T8 | P1 | Legenda kiri-bawah menumpuk dengan MiniMap kanan-bawah dan panel info (`bottom-14 left-3`) → tabrakan saat panel info + legenda terbuka. Legenda tak memuat: status UP/DOWN/tak dipantau, sorotan jalur/dampak, label kartu. Legenda tipe memakai kotak berwarna padahal kartu menunjukkannya sebagai chip. | :341, :483-491 |
| T9 | P1 | Zoom: `fitView maxZoom 1.2`, `minZoom 0.08` — pada 80+ perangkat, kartu 196px diperkecil sampai teks tak terbaca tapi tetap dirender penuh. Tak ada level-of-detail. Tak ada kontrol zoom (+/−/1:1), hanya tombol "⤢". `onlyRenderVisibleElements` baru aktif >150 node. | :331, :465, :148 |
| T10 | P1 | Klik kartu = info, klik 2× = buka peta; tapi klik kosong juga reset, dan dalam mode `sim` klik = toggle mati. Mode sim tak punya indikator di kanvas (hanya store). Pengguna tak tahu kenapa klik tidak membuka info. | :332 |
| T11 | P1 | Dim fokus `opacity-20` pada kartu + `0.12` pada kabel: saat cari, hasil tak cocok nyaris hilang; kontras kartu redup tidak ada artinya bagi baca. Pencarian tak menampilkan "tak ada hasil" selain angka `0 cocok`. | :69, :129, :457 |
| T12 | P2 | Aksesibilitas: kartu punya `ariaLabel` tapi `focusable:false` pada edge/frame dan `elementsSelectable={false}` → navigasi keyboard ke info tidak jelas; tidak ada alternatif tabel topologi. Tooltip `title` SVG tak bisa diakses keyboard. | :218, :253, :330 |
| T13 | P2 | Label kabel hanya muncul via toggle "Label kabel" (semua atau tidak sama sekali) atau hover. Tak ada filter jenis kabel (UTP/Fiber/Wireless). | :130, :464 |
| T14 | P2 | `sm:hidden` legenda, `hidden sm:flex`: di layar sempit legenda tersembunyi default. OK, tapi tombol "Legenda ▸" kecil & tanpa 44px target. | :484 |
| T15 | P2 | Layout: `NODE_W 196/NODE_H 76`, `GAP 32`, `LANE_GAP 72`, sisir `COMB_ROWS 4`. Struktur bagus (jalur per gedung, sisir untuk AP). Rumus tidak perlu diubah, hanya tambah mode kartu ringkas (lihat B-T3). | layout.ts:25-39 |

### Laporan / ekspor
| # | Sev | Temuan | Lokasi |
|---|---|---|---|
| L1 | P0 | Dua "laporan" terpisah tak terhubung: halaman `/laporan` hanya SLA (CSV + Cetak browser). PDF denah/Excel inventaris/label QR (report.ts) tak ada di halaman itu — tersebar (kemungkinan di Toolbar). Pengguna cari "Laporan" tak menemukan Excel/PDF. | Laporan.tsx:55-56; report.ts:43, 76(exportPdf), 110 |
| L2 | P0 | Tombol Cetak = `window.print()` pada seluruh app shell; hanya `print:hidden` pada toolbar. Rail/header Shell ikut tercetak kecuali ada CSS print di tempat lain (cek `index.css` `@media print`). Tidak ada kop laporan (judul, periode, tanggal cetak, target). | Laporan.tsx:56 |
| L3 | P1 | Ekspor tanpa umpan balik: `exportXlsx`/`exportPdf` async dan dimuat dinamis (jspdf besar). Tombol tak punya state "memproses", tak ada penanganan error (promise tak ditangkap), PDF besar bisa terasa macet. | report.ts:43-54, 76-106 |
| L4 | P1 | PDF hardcode warna `#d9480f/#1971c2/#2f9e44/#7048e8` (selaras dengan topologi) dan header tabel `[54,79,199]` (biru ungu) — beda dari palet baru; status DOWN tak digambar di denah PDF (hanya jenis). | report.ts:73, 100, 103 |
| L5 | P1 | Satu-satunya periode 7/30 hari; tak ada rentang kustom, tak ada filter gedung/ambang. Target SLA ditampilkan tapi tak bisa diubah. | Laporan.tsx:15, 53 |
| L6 | P1 | Tabel SLA: baris di bawah target ditandai warna kuning (`TONE_SURFACE.warning`) + teks warning; tidak ada urutan/sort, tidak ada bar uptime. Kolom "Cakupan data" rendah (data jarang) tak diberi peringatan — uptime 100% dari 5% cakupan menyesatkan. | Laporan.tsx:27-31, 691 |
| L7 | P2 | `Gagal memuat laporan` tanpa tombol coba lagi (hanya "muat ulang halaman"). | Laporan.tsx:76 |
| L8 | P2 | CSV: BOM + CRLF bagus, sanitasi rumus ada (`csvCell`). Tapi `exportSlaCsv` tak lewat `csvCell` untuk nama gedung/perangkat (baris 5 report.ts) → injeksi rumus mungkin (nama diawali `=`). | report.ts:63-70 |

### Akses / audit / versi / login
| # | Sev | Temuan | Lokasi |
|---|---|---|---|
| A1 | P0 | Halaman Akses hanya-baca. "Kelola di halaman Pengguna (/admin)" — tautan teks biasa, bukan tombol; /admin, /account, /login, /logout adalah halaman server di luar SPA (Shell.tsx:81) → gaya, tema, dan tipografi **berbeda total** dari app. Dua UI untuk satu fungsi. | Access.tsx:60; Shell.tsx:81-95 |
| A2 | P0 | Login (`/login`) halaman server (`authed` → `location.assign('/login')`, live.ts:36). Tidak ada `returnTo`: setelah masuk kembali ke `/` bukan halaman semula (perlu dicek server/auth.ts). Sesi habis di tengah edit → layar pindah mendadak, perubahan belum tersimpan hilang. | live.ts:36; Shell.tsx:81 |
| A3 | P1 | Akses: tabel pengguna tanpa pencarian/filter peran; status "Aktif/Nonaktif" teks datar (BadgeDot dipakai untuk peran tapi tidak untuk status); `opacity-60` pada baris nonaktif menurunkan kontras di bawah AA. | Access.tsx:66, 74 |
| A4 | P1 | Log audit: kolom sempit (kartu `lg:col-span-4`) 560px scroll, hanya 100 entri, tak ada filter (aksi/pengguna/gagal), tak ada ekspor, `login.gagal` tidak ditandai warna/ikon. Waktu hanya `HH:mm` bila hari ini, tanpa tanggal untuk tooltip. Seharusnya lebar penuh sebagai tabel. | Access.tsx:93-107, 41 |
| A5 | P1 | Hierarki info terbalik: log audit (paling penting untuk keamanan) paling kecil; ringkasan `StatStrip` 4 angka = pola "KPI strip" generik. "Peran dan izin" teks panjang tak berstruktur → matriks izin (centang) lebih jelas. | Access.tsx:53-58, 83-92 |
| A6 | P1 | Error dan denied muncul sebagai Card kosong tanpa aksi. "Hanya admin" tak menawarkan kembali / hubungi admin. Hasil `get()` menelan semua error jadi `null`; `Promise.all` — satu gagal = seluruh halaman 'error'. | Access.tsx:31-36, 50-51 |
| V1 | P1 | Versi data (HistoryPanel): ada konfirmasi pulihkan yang bagus (menyimpan kondisi sekarang dulu). Tapi panel kecil `h3`, `text-slate-500` (tak dark-aware), pesan status `setMsg` tanpa `aria-live`, tak ada diff/ringkasan perubahan antar versi, tak ada indikator "versi saat ini". Backup (server/backup.ts) tak punya UI sama sekali kecuali baris audit `backup` / `backup.gagal`. | HistoryPanel.tsx:18-49; Access.tsx:22 |
| V2 | P2 | `/api/versions` `.json()` tanpa cek `r.ok` → bila 403/500 hasil bukan array, `vers?.length` bisa error. | live.ts:94 |

## B. Proposal

### B1. Palet (ganti total; token formwork `--fw-*` di tokens.css:55-100)
Arah (Hallmark): netral hangat-dingin tipis, **satu** aksen biru-baja, status memakai hue yang tetap terbedakan untuk buta warna lewat **bentuk + teks**, bukan hue saja. Tidak ada ungu/gradien. Server tak lagi ungu.

| token | Light | Dark |
|---|---|---|
| bg | `#F6F5F2` | `#0F1317` |
| surface | `#FFFFFF` | `#171C21` |
| surface-2 | `#EDEBE6` | `#1F262C` |
| fg | `#1B1F24` | `#E8EAED` |
| muted | `#4F565E` | `#9BA3AB` |
| subtle | `#6B727A` | `#7C858E` |
| border | `#DAD7CF` | `#2A3239` |
| border-strong | `#B9B5AA` | `#3E4850` |
| accent | `#1F5FA8` | `#6BA6E8` |
| success | `#1B7A4B` | `#4CC38A` |
| warning | `#9A5B00` | `#E0A030` |
| error | `#B3261E` | `#F2716A` |
| surface-accent | `#1F5FA8` @10% = `#E4ECF6` | `#6BA6E8` @14% = `#1B2A3B` |
| surface-success | `#E2F1E8` | `#16291F` |
| surface-warning | `#F6EAD3` | `#2E2412` |
| surface-error | `#F7E1DF` | `#321A19` |
| chart 1 (accent) | `#1F5FA8` | `#6BA6E8` |
| chart 2 | `#0E7C86` (teal) | `#4FC1C9` |
| chart 3 | `#7A4E9E` | `#B79AE0` — pakai hemat, hanya grafik |
| chart 4 | `#B04A00` | `#E8935A` |
| chart 5 | `#5C6670` (abu) | `#8D98A3` |

Kontras terhitung (WCAG, diukur dengan skrip):
- Light: fg/bg 15.19, fg/surface 16.56; muted/bg 6.82, /surface 7.43; accent/bg 5.91, /surface 6.44; success 4.90/5.34; warning 4.98/5.43; error 6.00/6.54. Semua ≥ AA (4.5).
- Dark: fg/bg 15.48, /surface 14.23; muted 7.30/6.71; accent 7.32/6.73; success 8.42/7.74; warning 8.21/7.55; error 6.52/6.00. Semua ≥ AA, bahkan AAA untuk teks biasa.
- Teks kecil di atas surface tinted (surface-warning, dll.) pakai warna status penuh; periksa ulang saat implementasi (perkiraan ≥ 4.5).

Status tak boleh bergantung hue: UP = lingkaran **terisi** + teks "UP" opsional, DOWN = **segitiga/kotak terisi** + label "DOWN" selalu, tak dipantau = lingkaran **berlubang**. Di peta pakai pola sama.

### B2. Topologi: tata letak, gaya, pengelompokan, legenda, zoom

**Token (P0).** Hapus ACCENT/KIND_COLOR/RING_COLOR/HEALTH_COLOR hardcode (Topology.tsx:28-33, 48) → CSS var `--topo-*` di tokens.css, light+dark. Kartu/frame/komb pakai `bg-(--color-surface)`, `border-(--color-border)`, `text-(--color-fg)`. Root `bg-(--color-bg)` (:497). MiniMap & Background ambil warna dari var (hapus cabang `dark ? : `, :337).
Tipe perangkat TIDAK lagi pakai 4 warna pelangi. Bedakan tipe lewat **ikon + bentuk kartu** (lucide `Router`, `Network`/`Split`, `Server`, `Wifi`), warna netral. Warna dicadangkan untuk **status** dan **jenis kabel**.

**Kartu (P1).** Dua tingkat detail (LOD) berdasarkan zoom (`useStore(s=>s.transform[2])`):
- zoom ≥ 0.7: kartu penuh 196×64: baris 1 ikon tipe + nama (13px, medium) + status (ikon bentuk + "DOWN" jika down); baris 2 IP mono 11px · `used/ports`; hapus baris lokasi (frame sudah memberi gedung); badge "N AP" jadi chip kecil di kanan baris 2.
- 0.35–0.7: kartu ringkas: ikon + nama saja (tinggi 32), tanpa teks 9-11px.
- < 0.35: kotak 14px berwarna status, nama frame gedung diperbesar (counter-scale). Hilangkan label kabel.
Ubah NODE_H di layout.ts jika kartu penuh 64; LOD ringkas cukup memakai bounding box penuh agar tak menggeser layout.
Hapus teks `text-[9px]`; minimum 11px.

**Frame & pengelompokan (P1).** Frame gedung: hapus `rounded-2xl`, pakai `rounded-md border border-(--color-border) bg-(--color-surface)` dengan header strip: nama gedung (14px medium) + `N perangkat` + ringkasan status ("2 DOWN" bila ada, error color). Frame ring: garis putus 1px warna accent muda, bukan ungu `border-2 violet-300` + glow stroke 10px `strokeOpacity .16` (:127 = glow). Hapus glow ring; tampilkan ring lewat strip label di pojok + garis tebal 2px accent pada kabelnya.
Tambah pilihan pengelompokan: Per gedung (sekarang) · Per lantai · Tanpa (checkbox "Per gedung" → segmented 3 opsi). Lantai butuh `group` = `${building}:${level}` pada TNode (:380) dan label `floorName`.

**Kabel (P1).** UTP abu-biru netral `--topo-utp`, fiber = oranye-ocher `--topo-fiber` **tebal 2.5**, wireless = putus-putus (sudah, pertahankan). Jenis harus bisa dibedakan tanpa warna: UTP 1.5 solid, fiber 2.5 solid, wireless 1.5 dash `7 5`. Ujung DOWN: merah `--color-error` + dash-dot `2 4` agar beda dari wireless. Highlight jalur = accent 3.5; dampak = error 3.5 (hapus kuning `#f59f00`, menyaingi warning).

**Toolbar (P1).** Pecah jadi dua zona tetap (bukan floating tengah):
1. Bilah atas 40px, rata kiri: Cari (kiri) · Tata letak (Segmented: ↓ / → pakai ikon lucide `ArrowDown/ArrowRight`) · Kelompok (Segmented 3 opsi) · menu "Tampilan" (popover berisi checkbox AP, label kabel, jenis kabel).
2. Strip pola di bawahnya (kolaps ke satu tombol "Pola (6)" di <900px): tiap chip = ikon lucide + nama + jumlah + titik status berbentuk. Detail pola dipindah dari tooltip ke panel samping kanan (bukan `<small>`), jelas bisa dibaca di sentuh.
Kontrol zoom: kelompok vertikal kanan-atas: `+`, `−`, `Pas`, `1:1`, `Fokus pilihan`. Gunakan `<Controls showInteractive={false}>` bawaan xyflow, distyle token.

**Panel info (P1).** Pindahkan dari `absolute bottom-14 left-3` (tabrak legenda) ke panel samping kanan tetap 320px, menggeser MiniMap ke dalamnya. Isi: nama, status, IP, lokasi (gedung · lantai · ruang), port, kabel daftar singkat, tombol: Buka di peta (primer), Jejak jalur, Dampak jika mati. Tutup dengan Esc (sudah ada, :183) + tombol X lucide.

**Legenda (P1).** Satu kartu lipat di kiri-bawah, selalu bisa dibuka lewat tombol "Legenda" (bukan `sm:hidden`): bagian Status (UP/DOWN/Tak dipantau dengan bentuk), Kabel (UTP/Fiber/Wireless/Ujung DOWN dengan sampel garis nyata), Sorotan (jalur/dampak/ring), Interaksi (klik/klik 2×/Esc). Teks ringkas satu baris tiap item.

**Zoom (P1).** `fitView padding 0.12 maxZoom 1` (turunkan dari 1.2), `minZoom 0.15`. Aktifkan `onlyRenderVisibleElements` selalu bila node > 60 (bukan 150). Double-click zoom tetap off, tambah `zoomOnScroll` + `panOnScroll` pilihan: Ctrl+scroll zoom, scroll biasa pan (hindari "page trap"). Setelah pencarian, `fitView` otomatis ke hasil bila ≤ 12 cocok (sekarang hanya Enter, :444). Simpan viewport per `canvasKey` di sessionStorage.

**Sim mode (P1).** Tampilkan banner di kanvas "Mode simulasi: klik perangkat atau kabel untuk mematikan · Selesai" dengan hitungan terdampak. (`sim` dari useAnalysis, :177, :332).

**Aksesibilitas (P2).** Tambah tombol "Lihat sebagai tabel" (daftar perangkat + tetangga + status) untuk pengguna keyboard/pembaca layar; fokus ring 2px accent pada kartu; `aria-live` untuk jumlah hasil cari.

### B3. Admin / Akses

1. **(P0)** Satukan UI: bawa kelola pengguna (tambah, ubah peran, reset sandi, nonaktif, hapus) ke SPA di `/akses` memakai API yang sama dengan `/admin`; `/admin` redirect ke `/akses`. Alternatif minimal: sampai itu selesai, ubah tautan "/admin" jadi tombol primer "Kelola pengguna" dan restyle halaman server dengan token baru (shared CSS var file).
2. **(P0)** Login: restyle `/login` dengan token yang sama (satu file CSS dibagi), bahasa Indonesia, field jelas, pesan error "Nama pengguna atau kata sandi salah" (tanpa membedakan), `autocomplete=username/current-password`, tombol tampil-sandi, `returnTo` aman (hanya path relatif). Sesi habis: tampilkan dialog "Sesi berakhir, masuk lagi" di atas halaman (tanpa kehilangan editan) sebelum redirect; ganti `location.assign('/login')` (live.ts:36) dengan `/login?next=<path>`.
3. **(P1)** Log audit jadi tabel penuh di bawah ringkasan: kolom Waktu (tanggal + jam, tooltip ISO), Pengguna, Aksi (chip dengan ikon: `login.gagal`/`backup.gagal` = error, `pengguna.*` = accent, lainnya netral), Target, Detail. Filter: aksi, pengguna, "hanya gagal"; paginasi/muat lebih; ekspor CSV (lewat `csvCell`).
4. **(P1)** Tabel pengguna: kolom Status dengan BadgeDot (sukses/netral), hapus `opacity-60` (:66) ganti teks muted + label "Nonaktif"; filter peran + cari; tindakan per baris di menu "⋯" (lucide `MoreHorizontal`).
5. **(P1)** Ganti `StatStrip` 4 angka dengan satu baris ringkas teks ("12 pengguna · 3 admin · 5 aktif 24 jam · 2 gagal masuk"), highlight hanya "gagal masuk" bila > 0 → mengurangi pola KPI generik.
6. **(P1)** "Peran dan izin" → matriks izin kecil (baris izin × kolom peran, centang dengan ikon `Check` + teks sr-only).
7. **(P1)** Error/denied: kartu dengan aksi (Coba lagi / Kembali ke peta). Pisahkan fetch pengguna dan log (`Promise.allSettled`) agar satu gagal tidak mengosongkan keduanya (Access.tsx:41).
8. **(P1)** Versi data: pindahkan ke halaman/panel "Versi & backup" bersama audit: daftar versi (label, waktu, penulis, jumlah perubahan), penanda "versi saat ini", tombol Pulihkan (dengan konfirmasi sekarang), tombol "Buat backup sekarang" + daftar backup server (butuh endpoint list di server/backup.ts). Pesan hasil `aria-live="polite"`. Cek `r.ok` di `api.versions` (live.ts:94).

### B4. Laporan

1. **(P0)** Halaman Laporan jadi pusat ekspor: tiga bagian — (a) SLA (sekarang), (b) Inventaris: tombol "Excel" (exportXlsx), "PDF denah" (pilih gedung), "Label QR" (pilih gedung), (c) Riwayat kejadian CSV (exportEventsCsv). Satu tempat, satu bahasa.
2. **(P0)** Cetak: `@media print` sembunyikan Shell (rail/header/crumb), tambah kop: "Laporan SLA — {periode} — dicetak {tanggal}" + target. Cek print CSS di index.css.
3. **(P1)** Tombol ekspor async: state `memproses…` (disable + spinner lucide `Loader2`), `try/catch` → toast/inline error "Gagal membuat PDF". Muat jspdf hanya saat klik (sudah).
4. **(P1)** Tabel SLA: urut default dari uptime terendah; header bisa disortir; bar uptime tipis berwarna sesuai status (hijau ≥ target, kuning < target, merah < target−1) **plus teks**; kolom "Cakupan" < 80% beri ikon peringatan + tooltip "Uptime kurang andal: data hanya X%".
5. **(P1)** Periode: tambah rentang kustom (dari–sampai) dan "24 jam"; filter gedung; target SLA tampil dengan tautan ubah (admin).
6. **(P1)** PDF: ganti DEV_COLOR/header tabel dengan palet baru (tabel header `#1F5FA8`/teks putih; cetak = light); gambar status DOWN pada denah (kotak merah + label), legenda memuat bentuk status; footer nomor halaman & tanggal.
7. **(P2)** Sanitasi `csvCell` di `exportSlaCsv` (report.ts:63-70).
8. **(P2)** Error: tombol "Coba lagi" (Laporan.tsx:76).

## C. Urutan 10 aksi teratas

1. Tokenisasi palet baru (tokens.css light+dark) — dasar semua halaman. (P0)
2. Topologi: hapus semua hex/slate/white hardcode, patuhi tema + dark mode (T1, T3). (P0)
3. Status tidak bergantung warna: bentuk + teks pada kartu topologi, peta, tabel (T2). (P0)
4. Topologi: ganti glyph Unicode dengan lucide; kartu 2 tingkat LOD; teks ≥ 11px (T4, T5, T9). (P1)
5. Topologi: toolbar dua zona + panel info kanan + kontrol zoom + legenda lengkap (T6-T8). (P1)
6. Satukan UI admin/login ke SPA/token yang sama; `returnTo`; dialog sesi habis (A1, A2). (P0)
7. Audit jadi tabel penuh + filter + ekspor; error terpisah dengan aksi (A3-A6). (P1)
8. Laporan: pusat ekspor (Excel/PDF/QR/CSV) + print CSS + kop + state memproses/error (L1-L3). (P0/P1)
9. Tabel SLA: sort, bar uptime berbentuk+teks, peringatan cakupan rendah, rentang kustom (L5, L6). (P1)
10. Versi & backup: panel gabungan, penanda versi saat ini, backup manual, `aria-live`, cek `r.ok` (V1, V2). (P1)

## D. Pertanyaan untuk owner

1. Boleh memindahkan `/admin`, `/login`, `/account` (halaman server) ke SPA? Atau cukup restyle dengan CSS token bersama?
2. Apakah tipe perangkat boleh dibedakan hanya oleh ikon/bentuk (netral), bukan 4 warna? (rekomendasi: ya)
3. Pengelompokan topologi: cukup "per gedung" + "per lantai", atau perlu juga "per VLAN/segmen"? (tak ada datanya sekarang)
4. Target SLA (sekarang dari server) boleh diubah dari UI oleh admin?
5. Perlu UI backup (daftar/unduh/restore backup file) atau cukup versi data + audit? Server/backup.ts perlu endpoint baru.
6. Ekspor PDF: tetap landscape denah per lantai, atau tambah laporan ringkas satu halaman (SLA + insiden) untuk manajemen kampus?
7. Aksen biru-baja `#1F5FA8` / `#6BA6E8` setuju, atau owner punya warna institusi kampus?

Catatan batas: server/auth.ts, halaman /login & /admin tidak ada di `src/` dan belum saya baca; temuan A1/A2 berbasis referensi di Shell.tsx:81-95 dan live.ts:36 — perlu dikonfirmasi saat implementasi. Baris numerik di bagian report.ts dan HistoryPanel adalah perkiraan (±5 baris) karena potongan baca.
