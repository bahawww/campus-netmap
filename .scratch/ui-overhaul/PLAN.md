# PLAN — Rombak UI/UX Campus NetMap / NetTwin

Branch `feat/formwork-dashboard`, worktree `/opt/campus-netmap-formwork`. Disusun 2026-11-28 dari 14 file plan (15 planner dijalankan, 1 gagal kuota) (detail di file `plan-*.md` di folder ini). Dokumen ini satu-satunya rujukan eksekusi; plan individual hanya untuk detail.

| Planner | Model / provider | Lensa | File |
|---|---|---|---|
| opus | Claude Opus 5.5 | Arah seni, palet, peta | [plan-opus.md](plan-opus.md) |
| sonnet | Claude Sonnet 5.5 | UX fungsional semua route | [plan-sonnet.md](plan-sonnet.md) |
| haiku | Claude Haiku 5.5 | Inventaris warna & primitif | [plan-haiku.md](plan-haiku.md) |
| agy-bahar | Agy Bahar · Orchestrator Neon | IA, shell, layar peta | [plan-agy-bahar.md](plan-agy-bahar.md) |
| agy-nadhif | Agy Nadhif · Orchestrator Neon | Halaman data, chart, kiosk, mobile | [plan-agy-nadhif.md](plan-agy-nadhif.md) |
| agy-bahar-hydrogen | Agy Bahar · Gemini 4 Hydrogen | Visual kanvas peta | [plan-agy-bahar-hydrogen.md](plan-agy-bahar-hydrogen.md) |
| agy-nadhif-hydrogen | Agy Nadhif · Gemini 4 Hydrogen | State, motion, microcopy | [plan-agy-nadhif-hydrogen.md](plan-agy-nadhif-hydrogen.md) |
| agy-bahar-sonnet | Agy Bahar · Sonnet 5.5 | Editor peta | [plan-agy-bahar-sonnet.md](plan-agy-bahar-sonnet.md) |
| agy-nadhif-sonnet | Agy Nadhif · Sonnet 5.5 | Topologi, akses, laporan | [plan-agy-nadhif-sonnet.md](plan-agy-nadhif-sonnet.md) |
| agy-nadhif-opus | Agy Nadhif · Opus 5.5 | Sistem komponen | [plan-agy-nadhif-opus.md](plan-agy-nadhif-opus.md) |
| agy-nadhif-hydrogen-components | Agy Nadhif · Hydrogen | Sistem komponen (pembanding) | [plan-agy-nadhif-hydrogen-components.md](plan-agy-nadhif-hydrogen-components.md) |
| agy-nadhif-neon-components | Agy Nadhif · Gemini 4 Neon | Sistem komponen (pembanding) | [plan-agy-nadhif-neon-components.md](plan-agy-nadhif-neon-components.md) |
| agy-bahar-hydrogen-blind / neon-blind | Agy Bahar · Hydrogen / Neon | Arah seni independen (pengganti agy-bahar-opus yang gagal kuota) | [hydrogen-blind](plan-agy-bahar-hydrogen-blind.md), [neon-blind](plan-agy-bahar-neon-blind.md) |

Tag keyakinan: **[≥2]** = minimal dua planner sepakat secara independen. **[1]** = satu sumber. **[runtime?]** = hasil baca kode, belum dicek di browser. Kutipan yang ditandai **dicek** sudah dicocokkan ke kode pada 2026-11-28: `DigitalTwin.tsx:439-440`, `Anomalies.tsx:28`, `Shell.tsx:52`, `Kiosk.tsx:27`, `Alarms.tsx:158`, `index.css:47/223/97+`, `tokens.css:66-67`. Kutipan lain belum.

---

## 1. Diagnosis (akar masalah)

