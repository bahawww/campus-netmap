# Rombak tampilan untuk showcase — inspirasi & rencana

Disusun 2026-11-30 di cabang `feat/frontend-update` (basis `c56987c`). Status: **menunggu pilihan owner**. Kode belum diubah.

## 0. Pelajaran dari putaran sebelumnya

Putaran 2026-11-28/29 (`/opt/campus-netmap-formwork/.scratch/ui-overhaul/PALETTE-REVAMP.md`) mencoba 14+ palet (A–N, Blue + Acid Lime, Apple, Antigravity). Hampir semuanya hanya mengganti warna. Hasilnya tetap terasa "biasa" karena tata letak, tipografi, dan momen utamanya tidak berubah.

Rencana ini sengaja tidak memulai dari palet. Kesan "layak showcase" datang dari:

1. **Satu elemen khas** yang langsung dikenali (bukan sekadar warna aksen).
2. **Hierarki angka & tipografi** yang tegas: angka besar, label kecil, ruang lega.
3. **Momen pertama** (login, Ringkasan, layar dinding) yang dirancang, bukan formulir polos.
4. **Konsistensi elemen kecil**: badge, titik status, tooltip, skeleton, dan empty state memakai bahasa yang sama.

Arah sekarang (Apple: `#F5F5F7`, `#0071E3`, tombol pil) masuk sebagai opsi 0 "poles". Opsi lain sengaja berbeda jelas dari arah itu.

## 1. Jalur demo (urutan yang dilihat penonton)

1. `/login`, halaman server di `server/auth.ts`
2. `/` Ringkasan (`src/pages/Overview.tsx`)
3. `/digital-twin`, peta MapLibre (`DigitalTwin.tsx`, `MapView.tsx`, `mapPalette.ts`, `basemap.ts`)
4. Detail perangkat (`DeviceDetail.tsx`, `PortGrid.tsx`)
5. `/alarm` dan `/anomali` (`Alarms.tsx`, `Anomalies.tsx`)
6. `/pemantauan` dan `/laporan` (grafik `src/formwork/AreaChart.tsx` / `BarChart.tsx`, plus PDF)
7. `/dinding`, Kiosk (`Kiosk.tsx`). Ini permukaan paling kuat untuk showcase dan wajib ikut dirombak.

## 2. Inventaris permukaan (semua yang tersentuh)

| Lapisan | File | Catatan |
|---|---|---|
| Token | `src/formwork/tokens.css`, `src/index.css` | sumber tunggal warna, radius, blur, motion |
| Halaman server | `server/auth.ts:111-166` (login, akun, admin) | HTML string + CSS inline, **tidak** memakai Tailwind/token |
| Shell | `src/shell/Shell.tsx` | sidebar, header, crumb, blur tepi atas |
| Global | `CommandPalette`, `ThemeToggle`, `Toolbar`, `Hud`, `Collaborators` | |
| Primitif | `src/components/ui/*` | Button, Badge, StatusBadge, Field, Segmented, Tabs, Dialog, ConfirmDialog, Toast, DataTable, Skeleton, EmptyState, ErrorState, ConnectionStatus |
| Formwork | `src/formwork/ui.tsx`, `styles.ts`, `motionTokens.ts` | Card, Dot, BadgeDot, solidBtn/outlineBtn |
| Halaman | `src/pages/*` (11 file) | |
| Peta | `mapPalette.ts` (±139 hex), `basemap.ts`, override MapLibre di `index.css` | |
| Topologi | `Topology.tsx` (react-flow) | |
| Merek | `public/favicon.svg`, `apple-touch-icon.png`, logo kubus halftone (`7a049ae`) | |
| Font | `public/fonts/*`, embed PDF Laporan | `tests/fonts.test.ts` |

## 3. Batasan yang berlaku di semua opsi

