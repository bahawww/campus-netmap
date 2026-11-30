# Rombak palet warna — opsi & rencana

Status: **diputuskan 2026-11-29: spec Blue + Acid Lime** (lihat bagian KEPUTUSAN). Terpasang di working tree, belum commit.
Preview visual: [palette-options.html](palette-options.html) (terang | gelap per opsi).
Angka dihitung dengan aturan yang sama dengan `tests/palette.test.ts` (`violations` + `mapViolations`), skrip di scratchpad sesi (`opts.py`).

## Yang tetap di semua opsi

- Struktur token `--fw-*`, `--map-*`, `--sig-*` (nama tidak berubah, hanya nilai).
- Aturan "Panel Senyap": chrome netral, warna hanya untuk seleksi/aksi utama/abnormal.
- Hue status (hijau/amber/merah) praktis sama; hanya disetel ulang bila latar berubah.
- Bentuk perangkat & gaya garis link (makna tidak bergantung warna).

## Opsi

| | Nama | Karakter | Aksen terang / gelap | Ground peta terang / gelap |
|---|---|---|---|---|
| A | Batu & Petrol (sekarang) | hangat, kalem | `#0D5C75` / `#5BB8D4` | `#ECEAE3` / `#141715` |
| B | Grafit & Kobalt | dingin netral, "tool profesional" | `#2353C4` / `#86A5F4` | `#EDEFF2` / `#121418` |
| C | Pasir & Indigo | hangat pasir, aksen ungu-biru beda dari status | `#4A3FB5` / `#ABA4F7` | `#EDE8DE` / `#171512` |
| D | Malam NOC | dark-first navy, sian terang, gaya ruang kontrol | `#0369A1` / `#38BDF8` | `#E9EDF2` / `#0C121B` |

### Hasil cek (semua lolos AA + aturan peta)

| Opsi / mode | fg/bg | aksen/bg | putih/accent-fill | deutan normal↔down (≥30) | ΔE select↔maint normal/deutan | ΔE aksen↔kolaborator min |
|---|---|---|---|---|---|---|
| A terang | 16.2 | 6.92 | 7.49 | 42.9 | 15.4 / **11.3** | 17.6 |
| A gelap | 15.9 | 8.22 | 6.11 | 36.5 | 22.4 / **13.3** | **11.2** |
| B terang | 17.3 | 6.53 | 6.76 | 51.6 | 58.1 / 54.8 | 44.2 |
| B gelap | 15.7 | 7.90 | 5.51 | 43.7 | 33.4 / 33.2 | 27.3 |
| C terang | 16.1 | 7.28 | 7.87 | 42.1 | 62.7 / 51.3 | 52.7 |
| C gelap | 15.7 | 8.36 | 6.95 | 34.1 | 35.9 / 28.6 | 34.3 |
| D terang | 16.9 | 5.57 | 5.93 | 58.4 | 22.7 / 25.1 | **5.1** |
| D gelap | 16.3 | 8.96 | 5.93 | 52.4 | 32.2 / 29.4 | 18.4 |

Catatan:
- **A (sekarang)** punya kelemahan tersembunyi: cincin "dipilih" (petrol) mirip "maintenance" (biru-abu) bagi deuteranopia (ΔE 11–13), dan aksen gelap dekat warna kolaborator biru.
- **B** paling aman secara angka di semua pasangan. Paling "netral/korporat".
- **C** aksen indigo tidak bentrok dengan status maupun 8 warna kolaborator (yang sengaja tanpa ungu). Paling khas.
- **D** aksen terang `#0369A1` hampir sama dengan kolaborator `#2471A3` → kalau dipilih, ganti 1–2 warna `peer`. Juga perubahan perilaku: default tema jadi gelap (`src/theme.ts`), bukan hanya palet.
- Neutral B dari plan-opus §2 disetel `#8B929D`→`#7F8693` agar lolos ≥3:1 di `surface`.

## Gelombang 2 — kombinasi lain

Preview: [palette-options-2.html](palette-options-2.html). Semua lolos aturan tes. Kolom terakhir: ΔE deutan aksen ↔ warna status (kecil = aksen bisa terbaca sebagai status).