1. **Empat sistem warna jalan bersamaan [≥2, dicek].** `--fw-*` (`src/formwork/tokens.css`), `--color-dash-*` (hanya `Monitoring.tsx`), `--status-*`, dan palet Tailwind yang di-remap/inversi di `src/index.css:97-179`. `primary-500` didefinisikan dua kali dengan nilai berbeda (`index.css:47` oklch vs `:223` `#3b6cf6`). Akibatnya halaman tampak seperti 3 aplikasi, dan `amber-*`/`sky-*` tidak ikut mode gelap (Sim/Replay terang di dark).
2. **Warna peta ada di TypeScript, tersebar [≥2].** `MapView.tsx` (104 hex), `Topology.tsx`, `report.ts`, `Ruler.tsx`, `collab.ts`, `basemap.ts`. MapLibre tidak membaca CSS var, jadi ganti token CSS saja tidak cukup.
3. **Jenis perangkat dikodekan warna, dan bentrok dengan status [≥2].** Empat palet berbeda untuk router/switch/AP/server (`ui.ts:68`, Topology `ACCENT`, MapView `deviceColor`, `report.ts DEV_COLOR`). Router oranye terbaca "peringatan", AP hijau terbaca "up".
4. **Status gagal untuk buta warna [≥2].** Pada simulasi deuteranopia, up vs down di palet sekarang hampir identik (Opus: 1,08). `--fw-warning` 3,85:1 dan `--fw-success` 4,49:1 gagal AA (`tokens.css:66-67`, dicek). Badge alarm dark 2,5:1 (`Shell.tsx:52` `text-white` di atas `--color-error`, dicek; juga `Kiosk.tsx:27`).
5. **Toast & ConfirmHost hanya terpasang di halaman peta [≥2, dicek].** `DigitalTwin.tsx:439-440`. Pesan ekspor di Pemantauan tidak pernah muncul; Alarm memakai `confirm()` bawaan (`Alarms.tsx:158`).
6. **Definisi angka tidak konsisten [1: sonnet].** Badge nav menghitung `/api/alarms`; "Alarm aktif" Monitoring menghitung perangkat down; "online" Overview dari `/api/metrics`, Monitoring dari `/api/status`.
7. **State halaman tidak di URL [≥2].** Filter/tab/periode hilang saat Back.
8. **Komponen kembar [≥2].** Lima sistem tombol (`btn()` 19 file, `formwork/styles.ts` 10, `mapBtn` 2, `segBtn` 5, `<button>` mentah ~37 file), 2 `EmptyState`, 2 `DeviceDetail`, tabel disalin 7–9×, tab dibuat manual 2×, dialog 3–4×, 3 segmented control dengan a11y berbeda.
9. **Overlay peta saling tabrak [≥2, runtime?].** SimPanel, ReplayBar, banner "Menonton" di posisi bawah yang sama; header `/digital-twin` meluber di 375px; preview peta di Ringkasan & detail perangkat menjebak scroll.
10. **Data palsu [≥2, dicek].** `Anomalies.tsx:28` `delta: '-8 mnt'` hardcode.
11. **Slop [≥2].** `backdrop-blur`/glass di panel, `rounded-2xl`, `shadow-2xl`, emoji `👁` (`EditorPanel.tsx:44`) dan glyph `▾▸` sebagai ikon, caps bertracking, `text-[9px]`, grid kartu KPI generik, sel bento yatim (`Overview.tsx:285`, `Monitoring.tsx:228,362`).
12. **Editor & topologi tidak ikut tema [≥2].** Editor `bg-white` tetap; kanvas Topologi putih di dark, status hanya merah/hijau.

Catatan: `MonitoringPage` hanya nama export di `src/pages/Monitoring.tsx:422`, bukan file kedua.

---

## 2. Arah visual: "Panel Senyap di atas Batu"

Gabungan dua temuan terkuat:
- **Struktur dari Opus ("Panel Senyap", aturan ISA-101 HMI):** layar normal = abu-abu; warna hanya muncul pada objek abnormal, makin kuat sesuai keparahan (unknown < maintenance < warning < down). Peta digambar seperti denah arsitek: garis grafit, arsir untuk tangga/void, tint hanya untuk ruangan bermasalah.
- **Material dari tiga planner Gemini (agy-bahar, hydrogen-blind, neon-blind):** latar batu hangat netral + aksen petrol (biru-teal laut), bukan biru SaaS default. Catatan jujur: dua hasil yang sama persis (`#0D5C75`) datang dari akun Agy Bahar yang sama dan run "blind" selesai setelah `plan-agy-bahar.md` ada di disk, jadi ini konvergensi tiga planner, bukan bukti independen.

Aturan yang diulang di setiap review:
> **Anggaran warna.** Chrome abu-abu. Aksen hanya untuk seleksi, fokus, dan satu aksi utama per layar. Hue status hanya pada objek abnormal. Di kampus yang sehat, piksel berwarna < 3% layar.

Bukan ini: neon cyber NOC, gradien, glass, glow, grid kartu KPI dengan ikon di lingkaran tint, latar navy, aksen ungu/indigo (taste-skill melarang violet).

Rujukan semangat (bukan untuk ditiru): panel HMI ISA-101, Autodesk Forma, Linear, Cloudflare Radar, Grafana TV mode.