- **Login server.** Login, akun, dan admin memakai CSS inline di `server/auth.ts`. Mengubah tampilannya berarti menulis ulang blok CSS itu secara manual. Hex-nya harus disamakan dengan `tokens.css`. `theme-color` di `page()` (sekarang `#0071E3`) ikut diganti.
- **Sebelum login hanya aset di allowlist `ICONS`** (`server/auth.ts:113`) yang boleh diambil. Latar login bergambar (peta, topologi, foto kampus) butuh salah satu dari dua cara: aset ditambahkan ke allowlist, atau gambar dibuat sebagai SVG/CSS inline. **Data live tidak bisa ditampilkan sebelum login.** Yang bisa hanya ilustrasi statis atau animasi palsu.
- Atribut WebMCP (`toolname`, `tooldescription`) dan `autocomplete` di semua form wajib tetap ada.
- Setiap palet wajib lolos `tests/palette.test.ts` (WCAG AA dan simulasi deuteranopia, termasuk α kaca).
- `backdrop-filter` hanya boleh ada di `tokens.css` (`tests/shim.test.ts`).
- Gerbang axe (Playwright) tetap 0 serious/critical, di mode terang dan gelap.
- Warna status `--sig-*` (normal/unknown/maint/warn/down/select) tetap semantik. Warna aksen tidak boleh mirip status mana pun, juga tidak boleh mirip warna kolaborator.
- Font baru harus di-self-host (woff2 di `public/fonts`, masuk allowlist `ICONS` bila dipakai di login) dan di-embed ulang ke PDF.
- `prefers-reduced-motion` dihormati oleh semua animasi baru.

## 4. Arah besar (pilih satu)

Setiap arah sudah diberi nilai konkret. Hex di bawah adalah titik awal. Nilai final ditentukan setelah lolos tes palet.

### Opsi 0 — Apple dipoles (arah sekarang, tanpa ganti identitas)

- **Warna:** tetap (`#FFFFFF`/`#F5F5F7`, tinta `#1D1D1F`, aksi `#0071E3`; gelap `#0A0A0C`).
- **Font:** tetap Plus Jakarta Sans. Angka KPI dan metrik pakai Geist Mono `tabular-nums`.
- **Yang berubah:** komposisi saja. Ringkasan dapat baris "hero" berisi 1 angka besar (`--text-wall` 40px, misalnya "27/28 perangkat UP") dan 3 KPI kecil. Kartu tanpa border, dipisah oleh ruang. Ditambah animasi masuk halus (stagger 40ms).
- **Login:** split 2 kolom. Kiri form putih. Kanan panel `#F5F5F7` berisi ilustrasi SVG inline denah kampus (garis tipis, 3 titik status berdenyut).
- **Kiosk:** tetap terang, angka 40–64px, satu warna status per kartu.
- **Contoh rujukan:** apple.com/id/ halaman produk, Apple Home app.
- **Usaha:** kecil (±2–3 hari). **Risiko tes:** rendah, karena palet tidak berubah.
- **Kelemahan:** paling aman tapi paling kurang khas. Owner sebelumnya sempat menilai arah ini "kurang menarik".

### Opsi 1 — Mission Control (gelap dulu, gaya ruang kontrol NOC)

- **Warna gelap (default):** bg `#0B0F14`, surface `#121821`, surface-2 `#1A2230`, border `#243044` (hairline), fg `#E6EDF3`, muted `#8B98A9`, aksen sian `#38BDF8` (teks/garis), fill aksi `#0369A1`.
- **Warna terang (sekunder):** bg `#F3F6F9`, surface `#FFFFFF`, fg `#0B1220`, aksen `#0369A1`.
- **Font:** Inter atau Geist (UI) + Geist Mono untuk semua angka, IP, MAC, dan stempel waktu. Label grup huruf kapital dengan tracking 0.08em.
- **Radius/kepadatan:** radius kecil (ctl 4px, kartu 6px), padat (baris tabel 32px), garis grid 1px.
- **Elemen khas:** "scanline" status. Setiap kartu punya strip tipis 2px di tepi kiri dengan warna status, dan angka besar ber-`tabular-nums` yang berkedip pelan saat berubah. Header punya jam UTC+7 dan indikator "LIVE" berdenyut.
- **Login:** layar gelap penuh dengan animasi SVG inline jaringan (node dan garis yang menyala bergantian, palsu, bukan data). Form kaca kecil di tengah.
- **Peta:** basemap gelap `#0E141C`, gedung outline sian redup, perangkat sebagai titik bercahaya. Glow hanya di status down/warn.
- **Kiosk:** paling cocok. Default gelap, grid 12 kolom, angka 64px.
- **Contoh rujukan:** Grafana dark, Datadog, Linear dark, panel SpaceX/NASA mission control.
- **Usaha:** sedang–besar (±5–7 hari). Default tema berubah di `src/theme.ts`, dan 139 hex `mapPalette.ts` diturunkan ulang.
- **Risiko tes:** sedang. Sian `#0369A1` dekat warna kolaborator biru, jadi 1–2 warna `peer` perlu diganti (sudah terbukti pada opsi D lama).