| | Nama | Aksen terang / gelap | Ground terang / gelap | select↔maint deut | aksen↔peer min | aksen↔ sukses/warn/error (deut) |
|---|---|---|---|---|---|---|
| E | Kapur & Plum | `#8A2B68` / `#E79BCB` | `#EDEAE5` / `#151313` | 17.2 / 29.4 | 17.3 / 30.2 | 17·59·48 / 23·68·43 |
| F | Sage & Navy | `#1F3F8A` / `#9AB4F5` | `#E9EDE8` / `#121714` | 38.5 / 25.2 | 25.3 / 19.9 | 57·98·87 / 49·95·70 |
| G | Lempung & Tembaga | `#8F3F12` / `#EB9A6C` | `#ECE9E2` / `#151412` | 57.1 / 53.3 | 49.0 / 50.4 | 35·**7·7** / 27·20·**9** |
| H | Es & Teal | `#0B6A6E` / `#4FD1C9` | `#E6EEF0` / `#101718` | 18.3 / 23.5 | 13.9 / **10.2** | 20·61·50 / 24·69·44 |

Catatan:
- **F** paling kuat: aksen navy jauh dari semua status dan kolaborator. Kontras aksen tertinggi (9.1:1).
- **E** khas dan lembut. `sig-maint` diganti `#2F4A6E` / `#5D7290` supaya tidak mirip plum.
- **G tidak disarankan**: bagi deuteranopia, tembaga hampir sama dengan peringatan/mati (ΔE 7–9). Tombol utama bisa terbaca sebagai alarm.
- **H** segar, tapi teal dekat kolaborator `#48C9B0` di mode gelap, jadi 1 warna `peer` perlu diganti. `sig-maint` diganti `#957C8C` / `#7E7896`.

## Gelombang 3 — dari sumber internet (anti-slop)

Preview: [palette-options-3.html](palette-options-3.html). Semua lolos aturan tes setelah disetel (perubahan dari nilai asli dicatat).

Prinsip anti-slop yang dipakai, dari sumber:
- Hindari gradien biru-ungu dan neon di atas hitam: itu default kategori AI, jadi produk terlihat sama.
- Netral diberi sedikit hue, bukan `#FFFFFF`/`#000000` murni. Gelap punya skala netral sendiri, bukan hasil inversi.
- Warna terang hanya untuk kondisi abnormal. Warna alarm tidak dipakai untuk hal lain (ISA-101, ISA 18.2).
- Alarm dikodekan ganda: bentuk + warna + teks.

| | Nama | Sumber | Aksen terang / gelap | warn↔down deut | select↔maint deut | aksen↔peer |
|---|---|---|---|---|---|---|
| I | Flexoki | stephango.com/flexoki (MIT, wajib atribusi) | `#205EA6` / `#66A0C8` | 16.4 / 17.6 | 42.2 / 24.0 | 17.5 / **8.1** |
| J | Abu HMI ISA-101 | ISA-101 / Hollifield / Emerson | `#264E7A` / `#8DB2DB` | **14.5** / 26.6 | 26.5 / 21.5 | **9.3 / 6.3** |
| K | Okabe-Ito | Okabe & Ito 2008 / Wong 2011 | `#005A8C` / `#56B4E9` | 18.2 / 22.7 | 35.3 / 31.4 | 9.3 / 12.7 |

Catatan:
- **I Flexoki**: kertas hangat `#FFFCF0` + tinta `#100F0F`. Aksen gelap asli (400) gagal AA di surface, jadi naik ke shade 300 (`#66A0C8`, error `#E8705F`, warning `#EC8B49`). Maintenance = magenta `#A02F6F` / `#CE5D97`, karena ungu Flexoki terlalu mirip biru bagi deuteranopia. Perlu atribusi di README atau halaman tentang.
- **J Abu HMI**: paling "ruang kontrol". Latar abu terang anti-silau `#E4E5E6`. Ground abu sedang membatasi jarak warn↔down (14.5), jadi bentuk warn ≠ down wajib. Aksen biru-redup dekat kolaborator biru, jadi 2 warna `peer` diganti.
- **K Okabe-Ito**: paling kuat untuk buta warna di status/grafik. Netral abu murni (sengaja polos). Warn asli `#E69F00` vs vermilion `#D55E00` ternyata hampir sama di simulasi deutan (ΔE 2) bila dilihat dari kecerahan, jadi warn digelapkan ke `#7A6A00` (terang) / `#F0E442` (gelap). Teks status memakai varian gelap supaya lolos AA.