**Alternatif B (cadangan bila owner menolak hangat):** palet Opus graphite dingin + cobalt `#2353c4`/`#86a5f4`, tabel lengkap di [plan-opus.md §2](plan-opus.md).

---

## 3. Palet final "Batu & Petrol"

Semua angka dihitung ulang dengan [palette-check.py](palette-check.py) (WCAG 2.x + simulasi deuteranopia Machado 2009). Tint ditulis **hex padat, bukan alpha**: kontras bisa diprediksi dan tidak berubah di atas peta.

### 3.1 Token inti (nama `--fw-*` yang sudah ada + token baru)

| Token | Terang | Gelap | Peran |
|---|---|---|---|
| `--fw-bg` | `#F7F6F2` | `#111312` | kanvas halaman & kartu |
| `--fw-surface` | `#EFEDE6` | `#181B19` | rail, blok cekung, hover |
| `--fw-surface-2` | `#E4E1D8` | `#222623` | nav aktif, track segmented, pressed |
| `--fw-fg` | `#181A18` | `#ECEDE8` | teks utama, isi tombol utama |
| `--fw-muted` | `#4F534D` | `#A7ABA3` | teks sekunder, header tabel |
| `--fw-subtle` | `#5E625B` | `#8C9088` | meta, tick sumbu, placeholder |
| `--fw-neutral` | `#858980` | `#6B6F68` | grafis: unknown, garis pemisah yang harus terlihat |
| `--fw-border` | `#D6D2C7` | `#2C302C` | hairline kartu/baris (dekoratif) |
| `--fw-border-strong` | `#8A8679` | `#6A6E66` | outline kontrol (input, select, tombol outline) |
| `--fw-accent` | `#0D5C75` | `#5BB8D4` | seleksi, fokus, link, seri chart 1 |
| `--fw-success` | `#0E6B4C` | `#45C28E` | teks/ikon "Normal", "Pulih" |
| `--fw-warning` | `#8C5200` | `#E4AA45` | teks "Peringatan" |
| `--fw-error` | `#B4232C` | `#F2736B` | teks "Mati"/kritis |
| `--fw-surface-accent` | `#E0E9EA` | `#18292E` | baris terpilih, catatan info |
| `--fw-surface-success` | `#E1EBE4` | `#172A21` | pill normal |
| `--fw-surface-warning` | `#F1E8D8` | `#2E2615` | pill/baris peringatan |
| `--fw-surface-error` | `#F4E3E0` | `#34201E` | baris alarm, pill error |
| `--fw-accent-fill` *(baru)* | `#0D5C75` | `#1D6A82` | isi solid di bawah teks putih |
| `--fw-error-fill` *(baru)* | `#B4232C` | `#B5373D` | tombol destruktif, badge down, hitungan alarm |
| `--fw-success-fill` *(baru)* | `#0E6B4C` | `#1F7350` | chip "Pulih" (jarang) |
| `--fw-warning-fill` *(baru)* | `#8C5200` | `#94590A` | chip hitungan peringatan |
| `--fw-on-fill` *(baru)* | `#FFFFFF` | `#FFFFFF` | teks di atas semua `*-fill` |
| `--fw-ink` *(baru, ganti `--color-ink`)* | `#181A18` | `#262A27` | permukaan terbalik: tooltip, HUD, chip peta |
| `--fw-on-ink` *(baru)* | `#F7F6F2` | `#ECEDE8` | teks di atas ink |
| `--fw-glass` | **hapus** | **hapus** | glass dilarang |

Semua token baru diekspos di `@theme inline` (`--color-accent-fill`, `--color-error-fill`, `--color-on-fill`, `--color-ink`, `--color-on-ink`, `--color-chart-3..5`, dst).

**Kontras teks (rasio, terhadap bg / surface / surface-2):**

| | Terang | Gelap |
|---|---|---|
| fg | 16,19 / 14,94 / 13,39 | 15,85 / 14,75 / 13,03 |
| muted | 7,25 / 6,70 / 6,00 | 7,99 / 7,44 / 6,57 |
| subtle | 5,76 / 5,31 / 4,76 | 5,74 / 5,34 / 4,72 |
| accent | 6,92 / 6,39 / 5,73 | 8,22 / 7,65 / 6,76 |
| success | 6,02 / 5,56 / 4,98 | 8,32 / 7,74 / 6,83 |
| warning | 5,85 / 5,40 / 4,83 | 9,00 / 8,38 / 7,40 |
| error | 6,04 / 5,57 / 4,99 | 6,61 / 6,15 / 5,43 |