### Opsi 2 — Editorial / Swiss Data (terang, tinta, tipografi kuat)

- **Warna:** bg kertas `#FAFAF7`, surface `#FFFFFF`, fg tinta `#111111`, muted `#5C5C57`, border `#E4E3DC`. CTA = **tinta hitam** (bukan biru). Biru `#1F5FD6` hanya untuk link dan seleksi. Gelap: `#111110` / fg `#EDECE6`, CTA terang.
- **Font:** satu grotesk tegas (Inter Tight / Geist) dengan heading besar dan rapat (-0.03em). Angka memakai figur tabular.
- **Radius/kepadatan:** hampir kotak (ctl 2px, kartu 0–4px), banyak ruang putih, garis pemisah 1px menggantikan kartu.
- **Elemen khas:** angka raksasa ala laporan tahunan. Ringkasan dibuka dengan "27 dari 28 perangkat aktif" 56px, diikuti kalimat ringkas di bawahnya. Grafik bergaya FT/Economist: tanpa grid berat, label langsung di ujung garis, tanpa legenda kotak.
- **Login:** satu kolom rata kiri. Judul besar "NetTwin Kampus", satu kalimat, form bergaris bawah (tanpa kotak).
- **Peta:** abu kertas, gedung garis tinta tipis, status sebagai satu-satunya warna.
- **Kiosk:** gaya papan keberangkatan bandara, teks tinta besar di atas kertas.
- **Contoh rujukan:** Stripe Press, Vercel dashboard, grafik Financial Times, antigravity.google.
- **Usaha:** sedang (±4–5 hari). **Risiko tes:** rendah–sedang. Tombol tinta harus jelas beda dari teks biasa.
- **Kelemahan:** terlihat "mahal", tapi kurang terasa "jaringan/teknis".

### Opsi 3 — Blueprint / Digital Twin (gambar teknik)

- **Warna terang:** bg `#F4F7FA` dengan pola grid 24px (`#E3E9F0`), surface `#FFFFFF`, fg `#0F1B2D`, aksen biru cetak biru `#1E4FD8`. **Gelap:** bg navy cetak biru `#0A1A2F` dengan grid `#132A47`, fg `#DCE6F2`, aksen `#7FA8FF`.
- **Font:** IBM Plex Sans + IBM Plex Mono (keluarga "teknik", self-host).
- **Radius/kepadatan:** radius 0–2px, sudut kartu diberi "crop mark" (tanda potong kecil di 4 sudut), label koordinat kecil mono.
- **Elemen khas:** semua permukaan terasa seperti lembar gambar kerja. Ada pola grid, tanda sudut, label anotasi seperti `GED-A · LT2 · R.204`, dan garis ukur tipis. Ini menyambung langsung ke fitur editor CAD dan digital twin yang sudah ada.
- **Login:** latar grid dengan denah kampus SVG inline yang "tergambar" (animasi stroke-dashoffset sekali jalan), lalu form muncul di kartu bertanda sudut.
- **Peta:** paling kuat di opsi ini. Basemap grid, gedung garis biru, ruang arsir tipis, perangkat sebagai simbol teknik.
- **Kiosk:** navy cetak biru dengan denah besar di tengah dan panel status di tepi.
- **Contoh rujukan:** Figma canvas, Autodesk Forma, Teenage Engineering, gambar arsitektur.
- **Usaha:** besar (±6–8 hari). Font baru, pola latar, dan turunan peta penuh.
- **Risiko tes:** sedang. Pola grid di belakang teks perlu cek kontras di titik terburuk, dan aksen biru tidak boleh mirip `sig-select`.

## 5. Menu per elemen (boleh campur)

Bila tidak mau satu paket utuh, pilih per baris. Kolom "cocok" menunjukkan opsi besar yang paling selaras.