Sumber: [ISA Interchange — The High Performance HMI](https://blog.isa.org/the-high-performance-hmi), [Control.com — Going Gray](https://control.com/technical-articles/going-gray/), [Emerson white paper](https://www.emersonautomationexperts.com/?p=55403), [Flexoki](https://stephango.com/flexoki), [Okabe-Ito hex](https://conceptviz.app/blog/okabe-ito-palette-hex-codes-complete-reference), [Radix — composing a palette](https://www.radix-ui.com/colors/docs/palette-composition/composing-a-palette), [Carbon dataviz palettes](https://carbondesignsystem.com/data-visualization/color-palettes/), [Dark mode that doesn't look AI](https://dev.to/raxxostudios/dark-mode-design-that-doesnt-look-ai-2cn3), [UX Planet — premium UI colour](https://uxplanet.org/color-decision-premium-ui-design-d6890efe11ba).

## Gelombang 4 — opsi biru

Preview (sekaligus demo kaca blur di atas peta): [palette-options-4-blue-blur.html](palette-options-4-blue-blur.html).
Opsi biru yang sudah ada: B Kobalt, D Malam NOC, F Navy, I Flexoki, J HMI, K Okabe-Ito. Tiga opsi baru dibuat agar beda jelas dari B dan F.
Semua opsi biru: `sig-maint` dipindah dari biru-abu ke mauve agar tidak mirip cincin "dipilih".

| | Nama | Karakter | Aksen terang / gelap | select↔maint deut | peer perlu ganti | α kaca min |
|---|---|---|---|---|---|---|
| L | Azure Elektrik | biru terang jenuh, abu dingin murni | `#0B5FC4` / `#5AA2FF` | 51.4 / 42.9 | tidak ada | 0.86 / 0.88 |
| M | Denim & Pasir | denim redup di atas pasir hangat (kontras suhu) | `#2F5687` / `#8EB0DE` | 31.9 / 25.9 | `#163A5F`, `#2471A3`, `#7FB3D5` | 0.86 / 0.92 |
| N | Biru Kabut | netral ber-tint biru, chrome ikut biru | `#1A4F9C` / `#7FB0F5` | 48.8 / 37.4 | tidak ada | 0.87 / 0.89 |

## Efek blur (kaca) — sudah diimplementasi, belum commit

Membalik larangan "glass" Fase 2 secara eksplisit, dengan aturan:
- **Satu sumber:** utilitas `glass` di `src/formwork/tokens.css` (`color-mix` dari `--fw-bg` pada `--glass-alpha`, `backdrop-filter: blur(--glass-blur) saturate(1.15)`), plus `dialog::backdrop` blur `--scrim-blur`. Tidak ada token hex baru, jadi ikut palet apa pun yang dipilih.
- **α dihitung, bukan dikira:** tes `palette.test.ts` mengomposit `--fw-bg` pada α di atas hitam dan putih murni; fg/muted/subtle wajib ≥ 4,5:1 di dua mode. Palet sekarang butuh ≥ 0,90 / 0,91 → dipakai 92%. Hasilnya frosted tipis, bukan kaca tebal. Saat palet diganti, tes ini yang menentukan α baru.
- **Hanya di atas konten bergerak:** kontrol & panel peta (`floating`, varian `map`, `floatBox`, menu DigitalTwin, Toolbar/FloorSwitcher/Topology lewat `floating`), toast, scrim dialog. Tetap padat: permukaan ink (HUD, tooltip, chip), kartu di latar datar, header (tidak ada konten lewat di bawahnya karena `<main>` scroll sendiri).
- **Fallback padat:** browser tanpa `backdrop-filter`, `prefers-reduced-transparency: reduce`, cetak. Tailwind juga menambah fallback padat bila `color-mix` tak didukung.
- **Pagar tes:** kelas mentah `backdrop-blur*` tetap dilarang di semua `src/`. Tes baru melarang `backdrop-filter`/`backdropFilter` di luar `tokens.css`. Nama tes `phase7` dan `primitives` diubah agar jujur (map = kaca).
- **Belum dicek:** tampilan nyata & jank saat pan/zoom peta (blur di atas kanvas WebGL dihitung ulang tiap frame). Kiosk `/dinding` tidak memakai permukaan kaca kecuali toast.

## KEPUTUSAN 2026-11-29: spec "Design System & Progressive Blur Rules" (dipasang, belum commit)

Spec owner menggantikan Batu & Petrol dan aturan "Panel Senyap" lama. Palet: **Cool-Tinted Monochrome Blue + Acid Lime**.
Prinsip spec (AA ≥ 4,5, crisp anchor) didahulukan di atas angka contoh spec. Penyimpangan:

| Spec | Dipakai | Alasan |
|---|---|---|
| `--warning #B87500` (terang) | `#8A5300` | spec 3,76:1 di putih, gagal AA |
| `--success #0F8A5F` (terang) | `#0B7550` | spec 4,36:1 |
| `--danger #D63649` (terang) | `#B8283A` | spec 4,05:1 di `--bg-elevated` |
| `--warning #FBBF24` (gelap) | `#F0913A` | kuning terlalu mirip lime CTA bagi deuteranopia (ΔE 8,9 → 21,1) |
| kaca α 72% / 62% | 88% | tes komposit hitam/putih: teks di bawah 4,5:1 bila < 87% |
| kaca gelap pakai `--bg-surface` | `--fw-bg` | satu rumus α diuji untuk kedua mode |
| navbar blur 112px / bawah 76px | atas 96px (header 52px), bawah 76px | rasio spec: scrim tengah jatuh di tepi bawah header |
| `.p-blur` `position: fixed` | `absolute` di kolom konten | rail kiri; blur hanya di area gulir |
| blur tepi di semua halaman | hanya halaman gulir (non-bleed) | peta penuh: tidak ada konten lewat di bawah header; hindari blur di atas kaca peta |
| `.scroll-fade-x` statis 2 sisi | hanya sisi yang menyembunyikan konten (scroll-driven), tanpa overflow = tanpa pudar | kolom pertama tabel (nama perangkat) tidak dipudarkan saat diam |
| toast kaca | padat | sering di atas latar polos (aturan 3) dan di atas pita blur bawah (blur bertumpuk) |
| `[data-theme="dark"]` | `.dark` | dipakai `src/theme.ts` |
| zona 2 (kartu media) | N/A | tidak ada foto di aplikasi |
| zona 4 (hero) | hanya halaman login (`server/auth.ts`) | satu-satunya hero; gradien + grain 2,5% + tombol "Masuk" lime |
| `.p-blur--on-hero` + IntersectionObserver | tidak dipasang | tidak ada hero di aplikasi |

Turunan yang tidak ada di spec: `subtle`, `neutral`, `border-strong`, tint status, fill status, chart, `--map-*`/`--sig-*`, dan 139 warna `mapPalette.ts` (basemap, gedung, ruang, link, RSSI biru). `sig-maint` = mauve (bukan biru) supaya beda dari "dipilih". 3 warna kolaborator biru diganti (`#5A4A8C`, `#C08BD6`, `#1F2A44`, `#1E5E2E` masuk; `#163A5F`, `#2471A3`, `#7FB3D5`, `#275317` keluar).

Tombol: `primary` = biru solid `--accent-fill`. Varian baru `cta` (lime, utilitas `cta-solid`, tanpa glow) belum dipakai di aplikasi; dipakai hanya di login. Aturan: maksimal satu per tampilan.

Aturan spec yang jadi tes: tanpa abu murni/hitam r=g=b (kecuali `#FFFFFF`) di `tokens.css` + `mapPalette.ts`; lime ≥ ΔE 15 dari warning/warning-fill/sig-warn (deutan); on-cta ≥ 4,5; α kaca; `backdrop-filter` hanya di `tokens.css`.

Belum dicek: tampilan nyata, 60 fps saat gulir/pan peta, `animation-timeline` (Firefox tanpa pudar = fallback aman), halaman login di browser.

## Rencana implementasi (setelah opsi dipilih)

1. **Turunan lengkap** — opsi di atas baru token inti. Turunkan semua nilai `src/mapPalette.ts` (139 hex: basemap, gedung/ruang, focus, peer) untuk opsi terpilih. Ditunda sampai keputusan.
2. **`src/formwork/tokens.css`** — tulis ulang blok `:root` dan `.dark`. Header komentar ganti nama palet.
3. **`src/mapPalette.ts`** — paritas dengan tokens.css (dites). `report.ts` (PDF, selalu terang) ikut otomatis.
4. **`tests/palette.test.ts`** — ganti `TARGET`, `TARGET_MAP`, dan konstanta kalibrasi (`16.19`, `9.0`, `42.9`, `36.5`). Tambah aturan baru: ΔE deutan select↔maint ≥ 20 dan aksen↔peer ≥ 15 (menutup celah yang ditemukan di A).
5. **Opsi D saja** — ubah default tema di `src/theme.ts` + cek Kiosk.
6. **Gerbang** — typecheck, lint, vitest, `scripts/ui-gate.mjs` (axe serious/critical tetap 0, warna mentah 0, screenshot terang/gelap × 1440/390 dibandingkan `after-fase*`), satu screenshot peta dengan filter deuteranopia.
7. **Deploy** hanya ke formwork `:5175` untuk dilihat. Prod tidak disentuh. Warna ruangan di DB dipetakan saat render → **tanpa migrasi data**.

Perkiraan: 1 commit, ~3 file + tes; risiko rendah karena semua warna sudah lewat token (fase 8: warna mentah 0).

## Keputusan

| # | Pertanyaan | Pilihan |
|---|---|---|
| Q1 | Palet mana? | A–N (G tidak disarankan) |
| Q2 | Kalau tetap A: perbaiki celah select↔maint & aksen↔peer saja? | ya / tidak |
| Q3 | Kalau D: default tema gelap untuk semua user, atau hanya Kiosk? | semua / Kiosk |
| Q4 | Ada warna resmi kampus yang wajib jadi aksen? (bisa jadi opsi E) | hex / tidak |

## 2026-11-29 13:15 — owner: hasil Blue + Acid Lime "kurang elegan/mahal"; arah Apple vs Antigravity

Preview: [palette-premium-compare.html](palette-premium-compare.html). Keduanya lolos aturan tes (AA, deutan, α kaca).

| Arah | Sumber nilai | Inti |
|---|---|---|
| Apple | pihak ketiga yang mengukur apple.com (#F5F5F7, #1D1D1F, #6E6E73, #0071E3, link #0066CC) | putih + abu #F5F5F7, satu biru aksi, tombol pil. Muted digelapkan ke #5E5E63 (AA di #E8E8ED). Gelap: #0A0A0C (bukan #000). |
| Antigravity | CSS antigravity.google (`--palette-grey-*`, `--palette-blue-600 #3279F9`, outline grey-1000 @12%/6%, blur 5–16px) | monokrom: tombol utama = tinta (#121317) di terang, terang di gelap; biru hanya seleksi/link (#1F5FD6 teks, karena #3279F9 3,9:1). Mode gelap diturunkan (situs hanya terang). |

Keduanya membuang lime dari spec. Kesan "mahal" juga butuh: border hairline 6–12%, heading lebih besar dan rapat (-0,02em), tombol pil, lebih sedikit warna, lebih banyak ruang.

## 2026-11-29 13:25 — dipasang: arah Apple (belum commit)

Menggantikan Blue + Acid Lime (commit `5a836ff`, live di :5175). Nilai = opsi "Arah Apple" di atas; CTA = biru `#0071E3` (hover `#006EDB`, putih 4,94:1), tanpa lime.
- Blur tepi **bawah dihapus** (keputusan owner); blur tepi atas + kaca peta tetap.
- Tombol teks berbentuk pil (`rounded-full`); tombol ikon & isian tetap `rounded-ctl`.
- Heading rapat: title -0,01em, page/value -0,02em, wall -0,025em (token `--text-*--letter-spacing`).
- Login: latar `#F5F5F7` polos (tanpa gradien & grain), kartu putih tanpa border, tombol pil biru.
- Peta: basemap/gedung/ruang abu Apple (#E8E8ED, #D2D2D7, #C7C7CC; gelap #1D1D1F/#2C2C2E), RSSI ramp biru Apple.
- Font belum diganti (tetap Plus Jakarta Sans).