- Status di atas tint-nya sendiri (terang/gelap): accent 6,07/6,63 · success 5,33/6,74 · warning 5,20/7,22 · error 5,26/5,43.
- Putih di atas fill (terang/gelap): accent 7,49/6,11 · error 6,53/5,87 · success 6,51/5,79 · warning 6,32/5,69. `on-ink` di atas `ink`: 16,19/12,37.
- Grafis (min 3:1): neutral 3,30 (bg) / 3,04 (surface) terang, 3,64/3,39 gelap; border-strong 3,37/3,11 terang, 3,58/3,34 gelap.
- Semua teks ≥ 4,5:1. Batasan: `neutral` hanya untuk grafis, bukan teks.

### 3.2 Token sinyal peta & topologi (`--map-*`, `--sig-*`, dicerminkan di `src/mapPalette.ts`)

| Token | Terang (ground `#ECEAE3`) | Rasio | Gelap (ground `#141715`) | Rasio | Dipakai untuk |
|---|---|---|---|---|---|
| `--map-ground` | `#ECEAE3` | – | `#141715` | – | background MapLibre |
| `--sig-normal` | `#3E423D` | 8,50 | `#C5C9C1` | 10,75 | perangkat sehat (grafit), link UTP |
| `--sig-unknown` | `#7A7E76` | 3,44 | `#6E7269` | 3,67 | tanpa data: glyph **berongga** putus-putus |
| `--sig-maint` | `#56657A` | 4,93 | `#8C9BB0` | 6,39 | maintenance + badge kunci pas |
| `--sig-warn` | `#A66800` | 3,79 | `#E4AA45` | 8,71 | peringatan + takik "!" |
| `--sig-down` | `#C42B33` | 4,66 | `#FF6E66` | 6,60 | down + cincin luar |
| `--sig-select` | = accent | 6,22 | = accent | 7,95 | seleksi, guide editor, jejak jalur |

**Simulasi deuteranopia (ΔE76, makin besar makin beda):** normal vs down 42,9 (terang) / 36,5 (gelap): grafit-normal membuat down terbaca jelas tanpa hue. warn vs down hanya 17,0 / 21,6, jadi **aturan keras: warn dan down wajib beda bentuk** (takik "!" vs cincin + ukuran lebih besar), bukan hanya warna.

### 3.3 Seri chart 1–5

| Seri | Terang | Gelap | Pola garis (wajib untuk seri ≥ 2) |
|---|---|---|---|
| 1 petrol | `#0D5C75` | `#5BB8D4` | solid |
| 2 terakota | `#A8461C` | `#E8875C` | `4 2` |
| 3 grafit | `#5C615A` | `#A0A59D` | `1 2` |
| 4 lumut | `#4F6B2A` | `#9CC062` | `6 2 2 2` |
| 5 baja | `#4A5D78` | `#9DB0CC` | `2 4` |

Semua ≥ 5,4:1 di atas bg. Di deuteranopia seri 1 vs 5 (ΔE 5,8) dan 2 vs 4 di gelap (ΔE 4,2) berdekatan, jadi pola garis **tidak opsional**. Seri chart tidak memakai warna status. Satu seri = tanpa legenda. Gradien area di `AreaChart.tsx:47-48` dihapus (isi datar 8% atau tanpa isi). Coverage RSSI: ramp satu hue petrol (pucat = lemah), zona mati diarsir, bukan pelangi merah-hijau.

---

## 4. Sistem desain

**Font.** Default: **tidak ganti dulu** (Plus Jakarta Sans + Geist Mono sudah terpasang) di fase 1–4. Usulan untuk diputuskan owner: IBM Plex Sans + Plex Mono (karakter teknik/denah, angka tabular asli). Tolak usulan tiga keluarga font (neon-blind). Label peta tetap Noto Sans PBF.

**Skala teks (8 langkah, ganti semua `text-[Npx]`).** micro 11/14 · caption 12/16 · body 13/20 (padat NOC) · body-lg 14/20 (form, dialog, laporan) · title 16/22 · page 20/28 · value 28/32 · wall 40/44 (kiosk). Bobot 400/500/600 saja; 700 hanya hitungan alarm terbuka. Sentence case, tanpa caps bertracking. Angka selalu `tabular-nums`. Tidak ada teks < 11px.