| Elemen | Pilihan a | Pilihan b | Pilihan c |
|---|---|---|---|
| **Login layout** | Kartu tengah di latar polos (sekarang) | Split 2 kolom: form + ilustrasi SVG (0, 3) | Layar penuh animasi jaringan + form kaca (1) |
| **Sidebar** | Putih + pil biru muda (sekarang) | Gelap tinta, ikon saja dan melebar saat hover (1) | Garis tipis, teks saja, item aktif bergaris kiri (2, 3) |
| **Header** | Judul + crumb (sekarang) | + jam, status "LIVE", jumlah alarm aktif (1) | Judul besar editorial, crumb kecil di atasnya (2) |
| **Kartu** | Permukaan abu tanpa border (0) | Hairline border + strip status kiri 2px (1) | Tanpa kartu, dipisah garis 1px (2) / tanda sudut (3) |
| **KPI tile** | Angka 28px + label (sekarang) | Angka mono besar + sparkline 24px + delta ▲▼ (1) | Angka raksasa 56px + kalimat (2) |
| **Grafik** | Area chart bergradien (sekarang) | Garis tipis + label langsung di ujung, tanpa legenda (2) | Garis bercahaya di latar gelap + crosshair mono (1) |
| **Badge status** | Pil berwarna penuh | Titik + teks, tanpa latar (2, 3) | Pil hairline + titik berdenyut untuk down (1) |
| **Tabel** | Sekarang | Padat 32px, kolom angka mono rata kanan, baris hover (1) | Lega, garis hanya horizontal (2) |
| **Tombol utama** | Pil biru (sekarang) | Kotak kecil sian (1) | Tinta hitam (2) |
| **Empty state** | Ikon + teks | Ilustrasi garis kecil sesuai konteks (0, 3) | Teks tipografis saja (2) |
| **Skeleton/loading** | Blok abu berdenyut | Shimmer garis tipis (1) | Garis "menggambar" (3) |
| **Toast** | Sekarang | Gelap ringkas di bawah tengah (0, 2) | Strip status kiri + stempel waktu mono (1) |
| **Motion** | Minimal (sekarang) | Stagger masuk 40ms + transisi halaman View Transitions (semua) | + angka "menghitung" saat berubah (1, 2) |
| **Font** | Plus Jakarta Sans (sekarang) | Geist + Geist Mono (1, 2) | IBM Plex Sans + Mono (3) |
| **Mode default** | Ikut sistem | Gelap untuk semua | Gelap hanya di Kiosk |

## 6. Fase setelah dipilih

Urutan wajib karena tiap lapisan bergantung pada lapisan sebelumnya. Setiap fase dideploy ke beta `:5175` dulu, tidak langsung ke prod.

1. **Token & palet.** Ubah `tokens.css`, lalu jalankan `tests/palette.test.ts` sampai hijau. Bila font baru: self-host, tambah ke allowlist, update `fonts.test.ts`.
2. **Primitif.** Ubah `src/components/ui/*` dan `src/formwork/ui.tsx`/`styles.ts`, lalu `tests/primitives.test.ts`.
3. **Shell.** Sidebar, header, crumb, CommandPalette, Toast.
4. **Login/akun/admin server.** Tulis ulang CSS inline `server/auth.ts`, termasuk ilustrasi SVG inline bila dipilih. Lalu `tests/auth.test.ts`.
5. **Halaman.** Urut jalur demo: Overview, DigitalTwin, DeviceDetail, Alarms, Anomalies, Monitoring, Laporan, Devices, Access.
6. **Peta & topologi.** Turunkan `mapPalette.ts` dan `basemap.ts`, sesuaikan react-flow, lalu `scripts/check-topology.mts`.
7. **Kiosk** `/dinding`, dicek di layar 1920×1080.
8. **PDF Laporan.** Font dan warna ikut.
9. **Gerbang akhir.** Lint, typecheck, `vitest run`, Playwright + axe (terang & gelap, 360/768/1366), lalu screenshot sebelum/sesudah ke `docs/screenshots/`.

Estimasi total: opsi 0 ±3 hari, opsi 2 ±5 hari, opsi 1 ±7 hari, opsi 3 ±8 hari.

## 7. Yang perlu owner putuskan

| # | Pertanyaan | Pilihan |
|---|---|---|
| Q1 | Arah besar? | 0 Apple dipoles / 1 Mission Control / 2 Editorial / 3 Blueprint / campur per elemen (§5) |
| Q2 | Mode default? | ikut sistem / gelap semua / gelap hanya Kiosk |
| Q3 | Boleh ganti font? | tidak / Geist / IBM Plex |
| Q4 | Login boleh pakai animasi/ilustrasi? | polos / ilustrasi statis / animasi |
| Q5 | Ada warna resmi kampus atau logo kampus yang wajib tampil? | hex/logo / tidak |
| Q6 | Showcase dilihat di mana? | laptop / proyektor / TV dinding, karena ini menentukan ukuran angka dan kontras |

Rekomendasi: **Opsi 3 Blueprint** paling khas dan paling menyambung ke identitas "digital twin". **Opsi 1 Mission Control** paling aman untuk kesan "NOC keren" di layar dinding. Bila waktu sempit, ambil opsi 0 dengan tambahan login split, KPI mono + sparkline, dan Kiosk gelap.