**Radius.** chip 4 · ctl 6 · card 8 · frame 12. `radius-note` dilebur ke card. `rounded-full` hanya avatar, titik perangkat, knob toggle. Radius bersarang turun satu langkah.

**Spasi.** Grid 4px: 4, 8, 12, 16, 24, 32, 48. Tiga kepadatan: padat (Monitoring, Alarm, Perangkat: baris tabel 40, kontrol 32, 44 di `pointer-coarse`), sedang (Ringkasan, Detail, Laporan: baris 44), dinding (Kiosk: body 20, nilai 40).

**Elevasi.** Diam = border 1px saja. `--shadow-float` hanya untuk benda di atas peta (panel melayang, tombol peta, HUD, popover, toast). `--shadow-modal` hanya dialog. Hapus `shadow-xs` di kontrol dan `shadow-2xl`.

**Motion.** Durasi yang ada di `motionTokens.ts` dipertahankan (50/120/200/320 ms). Animasikan hanya transform/opacity/warna; tidak ada `transition: all`. Layar sehat tidak bergerak (tanpa titik berkedip). Kritis baru: cincin mengembang 3× lalu diam; Kiosk ulang tiap 10 dtk sampai di-ack. `prefers-reduced-motion` mematikan semua. Fokus: outline 2px accent, offset 2px, tanpa transisi.

**Primitif (`src/components/ui/`, konsensus 3 planner komponen).** Button (primary/secondary/ghost/danger · sm/md), IconButton (wajib `aria-label`), Segmented (radiogroup + panah), Tabs (roving tabindex), Badge/StatusBadge, Card/Panel/Section, Table/DataTable (sort, densitas, kartu di < md), Field (Input/Search/Select + pesan error), Dialog/ConfirmDialog, Toast, EmptyState/ErrorState, Skeleton. Komponen hanya memakai token peran, tidak pernah `slate-*` atau nama warna. Detail API: [plan-agy-nadhif-opus.md §3](plan-agy-nadhif-opus.md).

**StatusBadge.** Ikon tetap (XCircle, AlertTriangle, CheckCircle2, HelpCircle) supaya makna tidak bergantung warna. Hanya badge down yang terisi solid (`--fw-error-fill`).

---

## 5. Peta & topologi

Prinsip: gambar grafit, warna hanya untuk abnormal, setiap state punya bentuk. Detail per layer: [plan-opus.md §4](plan-opus.md) dan [plan-agy-bahar-hydrogen.md §2](plan-agy-bahar-hydrogen.md).

- **Satu sumber warna peta:** `src/mapPalette.ts` (`MAP.light`/`MAP.dark`) diimpor MapView, Topology, Ruler, report.ts (selalu light), legenda Insights & Topology. Tes vitest memastikan nilainya sama dengan `tokens.css`.
- **Jenis perangkat = bentuk, satu warna:** router lingkaran, switch persegi, AP kipas/segitiga, server persegi panjang tegak, lainnya belah ketupat. Lewat layer `symbol` SDF; id layer `devices`/`devices-hit` dipertahankan supaya handler klik tetap jalan.
- **Status = isi + ukuran + tanda:** normal grafit 14px; unknown berongga putus-putus; maintenance + badge kunci; warn 16px + takik "!"; down 18px + cincin luar statis; seleksi = cincin accent 3px (ganti oranye `#e8590c`).
- **Gedung & ruangan:** sehat = isi netral; warn = outline putus-putus; down = arsir + outline tebal + chip hitungan di centroid; unknown = arsir netral. Highlight lantai tidak lagi kuning (`#ffec99` terbaca peringatan).
- **Link = gaya garis, bukan hue:** UTP solid 2px, fiber garis ganda 3px, wireless putus-putus, backbone 4,5px; down/warn ganti warna tapi pertahankan gayanya.
- **Topologi:** node berbatas `--fw-border`; health dikodekan tepi (degraded tepi kiri warn, split border putus-putus down, down border solid + tint). Bingkai ring tanpa ungu (`#7048e8` dihapus). Kanvas & MiniMap ikut tema.
- **Warna ruangan tersimpan di DB** (`p.color`/`floorColor` pastel lama): dipetakan saat render (nilai sama dengan DEF lama = "tanpa warna"). **Tidak ada migrasi data.** Kalau suatu saat migrasi dibutuhkan, backup DB prod dulu.

---

## 6. Arsitektur informasi & layar

**Navigasi (agy-bahar + sonnet).** Shell: rail kiri 216/56px dengan grup, header 52px, satu pill status, `Ctrl+K` command palette, satu `<main>`, skip link, menu admin disembunyikan per peran. Header `/digital-twin` di 375px: aksi Replay/Sim masuk menu overflow.

**Konsolidasi route.**
- Ringkasan `/`: panggung peta 8/4 + panel triase (alarm terbuka + anomali kritis + status gedung); ribbon telemetri satu baris menggantikan 4 kotak KPI; hanya "perangkat bermasalah", bukan tabel penuh.
- Perangkat `/perangkat`: satu-satunya tabel perangkat, 12 kolom penuh, bilah faset (status, jenis + filter Server, gedung, port), state di URL.
- Detail `/perangkat/:id`: halaman detail kanonis; inspector di peta jadi ringkasan + link ke sini. Perbaiki kebocoran seleksi global (`DeviceDetail.tsx:175`).
- Alarm `/alarm`: tab Aktif / Riwayat / Maintenance (+ Anomali), pohon root-cause, toolbar triase, kartu ponsel dengan tombol 44px, konfirmasi inline (bukan `confirm()`).
- Pemantauan `/pemantauan`: **default dipertahankan sebagai halaman telemetri** (ping/RTT, pola topologi, LibreNMS) tapi dibangun ulang di atas primitif bersama dan token `--fw-*`; tidak lagi menampilkan tabel perangkat atau "Alarm aktif" sendiri. (Opsi agy-bahar: dilebur ke Ringkasan/Alarm/Perangkat. Lihat pertanyaan Q3.)
- Laporan `/laporan`: semua ekspor di satu menu (SLA CSV/Cetak, Excel inventaris, PDF denah, label QR) dengan state memproses + toast hasil.
- Akses `/akses`: log audit jadi tabel penuh dengan filter & ekspor; error satu fetch tidak mengosongkan halaman.
- Kiosk `/dinding`: dua zona tetap (alarm selalu terlihat + rotasi), kontrol jeda, dark default.

**Layar peta (agy-bahar + agy-bahar-sonnet).**
- Area aman overlay: satu dock status bawah untuk Sim/Replay/Menonton, slot sudut tetap, skala z-index di token.
- Mode lihat: panel kiri Jelajah/Analisis, inspector kanan kontekstual, pill mode di atas.
- Mode edit: bar konteks 48px (tombol "Selesai" dipisah dari "Urungkan semua"; ganti label "Batal edit" karena perubahan sudah tersiar langsung), dock alat bawah, panel kanan tab Properti/Lantai/Periksa, satu slot notifikasi, status sinkron tiga keadaan. `beforeunload` berdasar perubahan tertunda, bukan `canUndo`.
- Preview peta (Ringkasan, detail): `cooperativeGestures` supaya halaman tetap bisa di-scroll.

**Fungsi lintas halaman (sonnet R1–R4).**
- `<Toaster/>` + `<ConfirmHost/>` dipasang sekali di `App.tsx`, dihapus dari `DigitalTwin.tsx:439-440`.
- Satu sumber per metrik: online/down dari live state (`useLiveDevices`), alarm dari `/api/alarms`.
- Hook `useQueryState(key, default)` di `src/router.ts` untuk semua filter/tab/periode.
- Loading/empty/error di setiap kartu dan halaman (Skeleton/EmptyState/ErrorState bersama). "0 dari 0" saat loading diganti skeleton.
- Tombol Ack punya state sibuk (tidak kirim dua kali). Form maintenance divalidasi dengan pesan per field.
- Hapus `'-8 mnt'` (`Anomalies.tsx:28`). Metrik dummy diberi chip "Data contoh" sampai SNMP nyata ada.

**Microcopy.** Daftar penulisan ulang teks per file:baris: [plan-agy-nadhif-hydrogen.md §5](plan-agy-nadhif-hydrogen.md).

---

## 7. Stack (jawaban untuk "chartjs, nextjs, react")

| Pilihan | Keputusan | Alasan |
|---|---|---|
| React 19 + Vite | **Tetap** | Sudah dipakai; SPA dengan server sendiri, Yjs, MapLibre. |
| Next.js | **Tidak** | Tidak ada SSR/SEO yang dibutuhkan; pindah berarti tulis ulang routing + server + kolaborasi realtime, risiko regresi tinggi, nol perbaikan tampilan. |
| Chart.js | **Tidak** | Render canvas, tidak membaca CSS var (tema harus diulang di JS), tambah bundle, sulit diberi pola garis & a11y. Chart SVG sendiri (`AreaChart`, `StackedBars`) sudah membaca token; cukup dirapikan: 5 seri, pola garis, celah `null`, tooltip yang bisa dibaca screen reader. `HourChart` di Monitoring dihapus. |
| Tailwind v4 + token | **Tetap, diperketat** | Satu set token; lint melarang kelas warna mentah. |
| Lucide | **Tetap** | Ganti semua emoji/glyph unicode. |