## 8. KEPUTUSAN 2026-11-30 17:05

| # | Jawaban owner |
|---|---|
| Q1 | **Opsi 0 — Apple dipoles** (palet & font tetap; angka pakai Geist Mono) |
| Q2 | Ikut sistem (toggle tetap) |
| Q3 | Tidak ganti font |
| Q4 | Login split + ilustrasi SVG inline (denah garis tipis, 3 titik status berdenyut, hormati reduced-motion) |
| Q5 | Tidak ada brand kampus; pakai logo kubus halftone |
| Q6 | Laptop + proyektor + TV dinding → Kiosk wajib terbaca dari jauh, garis/teks lebih tebal |
| Q7 | Badge "Mati": tint di app, **solid merah khusus Kiosk** (sudah begitu di `Kiosk.tsx` `PILL_TONE.error`) |
| Q8 | Toast tetap **kanan bawah** (pil gelap) |
| Q9 | Radius KpiTile **12px** (`rounded-frame`); kartu lain tetap 8px |
| Q10 | Sparkline latensi & throughput **kembali** di KPI kecil Ringkasan (hero tanpa) |
| Q11 | Kartu peta (MapPanel) **tanpa garis**, sama dengan kartu lain |
| Q12 | Kartu polos (`variant="plain"`) di **semua halaman** demo |
| Q13 | Sparkline tetap 96×24px, garis `--color-chart-1` (#0071E3) |
| Q14 | Kiosk: semua kartu/zona **12px** (`rounded-frame`), pengecualian dari Q9 |
| Q15 | Halaman server `/admin` & `/account` ditolak ("terasa tumpang tindih"). Kelola pengguna = **tab "Pengguna" di Akses** |
| Q16 | Akun sendiri (ganti sandi, keluar) = **panel inline di kaki sidebar** |
| Q17 | Semua dialog konfirmasi → **konfirmasi inline** di tempat |
| Q18 | Bantuan editor → **panel di editor**; command palette Ctrl+K tetap |
| Q19 | Tombol Keluar **hanya di panel akun** (ikon di baris akun dihapus) |
| Q20 | Kartu "Tambah pengguna" tetap di **kolom kanan** |
| Q21 | Semua kartu di Akses **polos** |
| Q22 | Ponsel: daftar pengguna jadi **kartu**, Kelola membuka di dalam kartu |

## 9. Pembagian kerja (T3 Code delegate)

Satu worktree (`/opt/campus-netmap`, cabang `feat/frontend-update`), kepemilikan file tidak tumpang tindih. Pertanyaan selera dari worker diteruskan ke owner.

| Gelombang | Worker | Agent / model | File yang boleh diubah |
|---|---|---|---|
| 1 | W1 Primitif & token motion | claude `claude-sonnet-5-5` medium | `src/components/ui/*`, `src/formwork/*` (bukan hex palet), `tests/primitives.test.ts` |
| 1 | W2 Login/akun/admin server | T3 `antigravity_nadhif` `gemini-4-neon` high | `server/auth.ts` (blok `page()`/`loginPage` saja), `tests/auth.test.ts` |
| 1 | W3 Kiosk TV/proyektor | T3 `antigravity` (Agy Bahar) `gemini-4-neon` high | `src/pages/Kiosk.tsx`, `src/kiosk.ts`, `tests/kiosk.test.ts` |
| 2 | W4 Halaman jalur demo + Shell | claude `claude-sonnet-5-5` medium | `src/pages/{Overview,Monitoring,Alarms,Anomalies,DeviceDetail,Devices,Laporan}.tsx`, `src/shell/Shell.tsx` |
| 3 | R Review + gerbang | claude `claude-opus-5-5` medium | baca saja; laporan temuan |

## 10. Gelombang integrasi (tanpa overlay / halaman terpisah)

| Worker | Agent / model | Lingkup |
|---|---|---|
| W6 Pengguna & akun di dalam app | claude `claude-sonnet-5-5` medium | `server/auth.ts` JSON API, `Access.tsx` tab Pengguna, `Shell.tsx` panel akun |
| W7 Konfirmasi inline & bantuan editor | T3 `antigravity_nadhif` `gemini-4-neon` high | `InlineConfirm`, 9 `confirmDialog`, bantuan editor |
| R2 Review | claude `claude-opus-5-5` medium | baca saja |