Kalau owner tetap ingin Next.js atau Chart.js, jadikan fase terpisah setelah fase 8 dengan estimasi sendiri.

---

## 8. Fase eksekusi

Setiap fase = satu PR/merge kecil ke `feat/formwork-dashboard`, bisa di-revert sendiri, dan tidak boleh lanjut sebelum gerbangnya lulus (§9). Edit di worktree ini, bukan di `main`.

| Fase | Isi | Sumber |
|---|---|---|
| **0. Pagar** | `palette-check.py` → tes vitest `tests/palette.test.ts` (parse `tokens.css`, cek kontras & ΔE deutan). Skrip `scripts/ui-gate.sh`: grep warna mentah, lalu screenshot + axe lewat container sekali pakai (`mcr.microsoft.com/playwright` + `@axe-core/playwright` via `npx`, bukan dependensi proyek) ke :5175. Login memakai akun gerbang khusus yang kredensialnya dibaca dari env/file di luar repo (tidak pernah di `.scratch` atau commit). Baseline screenshot semua route sebelum diubah. | advisor, opus |
| **1. Perbaikan cepat fungsi** | Host Toast/Confirm ke `App.tsx`; hapus `-8 mnt`; Ack busy state; `cooperativeGestures` preview peta; satu sumber metrik online/alarm. | sonnet R1, R3 |
| **2. Palet dalam satu commit (shim)** | Tulis ulang `tokens.css` dengan §3. Di `index.css`, arahkan `--color-dash-*`, `slate/primary/red/emerald/amber`, `--status-*` ke token baru (alias, belum dihapus). `--color-white`/`.text-white`/`.on-ink` diarahkan ke token. Perbaiki `Shell.tsx:52` & `Kiosk.tsx:27` ke `--fw-error-fill`. Hapus glass. Mode gelap harus tetap jalan di semua halaman. | opus aksi 1, nadhif-opus langkah 1-2 |
| **3. Warna peta** | `src/mapPalette.ts` + tes paritas; pindahkan semua literal peta; basemap hangat; layer symbol SDF (bentuk = jenis, isi/ukuran/tanda = status); link per gaya garis; gedung/ruangan sesuai §5; topologi ikut tema. | opus aksi 2-4, agy-bahar-hydrogen |
| **4. Primitif** | Bangun ulang `btn()`/`solidBtn`/dll di atas `Button` baru (±46 file berubah tampilan tanpa edit call site). Satukan EmptyState, Segmented, Tabs, Dialog, StatusBadge (label Indonesia), DataTable. | nadhif-opus, hydrogen-components, neon-components |
| **5. Shell & IA** | Rail baru, header, command palette, `useQueryState`, menu per peran, overflow header mobile, konsolidasi ekspor ke Laporan. | agy-bahar, sonnet R4 |
| **6. Halaman data** | Ringkasan, Perangkat, Detail, Alarm, Anomali, Pemantauan, Laporan, Akses, Kiosk sesuai §6. | agy-nadhif, sonnet |
| **7. Layar peta & editor** | Area aman overlay, mode lihat vs edit, editor ikut tema, notifikasi editor, label "Selesai". | agy-bahar, agy-bahar-sonnet |
| **8. Bersih-bersih** | Codemod sisa `slate-*`/`dash-*`/hex per file (DevicePanel 68, ui.ts 61, Insights 56, Topology 40, …), hapus shim dan token lama, skala teks/radius/shadow, motion & reduced-motion, microcopy. Tambah aturan lint pelarang kelas warna mentah. | haiku, opus aksi 8-10 |

Font Plex (bila disetujui) masuk fase 8, terpisah, supaya bisa di-revert sendiri.

---

## 9. Gerbang kualitas (jaminan "tidak slop", dalam bentuk perintah)

Tidak ada yang bisa menjamin selera. Yang bisa dijamin: tidak ada fase yang lolos tanpa semua cek berikut hijau.

1. **Build & tes:** `npm run typecheck && npm run lint && npm test` lulus. Build lewat Docker Node 22 (`docker build -t campus-netmap:formwork .`).
2. **Kontras & buta warna:** `tests/palette.test.ts` lulus: semua token teks ≥ 4,5:1, grafis ≥ 3:1, `mapPalette.ts` == `tokens.css`, ΔE deutan normal-vs-down ≥ 30.
3. **Satu sumber warna:** setelah fase 8, `rg -n '#[0-9a-fA-F]{3,8}\b|rgba?\(|hsl\(' src --glob '!src/formwork/tokens.css' --glob '!src/mapPalette.ts' --glob '!src/plan.ts'` kosong (selain allowlist yang tertulis di skrip), dan `rg -n '\b(slate|violet|purple|indigo|sky|amber|emerald|red)-[0-9]{2,3}\b|dash-' src` kosong.
4. **Aksesibilitas:** axe-core (via Playwright/puppeteer di container, bukan dependensi produksi) nol pelanggaran serious/critical di `/`, `/perangkat`, `/perangkat/:id`, `/alarm`, `/pemantauan`, `/laporan`, `/akses`, `/digital-twin`, `/dinding`.
5. **Mata:** per route 4 screenshot (terang/gelap × 1440/390) + 1 screenshot peta dengan filter deuteranopia. Dicek terhadap checklist hallmark + taste-skill (anggaran warna < 3% di kampus sehat, tanpa item ban list, tanpa sel bento yatim, tanpa scroll horizontal di 390).
6. **Review model lain:** setiap fase direview model yang berbeda dari pembuatnya (contoh: dikerjakan Sonnet, direview Opus atau Gemini) khusus mencari slop dan regresi fungsi.
7. **Deploy uji:** hanya ke container `campus-netmap-formwork` (:5175) setelah backup data; prod :5173 tidak disentuh tanpa perintah.

---

## 10. Pertanyaan untuk owner (semua punya default; kerja tidak menunggu jawaban)

| # | Pertanyaan | Default bila tidak dijawab |
|---|---|---|
| Q1 | Palet hangat "Batu & Petrol" (§3) atau Alternatif B dingin graphite + cobalt (Opus)? | Batu & Petrol |
| Q2 | Perangkat sehat di peta tampil grafit (tanpa hijau)? Hijau tetap di badge/teks. | Ya, grafit |
| Q3 | `/pemantauan` dipertahankan sebagai halaman telemetri, atau dilebur ke Ringkasan/Alarm/Perangkat? | Dipertahankan, dibangun ulang |
| Q4 | Jenis perangkat hanya lewat bentuk (satu warna), atau tetap 4 warna jenis? | Bentuk saja |
| Q5 | Label status: Indonesia (Normal/Mati/Peringatan/Tak diketahui) atau UP/DOWN? | Indonesia |
| Q6 | Tombol utama: isi gelap `--fw-fg` (gaya Formwork) atau isi accent petrol? | Isi gelap; accent untuk seleksi & fokus |
| Q7 | Font: tetap Plus Jakarta + Geist Mono, atau ganti IBM Plex Sans + Plex Mono? | Tetap dulu; Plex diuji di fase 8 |
| Q8 | Ada warna resmi kampus/Polines yang harus jadi aksen? | Tidak; petrol |
| Q9 | Metrik dummy (`/api/metrics`) di prod: tampil dengan chip "Data contoh" atau disembunyikan? | Tampil + chip |
| Q10 | Route yang wajib nyaman di HP? | Alarm (ack) dan peta |

Pertanyaan lain yang lebih kecil dari para planner tetap ada di bagian "Open questions" tiap `plan-*.md`, dan diputuskan saat fasenya dikerjakan.

---

## 11. Batas & risiko yang diketahui

- Semua planner hanya membaca kode. Tumpang tindih overlay, overflow header, dan scroll trap **belum dicek di browser** ([runtime?]); fase 0 mengambil baseline screenshot untuk membuktikannya.
- Halaman `/login`, `/admin`, `/account` dirender server (bukan SPA) dan belum dibaca planner. Gaya dan alur `returnTo` saat sesi habis perlu dicek saat fase 5.
- Beberapa nomor baris di `report.ts` dan `HistoryPanel.tsx` perkiraan (±5).
- Layer SDF tidak bisa menggambar outline putus-putus atau takik: perlu gambar varian per bentuk (`-hollow`, `-notch`). Estimasi fase 3 paling berat.
- Warna kolaborator (8 warna) belum dicek jarak hue-nya.
- Planner agy-bahar-opus gagal karena kuota Claude di akun Agy Bahar habis; diganti dua run blind (Neon, Hydrogen).
