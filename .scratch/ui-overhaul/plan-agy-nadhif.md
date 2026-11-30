# Plan Overhaul UI/UX: Campus NetMap / NetTwin (agy-nadhif)

**ID:** `agy-nadhif` · **Lensa:** `DATA SCREENS + RESPONSIVE` · **Scope:** Hallmark `redesign: full`, `scope: app`, `modes: light+dark` · **Target:** `/opt/campus-netmap-formwork` (branch `feat/formwork-dashboard`) · **Mode:** Planning only (zero code edits).

---

## 0. Arah Desain (Hallmark App Screen + Formwork)

Campus NetMap / NetTwin adalah **workbench operasional NOC & infrastruktur kampus**, bukan dasbor SaaS generik. Rencana ini membuang pola templat berulang (`StatStrip` 4-kartu + grid `8/4` berkotak penuh pada 6 halaman) dan memberi tiap layar **satu objek operasional utama**:

- **`/` (`Overview.tsx`):** Peta Digital Twin + antrean triase insiden aktif dalam satu layar padat.
- **`/pemantauan` (`Monitoring.tsx`):** Telemetri ping/RTT real-time, kesehatan pola topologi, dan sinkronisasi LibreNMS (tanpa duplikasi token legacy).
- **`/alarm` (`Alarms.tsx`):** Buku besar insiden akar masalah (*root-cause incident ledger*) dengan triase 1-klik.
- **`/perangkat` (`Devices.tsx`):** Tabel inventaris 12-kolom penuh dengan faset interaktif.
- **`/perangkat/:id` (`DeviceDetail.tsx`):** Forensik anomali AI & port antarmuka adaptif.
- **`/anomali` (`Anomalies.tsx`):** Tren 7 hari yang bisa diklik sebagai filter + antrean skor AI jujur.
- **`/laporan` (`Laporan.tsx`):** Matriks kepatuhan SLA per gedung & perangkat siap cetak.
- **`/dinding` (`Kiosk.tsx`):** Wallboard 2-zona dengan kolom alarm persisten (anti-buta insiden).
- **`/akses` (`Access.tsx`):** Matriks peran pengguna + log audit 12-kolom yang bisa disaring.

**Aturan dasar (Hallmark Floor & Anti-Slop):**
1. **Tipografi:** Pertahankan `Plus Jakarta Sans Variable` + `Geist Mono Variable` (`src/index.css:8,12`, tersedia di `package.json:17-18`). Ubah bobot teks isi default dari `500` (`src/formwork/tokens.css:8`) menjadi `400` di terang dan `350`/`400` di gelap (`dark-mode.md:23`), pertahankan `600` judul dan `700` angka besar. Wajib `tabular-nums` pada semua angka/tabel/sumbu grafik.
2. **Konstruksi & Tata Letak:** `overflow-x: clip` pada `html, body` (`src/index.css:82`), `:focus-visible` instan pada semua elemen interaktif (termasuk titik SVG grafik), `>= 16px` ukuran input di ponsel (`< 40rem`) agar tidak memicu zoom iOS, nol ikon emoji, nol `rounded-2xl`, nol metrik fiktif, nol em-dash (`—`) pada salinan UI. Bahasa antarmuka tetap **Bahasa Indonesia**.

---

## 1. Temuan Audit Lintas-Halaman (P0 / P1 / P2)

### [P0] Konflik 3 Sistem Token & Warna Hardcoded
- **Temuan:**
  - Token Formwork `--fw-*` (`src/formwork/tokens.css:54-101`).
  - Token lama `--color-dash-*` (`src/index.css:13-26,180-193`) dipakai eksklusif oleh `src/pages/Monitoring.tsx:22-415`. Nilainya sudah melenceng: `--fw-warning: #ad7300` vs `--color-dash-warning: #945e00`; `--fw-success: #00863f` vs `#007a38`; `--fw-chart-2: #008986` vs `#007d7a`.
  - Token Tailwind legacy `slate-*`, `primary-*`, dan `--status-*` (`src/index.css:29-53,68-80,98-211`).
  - Kelas warna mentah di `src/ui.ts:68` (`DEV_DOT`: `bg-orange-600`, `bg-blue-600`, `bg-emerald-600`, `bg-violet-600`) yang dipakai di `src/pages/Devices.tsx:75,109` dan `src/pages/MapPanel.tsx:96`.
  - Hex mentah di kanvas peta `src/components/MapView.tsx:66,126-127,270,683`.
  - Hanya ada 2 token seri grafik (`src/formwork/tokens.css:49-50`).
- **Dampak:** Tampilan antarmuka terpecah antara `/pemantauan` dan halaman lain; perubahan palet tidak merambat ke grafik, badge perangkat, dan peta.

### [P0] Kegagalan Kontras WCAG AA (Terverifikasi Numerik)
- `src/shell/Shell.tsx:52` & `src/pages/Kiosk.tsx:27` + `src/index.css:217`: `bg-(--color-error) text-white` di mode `.dark` menaruh `#ffffff` di atas `#f97772` = **2.65:1** (GAGAL AA 4.5:1 — badge angka alarm di sidebar dan peringatan `DATA BASI` di dinding NOC sulit terbaca).
- `src/formwork/tokens.css:67`: `--fw-warning: #ad7300` di mode terang = **3.85:1** pada `bg` (`#f9fafc`), **3.65:1** pada `surface` (`#f3f4f7`) — GAGAL AA.
- `src/formwork/tokens.css:66`: `--fw-success: #00863f` di mode terang = **4.49:1** pada `bg`, **4.26:1** pada `surface` — GAGAL AA.
- `src/formwork/tokens.css:61`: `--fw-subtle: #6a6c70` di mode terang = **4.37:1** pada `surface-2` (`#e8eaef`) — GAGAL AA.
- `src/formwork/tokens.css:69`: `--fw-chart-2: #008986` = **4.08:1** pada `bg`.
- `src/formwork/tokens.css:82`: `--fw-bg: #090a0d` di mode gelap nyaris hitam murni (silau kontras berlebih di ruang NOC redup; aturan Hallmark `dark-mode.md:13` mensyaratkan L 12–18%).

### [P0] Metrik Palsu / Hardcoded (Melanggar Hallmark Floor #8)
- `src/pages/Anomalies.tsx:28`: menulis `delta: '-8 mnt'` secara statis di JSX, tidak berasal dari objek `AnomalyHistory` (`/api/metrics/anomalies/history`). Harus dihapus atau dihitung murni dari API.

### [P0] Halaman Duplikat & Kontradiksi Data (`Monitoring.tsx` vs `Overview.tsx`)
- `src/pages/Monitoring.tsx:36-119` menduplikasi komponen Formwork secara lokal (`CardHead` di `:42`, `Spark` di `:52`, `Stat` di `:66`, `HourChart` di `:80`, `btnOutline` di `:40`) dengan kelas `dash-*`.
- `Monitoring.tsx` mengambil data `/api/status` + `/api/nms` sementara `Overview.tsx` memakai `/api/metrics`, sehingga jumlah perangkat online/alarm bisa berbeda antar halaman tanpa kejelasan peran.

### [P0] Jebakan Gulir Horizontal di Ponsel & Hilangnya Aksi Utama
- Tabel memaksa lebar minimum desktop tanpa tata letak kartu ponsel: `src/pages/Alarms.tsx:41,145` (`min-w-[760px]`, menyembunyikan tombol `Ack` di luar layar kanan), `src/pages/Anomalies.tsx:55` (`min-w-[760px]`), `src/pages/Laporan.tsx:69` (`min-w-[760px]`), `src/pages/Monitoring.tsx:292` (`min-w-[820px]`), `src/pages/DeviceDetail.tsx:105` (`min-w-[520px]`), `src/pages/Access.tsx:62` (`min-w-[520px]`).
- `src/pages/Overview.tsx:273`: tombol `ExportButton` hanya dikirim ke `actions` (`hidden lg:flex` di `Shell.tsx:170`) tanpa `mobileActions`, sehingga ekspor PDF hilang total di ponsel/tablet.
- `src/pages/Monitoring.tsx:245,309,389`: tombol (`h-[26px]`, `min-h-7`, `h-6`) tidak memiliki kelas `pointer-coarse:min-h-11` (melanggar target sentuh 44px).

### [P0] Grid Bento Rusak & Sel Yatim (Hallmark F20)
- `src/pages/Overview.tsx:278-286`: `Capacity` (`lg:col-span-4` di `:285`) jatuh sendirian ke baris baru meninggalkan 8 kolom kosong di sebelah kanan (sementara `Devices` ada di `col-span-8` + `Events` di `col-span-4` di `:283-284`).
- `src/pages/Monitoring.tsx:362`: grid memakai `lg:grid-cols-2` saat LibreNMS nonaktif (`!L`), padahal hanya 1 kartu (`Pola topologi`) yang dirender sehingga separuh layar kosong.
- `src/pages/Monitoring.tsx:228,68`: saat `L` aktif, `Stat` berjumlah 5 item (`lg:grid-cols-5`) pada grid 2 kolom di ponsel, membuat item ke-5 yatim dengan garis tepi kanan patah (`max-lg:odd:border-r`).

### [P0] Kiosk Membutakan Operator 67% Waktu & Tanpa Kontrol Jeda
- `src/pages/Kiosk.tsx:16,110,126`: merotasi 3 panel penuh setiap `?rotasi` detik. Saat panel menampilkan Peta atau Gedung, daftar `Down sekarang` dan `Kejadian terbaru` hilang 2/3 waktu.
- `src/pages/Kiosk.tsx:65-71`: daftar down hanya membaca `useLiveDevices()`, belum menyaring jendela maintenance aktif maupun pengelompokan root-cause dari `/api/alarms`.
- `src/pages/Kiosk.tsx:110-149`: tidak ada tombol Jeda/Lanjut rotasi atau pemilih panel manual (melanggar Hallmark `craft.md:57` gate 18), serta memakai `rounded-2xl` yang dilarang (`:55, :144`).

### [P1] Cacat Komponen Bersama di `src/formwork/`
- `src/formwork/ui.tsx:99`: ukuran `Segmented` terbalik (`size === 'sm' ? 'h-7' : 'h-6.5'` — `sm` lebih tinggi daripada `md`).
- `src/formwork/ui.tsx:56-60`: `StatStrip` mengunci grid 4-kolom dengan logika indeks kaku (`i === 1`, `i === 3`); patah untuk 3 atau 5 metrik.
- `src/formwork/ui.tsx:30-33`: `Dot` dan `BadgeDot` mengandalkan warna saja (tanpa pembeda bentuk untuk penderita buta warna / CVD).
- `src/formwork/AreaChart.tsx`:
  - `:32`: `padL = 30` memotong label sumbu Y > 3 karakter (mis. `100%` atau `1000`); `padR = 84` di `<480px` terpotong jika label seri panjang.
  - `:59-60`: label `marker` selalu rata kiri (`x - 4`, `textAnchor="end"`), terpotong di tepi kiri jika `markerIndex` berada di awal grafik.
  - `:72`: pencegahan tabrakan label ujung kanan hanya memeriksa 2 seri pertama (`si && ... series[0]`), rusak jika >= 3 seri.
  - `:79`: `outline-none` pada elemen `tabIndex={0}` tanpa cincin fokus pengganti yang jelas (melanggar Hallmark Floor #6).
  - `:46-49`: gradasi isi area hanya terikat pada `--color-chart-1` dan opasitas `0.16` tidak diturunkan di mode gelap.
- `src/formwork/BarChart.tsx`:
  - `:6,12`: memakai `viewBox="0 0 560"` statis tanpa `ResizeObserver`, menyebabkan teks `11px` menyusut tak terbaca di ponsel.
  - `:20-29`: tanpa tooltip/scrubber interaktif, tanpa fokus keyboard, tanpa filter klik per hari, dan `rx="2"` dipasang pada kedua segmen tumpukan sehingga sambungan tengah berlekuk.

### [P1] Pelanggaran Hallmark Floor, A11y & Status UI
- `src/pages/Devices.tsx:24`: memakai karakter emoji `' ⚠'` sebagai ikon status antarmuka.
- `src/pages/Alarms.tsx:153`: memakai tanda titik tengah `·` sebagai pemisah metadata.
- `src/pages/Monitoring.tsx:380,414`: panah `↗` menempel langsung di teks tautan (`semua ↗`, `Buka LibreNMS ↗`).
- `src/pages/Alarms.tsx:53`: memakai karakter Unicode `▾` / `▸` alih-alih ikon Lucide `ChevronRight` berotasi.
- `src/pages/Alarms.tsx:158`: memakai `window.confirm()` native browser yang memblokir thread UI.
- Status memuat & error yang hilang/inkonsisten: `Access.tsx:49-52` kosong total saat loading; `Anomalies.tsx:16-30` & `Devices.tsx:31-40` berkedip angka `0` sebelum data tiba; `Laporan.tsx:64-66` memakai `EmptyState` untuk kondisi loading maupun error tanpa tombol *Coba lagi*.
- Filter/tab tidak tersimpan di URL: `Alarms.tsx:177`, `Devices.tsx:33`, `Laporan.tsx:37`, `Monitoring.tsx:135-138`.
- `src/shell/Shell.tsx`:
  - `:15-24`: tidak ada tautan navigasi menuju layar dinding (`/dinding`).
  - `:136`: menyembunyikan rail ikon `w-15` di bawah `lg` (`1024px`), memaksa tablet (`md` 768–1023px) memakai hamburger menu.
  - `:168`: badge `Data dummy` disembunyikan di ponsel (`max-sm:hidden`).

### [P2] Ergonomi Operasional NOC
- `src/pages/Overview.tsx:277`: tidak menampilkan ringkasan alarm aktif dari `/api/alarms` ataupun banner window maintenance yang sedang meredam alarm.
- `src/pages/DeviceDetail.tsx:153-159`: tidak ada tombol salin IP (`navigator.clipboard`) dan tidak ada banner cepat untuk *Ack* bila perangkat sedang berstatus alarm terbuka.
- `src/pages/Access.tsx:60`: teks `"Kelola di halaman Pengguna (/admin)"` hanya string mati, bukan tautan `<a>`.
- `src/pages/Access.tsx:93-107`: log audit 100 baris dijejalkan ke `lg:col-span-4` selebar ~380px tanpa filter aksi keamanan (`login.gagal`, `backup.gagal`).
- `src/pages/Devices.tsx:55`: kartu `Down` meminjam catatan `"latensi median X ms"` yang tidak relevan dan memanggil `lat.sort()` langsung (mutasi array saat render).

---

## 2. Desain Ulang Tata Letak per Halaman (Tanpa Grid Kartu KPI Generik)

### 2.1 `src/pages/Overview.tsx` (`/`, Ringkasan) — **[P0]**
- **Apa yang diubah:**
  1. Hapus `StatStrip` 4-kotak (`Overview.tsx:43-54`). Ganti dengan **Telemetry Ribbon 1-baris** (`44px` di desktop, grid `2x2` hairline di ponsel): `Online X/Y` · `Alarm terbuka N` (tautan ke `/alarm`, bernada error hanya jika `> 0`) · `Latensi X ms` + sparkline mini · `Puncak X.XX Gbps` · `Anomali AI N`.
  2. Tambahkan **Ribbon Insiden & Maintenance** kondisional tepat di bawah header halaman (`Overview.tsx:277`) yang membaca `useAlarms()`: menampilkan jumlah alarm root-cause terbuka dengan tombol `Buka alarm` dan informasi window maintenance aktif.
  3. **Panggung Utama (`lg:grid-cols-12`, rasio `8/4`):**
     - Kiri (`col-span-8`): `MapPanel` (`min-h-[540px]`, mode `Fisik` / `Logis`).
     - Kanan (`col-span-4`): Ganti tumpukan 3 kartu terpisah (`:280`) dengan satu **Panel Triase & Kesehatan Gedung** bertab `Segmented` (`Antrean (N)` | `Gedung (M)` | `Kejadian`) atau split vertikal seimbang: bagian atas daftar gabungan *Alarm Terbuka + Anomali Kritis* (maks 5 item paling mendesak), bagian bawah daftar ringkas *Status per Gedung* 2-kolom padat.
  4. **Baris Kedua (`lg:grid-cols-12`, rasio `7/5`):**
     - Kiri (`col-span-7`): `ThroughputCard` (`AreaChart`, rentang `1 jam | 24 jam | 7 hari`).
     - Kanan (`col-span-5`): **Panel Tekanan Infrastruktur** yang menggabungkan `Link backbone`, `Kapasitas port` (yang sebelumnya menjadi kartu yatim di `:285`), dan ringkasan `Risiko SPOF` (`:232-247`) lewat tab `Segmented` (`Link` | `Port` | `SPOF`) dalam satu wadah setinggi grafik throughput.
  5. **Hapus tabel mini `Devices` 5 baris (`:178-229`)** dan kartu `Events` terpisah (`:250-268`). Ganti dengan satu **Strip Perangkat Bermasalah** 12-kolom penuh di bagian bawah (hanya merender perangkat `down`/`warning`, atau 1 baris tenang `"Semua N perangkat beroperasi normal"` + tombol `"Buka inventaris lengkap -> /perangkat"`).
  6. Pasang `mobileActions` berisi tombol ikon `ExportButton` di `Shell` (`:273`) dan tambahkan prop `fullWidth` pada `RangeControl` untuk mengganti selector CSS rapuh `[&>div]` (`:275`).
- **Mengapa:** Menghilangkan sel bento yatim 8-kolom kosong, menyinkronkan alarm nyata ke halaman utama, menyingkirkan tabel 5-baris yang redundan dengan `/perangkat`, serta memulihkan aksi ekspor di layar sempit.

### 2.2 `src/pages/Monitoring.tsx` (`/pemantauan`, Pemantauan NMS) — **[P0]**
- **Apa yang diubah:**
  1. Hapus seluruh definisi styling & komponen duplikat (`:36-119`: `card`, `title`, `sub`, `btnOutline`, `CardHead`, `Spark`, `Stat`, `HourChart`) serta seluruh referensi kelas `dash-*`. Pakai komponen terpadu dari `src/formwork/`.
  2. Ganti strip KPI `:228-234` (yang rusak saat 5 item di grid 2 kolom) dengan **Telemetry Ribbon** berbasis CSS `gap-px bg-(--color-border)` (`grid-cols-2 sm:grid-cols-4 lg:flex`).
  3. **Baris 1 (`8/4`):** Kiri = `AreaChart` terpadu (menggantikan `HourChart`, mendukung celah `null` dan mode `Availability` / `Latensi`); Kanan = daftar `Alarm & Dampak` live dengan tombol `Sorot di peta`.
  4. **Baris 2 (`12` kolom penuh):** Tabel **Telemetri Perangkat Live** memakai `DataTable` terpadu (header dapat diurutkan berdasarkan Status, RTT, Uptime 24j, Port; tombol filter cepat `Semua | Down | Online | Tidak dipantau`; tampilan kartu pada `< md`).
  5. **Baris 3:** Saat LibreNMS tidak aktif (`!L`), susun **`Pola topologi` (`col-span-6`) + `Kejadian terbaru` (`col-span-6`)** dalam grid 2-kolom penuh agar tidak ada setengah halaman kosong (`:362`). Saat LibreNMS aktif (`L`), tampilkan baris ke-4 **`Alert LibreNMS` (`col-span-7`) + `Pencocokan Perangkat` (`col-span-5`)**.
  6. Perbaiki semua tombol kecil (`:245,309,389`) agar mengikuti `smallBtn` dengan `pointer-coarse:min-h-11`.
- **Mengapa:** Menyatukan desain visual seluruh aplikasi pada satu sumber token, memisahkan fokus `/pemantauan` (telemetri ping, pola topologi, LibreNMS) dari `/` (digital twin + kapasitas), dan menutup seluruh cacat grid/mobile.

### 2.3 `src/pages/Alarms.tsx` (`/alarm`, Alarm & Maintenance) — **[P0]**
- **Apa yang diubah:**
  1. Jadikan tab tingkat atas menjadi 3 tampilan terpisah yang tersimpan di URL (`?tab=aktif|riwayat|maintenance`): **`Aktif (N)`**, **`Riwayat`**, dan **`Maintenance (M)`**. Hentikan penumpukan vertikal tabel aktif dan tabel 100 riwayat sekaligus (`:184-191`).
  2. Tambahkan **Banner Maintenance Persisten** di atas tab `Aktif` setiap kali ada window aktif (`windows.some(w => w.start <= now)`), mencantumkan judul dan waktu selesai sehingga operator langsung paham mengapa sejumlah alarm tampak diredam.
  3. Tambahkan **Toolbar Triase** di atas daftar `Aktif`: filter status (`Semua | Terbuka | Ditangani | Diredam`), pencarian hostname/catatan, dan ringkasan angka root-cause vs terdampak.
  4. Ganti tabel `min-w-[760px]` (`:41`) dengan `DataTable` + **Correlated Root-Cause Tree**:
     - Urutan prioritas otomatis: `open` tereskalasi -> `open` dengan perangkat terdampak (`kids > 0`) -> `open` tunggal -> `ack` -> `suppressed`.
     - Bilah kiri `3px` berwarna semantik pada setiap baris.
     - Tombol lipat anak menggunakan ikon Lucide `ChevronRight` berotasi (bukan `▾/▸` di `:53`).
     - Editor catatan (`:64-69`) dipindah ke **baris disclosure penuh** di bawah baris alarm (tinggi input `h-9`, ukuran font `16px` di ponsel), bukan dicekik di kolom selebar `max-w-72`.
  5. Sediakan tampilan **Kartu Triase Ponsel (`< md`)** dengan tombol sentuh `44px` (`Ack`, `Catatan`, `Sorot dampak`) langsung terlihat tanpa gulir menyamping.
  6. Pada tab `Maintenance`: ganti `confirm()` native (`:158`) dengan konfirmasi inline dua langkah (`Hapus` -> `Yakin hapus? [Ya] [Batal]`), dan ganti titik tengah `·` (`:153`) dengan teks label terstruktur.
- **Mengapa:** Mempercepat *time-to-ack* operator NOC saat insiden besar dan memastikan aksi `Ack` dapat ditekan dari ponsel dalam 1 ketukan.

### 2.4 `src/pages/Anomalies.tsx` (`/anomali`, Anomali AI) — **[P1]**
- **Apa yang diubah:**
  1. **Hapus `delta: '-8 mnt'` (`:28`)** yang hardcoded. Ganti `StatStrip` dengan **Strip Ringkasan Model 1-baris** berisi angka riil saja (Aktif + jumlah kritis, Total 7 hari, Rata-rata penanganan, Positif palsu %, ambang skor `0.80`).
  2. **Baris 1 (`7/5`):** Kiri = `StackedBars` interaktif 7 hari (mengklik sebuah batang hari menyaring tabel riwayat di bawah berdasarkan hari tersebut; tooltip menampilkan rincian Kritis/Peringatan); Kanan = daftar **Sedang aktif** dengan bilah skor visual `0.80..1.00`.
  3. **Baris 2 (`12` kolom penuh):** Tabel **Riwayat anomali** dengan filter `Status` (`Semua | Aktif | Ditangani | Ditutup`), filter `Keparahan` (`Semua | Kritis | Peringatan`), pill hari terpilih, pengurutan kolom, dan kartu ponsel `< md`.
  4. Tambahkan skeleton loading dan `ErrorState` dengan tombol *Coba lagi* saat `h === undefined` atau gagal fetch (`:16`).
- **Mengapa:** Mematuhi integritas data (zero invented delta), memperluas ruang analisis tabel riwayat, dan menjadikan grafik 7 hari sebagai alat filter aktif.

### 2.5 `src/pages/Devices.tsx` (`/perangkat`, Inventaris Perangkat) — **[P1]**
- **Apa yang diubah:**
  1. Ubah dari grid `8/4` yang menjepit tabel 9-kolom (`:58`) menjadi **Workbench Inventaris 12-Kolom Penuh**.
  2. **Gabungkan kartu ringkasan & 3 baris `Segmented` (`:51-63,104-126`)** menjadi **Bilah Faset Interaktif** 2-baris ringkas:
     - Baris A (Status + Jenis): tombol faset berhitung langsung (`Semua (N)`, `Online (N)`, `Peringatan (N)`, `Down (N)`) + filter jenis berbasis ikon Lucide (`Router`, `Switch`, `AP`, `Server`) yang dapat diklik untuk menyaring tabel.
     - Baris B (Gedung + Port + Pencarian): dropdown/chip gedung (memuat jumlah perangkat down per gedung), chip toggle `Port hampir penuh`, dan kotak pencarian di kanan. Semua state disimpan ke query string URL (`?status=&type=&building=&port=&q=&sort=`).
  3. Perbaiki `PortCell` (`:24`): hapus karakter emoji `' ⚠'`, ganti dengan ikon Lucide `AlertTriangle` + label teks `lebih`.
  4. Perbaiki kartu/metrik `Down` (`:55`): pisahkan `Latensi median` ke metrik latensi/jaringan dan salin array (`[...lat].sort(...)`) sebelum mengurutkan.
  5. Gunakan `DataTable` 12-kolom dengan pengurutan (`Hostname`, `Status`, `Latensi`, `Loss`, `Skor AI`, `Port`), paginasi ukuran halaman (`25 / 50 / Semua`), skeleton awal agar tidak berkedip `0`, serta daftar kartu ponsel `< md`.
- **Mengapa:** Menghilangkan ruang berulang pada sidebar kanan pasif `Per jenis` / `Per gedung`, memberi ruang napas pada 9 kolom data teknis, dan menyederhanakan 3 grup tombol `Segmented` yang meluap di layar sempit.

### 2.6 `src/pages/DeviceDetail.tsx` (`/perangkat/:id`, Detail Perangkat) — **[P1]**
- **Apa yang diubah:**
  1. **Header Identitas:** Nama perangkat + `StatusBadge` + metadata inline memakai chip berbingkai (IP dengan tombol salin 1-klik, Peran, Lokasi gedung/lantai/ruang) + tombol `Lihat di peta`. Jika perangkat ini punya alarm aktif di `useAlarms`, tampilkan **Banner Alarm Aktif** di atas ringkasan dengan tombol `Ack alarm` / `Buka di /alarm`.
  2. **Baris Telemetri 4-Sel:** Tampilkan `CPU`, `Memori`, `Latensi ke core`, dan `Uptime` dengan micro-bar kapasitas (`CPU`/`Memori`). Bila perangkat down (`uptimeDays === 0`), tampilkan durasi down yang jelas bukan `"0 hari"`.
  3. **Tata Letak Adaptif (`lg:grid-cols-12`):**
     - *Jika `d.anomaly !== null`:* Baris 1 = `Why` (`col-span-8`) + `Location` & `Rekomendasi tindakan` (`col-span-4`, menempatkan tindakan tepat di samping grafik alasan AI). Baris 2 = `Ports` (`col-span-8`) + `Info perangkat` & `PortSummary` (`col-span-4`).
     - *Jika `d.anomaly === null`:* Jangan render kartu kosong 2-baris setinggi 100px di kiri (`:76`) yang merusak keseimbangan kolom! Ringkas status AI menjadi satu **Strip Status AI Normal** (`1 baris`), lalu naikkan tabel **`Ports` (`col-span-8`)** ke Baris 1 bersebelahan dengan **`Location` + `Info perangkat` (`col-span-4`)**.
  4. Tambahkan filter status pada tabel `Ports` (`Semua | Bermasalah`), tampilan daftar kartu ponsel `< md`, dan kejelasan label antara `"Port fisik di peta"` (`PortSummary`) dan `"Antarmuka SNMP"` (`Ports`).
  5. Ganti skeleton `h-40` generik (`:147`) dengan skeleton berstruktur sesuai tata letak detail.
- **Mengapa:** Menutup celah visual besar pada perangkat sehat (mayoritas perangkat di kampus tidak beranomali) dan menyatukan diagnosis AI dengan rekomendasi tindakan.

### 2.7 `src/pages/Laporan.tsx` (`/laporan`, Laporan SLA) — **[P1]**
- **Apa yang diubah:**
  1. Sinkronkan periode `7 | 30` hari ke URL (`?days=7|30`).
  2. Tambahkan **Strip Agregat SLA Kampus** (4 angka hairline): Uptime rata-rata kampus, Gedung memenuhi target (`X/Y`), Total insiden periode, Cakupan data rata-rata.
  3. Pada tabel hirarkis Gedung -> Perangkat: tambahkan **Bilah Kepatuhan SLA** mini di sebelah angka persentase uptime (`99.840%`) lengkap dengan garis penanda `target` (mis. `99.9%`), sehingga selisih di bawah target langsung terbaca secara spasial tanpa hanya mengandalkan warna kuning baris (`:79, :89`).
  4. Ganti penyalahgunaan `EmptyState` untuk kondisi loading dan error (`:64-66`) dengan **Skeleton Tabel SLA** dan **`ErrorState` + tombol *Coba lagi***.
  5. Tambahkan tampilan **Akordeon Kartu SLA Ponsel (`< md`)** dan kop laporan cetak (`hidden print:block`: judul sistem, rentang tanggal, target SLA, waktu cetak) + tombol `"Buka semua gedung"` sebelum mencetak.
- **Mengapa:** Menjadikan laporan SLA mudah diaudit sekilas oleh pimpinan kampus dan rapi saat dicetak ke PDF/kertas maupun dibuka di ponsel.

### 2.8 `src/pages/Kiosk.tsx` (`/dinding`, Layar Dinding NOC) — **[P0/P1]**
- Dirinci lengkap pada **Bagian 7** di bawah (arsitektur split 2-zona persisten, integrasi `/api/alarms`, kontrol jeda/panel, perbaikan kontras `DATA BASI`).

### 2.9 `src/pages/Access.tsx` (`/akses`, Akses & Log Audit) — **[P1/P2]**
- **Apa yang diubah:**
  1. Perbaiki layar kosong saat fetching (`:49-52`) dengan `PanelSkeleton` dan `ErrorState` dengan tombol *Muat ulang*.
  2. Ubah teks mati `/admin` (`:60`) menjadi tombol tautan nyata `<a href="/admin">` di header halaman untuk admin.
  3. **Tata letak 2-lapis:**
     - Atas: Strip ringkasan 4-item (Pengguna, Admin, Aktif 24j, Login gagal 24j — mengklik `Login gagal` langsung menyaring log audit di bawah).
     - Tengah (`8/4`): Tabel `Pengguna` (dengan filter peran + kotak cari + kartu ponsel) di kiri + matriks `Peran dan izin` ringkas di kanan.
     - Bawah (**`12` kolom penuh**): Keluarkan `Log audit` dari kolom sempit `col-span-4` (`:93-107`) menjadi **Tabel Log Audit Penuh** dengan kolom `Waktu` (mono), `Pengguna`, `Kategori / Aksi` (memberi penekanan visual pada `login.gagal` dan `backup.gagal`), `Target`, dan `Detail`, plus filter kategori (`Semua | Keamanan | Perubahan Peta | Alarm`), pencarian, dan ekspor CSV.
- **Mengapa:** Log audit keamanan adalah fitur forensik inti bagi admin dan sebelumnya terlalu sempit untuk dibaca nyaman.

---

## 3. Wireframe ASCII (`Overview` dan `Alarms`)

### 3.1 `Overview.tsx` (`/`) — Desktop `1440px`
```text
+---------------+--------------------------------------------------------------------------------+
| NetTwin       | Jaringan kampus > Ringkasan          [Live] [Data dummy] [1j|24j|7h] [Ekspor] [Tema] |
| Kampus        +--------------------------------------------------------------------------------+
|               | Online 46/48  | Alarm terbuka 2 -> | Latensi 14 ms ~~ | Puncak 0.84 Gbps | AI 3 |
| [Ringkasan]*  +--------------------------------------------------------------------------------+
| [Digital twin]| [!] 2 alarm terbuka (1 eskalasi): SW-GKB-L2 (+4 terdampak) [Buka alarm] [Peta] |
| [Perangkat]   +-----------------------------------------------+--------------------------------+
| [Pemantauan]  | DIGITAL TWIN JARINGAN KAMPUS       [8/4 Stage]| TRIASE & GEDUNG                |
| [Alarm]  [ 2] |  [Fisik|Logis] [Lt 1 v] [+] [-] [N]           | [Antrean (4) | Gedung | Event] |
| [Laporan]     |  +-----------------------------------------+  | +----------------------------+ |
| [Anomali AI]  |  |   [Gedung A]=======[Core]====[Gedung B] |  | | [!] SW-GKB-L2     Down  24m| |
| [Akses]       |  |      |                           |      |  | |     +4 terdampak · [Peta]  | |
|               |  |   [AP-A2]                    [SW-B1]    |  | | [!] AP-Perpus-03  0.94     | |
| ------------- |  +-----------------------------------------+  | |     Latensi lonjakan       | |
| Polling 30dtk |  48 node, 52 link       Klik node utk detail | | [^] R-Core-01     0.86     | |
| Sinkron 6dtk  +-----------------------------------------------+--------------------------------+
| [B] Admin     | THROUGHPUT ROUTER CORE             [7 cols]   | TEKANAN INFRASTRUKTUR [5 cols] |
+---------------+  Gbps |                        Puncak 0.84    | [Link | Port | SPOF (3)]       |
                |   1.0 |          /\      _--o In 0.72 Gbps    | +----------------------------+ |
                |   0.5 |   /\    /  \--__/ - - Out 0.41 Gbps   | | Core <-> Gedung A     88%  | |
                |   0.0 +----------------------------           | | [================---]      | |
                |       00:00   06:00   12:00   18:00   24:00   | | Core <-> Perpus       62%  | |
                |       Sumbu Y mulai dari 0                    | | [============-------]      | |
                +-----------------------------------------------+--------------------------------+
                | PERANGKAT BERMASALAH (3 dari 48)                      [Lihat semua perangkat ->] |
                | SW-GKB-L2       10.10.2.14   [x] Down        timeout   100.0%        [Detail]   |
                | AP-Perpus-03    10.10.4.21   [^] Peringatan   142 ms     2.4%        [Detail]   |
                +--------------------------------------------------------------------------------+
```

### 3.2 `Overview.tsx` (`/`) — Ponsel `390px`
```text
+---------------------------------------+
| [=] Ringkasan   [Live] [Dummy] [v] [*] |
+---------------------------------------+
| [  1 jam  |   24 jam   |   7 hari   ] |
+---------------------------------------+
| Online 46/48     | Alarm terbuka 2 -> |
| Latensi 14 ms    | Puncak 0.84 Gbps   |
+---------------------------------------+
| [!] 2 alarm terbuka: SW-GKB-L2        |
|     +4 terdampak         [Buka alarm] |
+---------------------------------------+
| DIGITAL TWIN           [Fisik|Logis]  |
| +-----------------------------------+ |
| |   [Peta Kampus 320px tinggi]      | |
| |   [+] [-] [N]        [Peta penuh] | |
| +-----------------------------------+ |
+---------------------------------------+
| TRIASE  [Antrean (4) | Gedung | Event]|
| [!] SW-GKB-L2          Down · 24 mnt  |
| [!] AP-Perpus-03       Skor 0.94      |
+---------------------------------------+
| THROUGHPUT CORE                       |
|  In 0.72 Gbps   - - Out 0.41 Gbps     |
| +-----------------------------------+ |
| |  [AreaChart lebar penuh]          | |
| +-----------------------------------+ |
+---------------------------------------+
| TEKANAN         [Link | Port | SPOF]  |
| Core <-> Gedung A                88%  |
| [================---]                 |
+---------------------------------------+
| BERMASALAH (3)     [Semua perangkat]  |
| [x] SW-GKB-L2               timeout > |
| [^] AP-Perpus-03             142 ms > |
+---------------------------------------+
```

### 3.3 `Alarms.tsx` (`/alarm`) — Desktop `1440px`
```text
+---------------+--------------------------------------------------------------------------------+
|               | Jaringan kampus > Alarm                        [Live] [Sinkron 5 dtk] [Tema] |
|               +--------------------------------------------------------------------------------+
|               | [ Aktif (4) | Riwayat | Maintenance (1) ]                                      |
|               |                                                                                |
|               | [i] Window maintenance aktif: "Ganti UPS Gedung C" s.d. 17:00 (2 diredam)      |
|               |                                                                                |
|               | Filter: [Semua] [Terbuka (2)] [Ditangani (1)] [Diredam (1)]   [Cari alat...] |
|               +--------------------------------------------------------------------------------+
|               | Perangkat & Dampak      Mulai         Durasi   Status      Eskalasi  Oleh      |
|               +--------------------------------------------------------------------------------+
|               | || [x] SW-GKB-L2        28 Nov 14:12  42 mnt   [Terbuka]   2x Tele   -         |
|               | ||   [v 4 terdampak] [Sorot dampak]                                            |
|               | ||   Catatan: Menunggu teknisi cek MCB lantai 2.           [Ack] [Catatan]     |
|               | ||   |-- AP-GKB-201     28 Nov 14:12  42 mnt   Terdampak                       |
|               | ||   |-- AP-GKB-202     28 Nov 14:12  42 mnt   Terdampak                       |
|               | +------------------------------------------------------------------------------+
|               | |  [^] R-Lab-01         28 Nov 13:40  1j 14m   [Ditangani] -         budi      |
|               | |    [Catatan inline terbuka]: "SFP modul diganti, pantau 30 mnt" [Simpan][Btl]|
|               | +------------------------------------------------------------------------------+
|               |    [W] SW-GDC-01        28 Nov 14:00  54 mnt   [Maint.]    -         -         |
+---------------+--------------------------------------------------------------------------------+
```

### 3.4 `Alarms.tsx` (`/alarm`) — Ponsel `390px`
```text
+---------------------------------------+
| [=] Alarm              [Live] [*]     |
+---------------------------------------+
| [ Aktif (4) | Riwayat | Maint. (1) ]  |
| [i] Maint. aktif: Ganti UPS s.d. 17:00|
| [Semua][Terbuka][Ditangani][Diredam]  |
| [ Cari perangkat atau catatan...    ] |
+---------------------------------------+
| || [x] SW-GKB-L2         [2x Tele]    |
| ||     Terbuka · 42 mnt (28 Nov 14:12)|
| ||     +4 perangkat terdampak         |
| ||     "Menunggu teknisi cek MCB"     |
| || [  Ack  ] [ Catatan ] [   Peta   ] |
+---------------------------------------+
| |  [^] R-Lab-01           oleh: budi  |
| |      Ditangani · 1j 14m             |
| |  +--------------------------------+ |
| |  | SFP modul diganti, pantau      | |
| |  +--------------------------------+ |
| |  [   Simpan   ]      [   Batal    ] |
+---------------------------------------+
```

---

## 4. Standar Tabel Operasional (`DataTable` di `src/formwork/`)

Menggantikan 6 implementasi `<table>` ad-hoc (`Overview:201`, `Monitoring:292`, `Alarms:41,145`, `Anomalies:55`, `Devices:70`, `DeviceDetail:105`, `Laporan:69`, `Access:62`):

1. **Wadah & Garis:** Tabel *flush* berpemisah garis rambut horizontal `1px solid var(--color-border)` tanpa garis vertikal sel dan tanpa kotak ganda (*no card-in-card*, Hallmark `craft.md:110`).
2. **Header Kolom:** `text-caption` (`12px`), `font-medium` (500), `--color-muted`, *sentence case*, tanpa tracking kapital. Kolom yang bisa diurutkan memakai `<button>` penuh di dalam `<th>` dengan `aria-sort` dan ikon `ArrowUpDown` / `ArrowUp` / `ArrowDown` (`whitespace-nowrap`). Pada daftar panjang, `thead` lengket (`sticky top-0 bg-(--color-surface)`).
3. **Kepadatan (Density Toggle):** Mode default NOC **Padat** (`36–40px` baris, `py-2 px-3`, `13px` body, `12px` mono untuk IP/VLAN/jam), dengan opsi toggle **Nyaman** (`48px` baris) di toolbar tabel sensitif sentuh, disimpan di `localStorage`.
4. **Perataan & Tipografi:** Teks dan badge status rata kiri; semua kolom angka (`Latensi`, `Loss`, `Skor AI`, `Uptime`, `Durasi`, `Port`) rata kanan (`text-right tabular-nums`); sel kosong memakai `-` berwarna `--color-subtle`.
5. **Interaksi & Fokus:** Hover baris lembut `hover:bg-(--color-surface)`. **Dilarang membuat `<tr>` menjadi elemen klik** (`anti-slop-formwork`); jadikan nama perangkat (`<a>`) dan tombol aksi sebagai target interaktif asli dengan `:focus-visible`.
6. **Perilaku Responsif (`< md` / `< 768px`):**
   - Tabel dengan tombol aksi (`Alarms`, `Devices`, `Monitoring`, `Anomalies`, `DeviceDetail:Ports`, `Access`) **wajib beralih ke Daftar Kartu Triase Ponsel** (`hidden md:table` + `md:hidden`), menjaga Identitas, Status, 1–2 Metrik utama, dan Tombol Aksi (`min-h-11` = `44px`) tetap berada di layar tanpa gulir samping.
   - Untuk tabel referensi multi-kolom di tablet (`Laporan`), pertahankan kolom nama lengket di kiri (`sticky left-0 bg-(--color-bg)`) dengan bayangan tepi tipis penunjuk gulir.
7. **5 State Wajib:** Loading (skeleton baris berbentuk kolom asli), Kosong, Kosong-karena-filter (dengan tombol `"Reset filter"`), Error (`ErrorState` + *Coba lagi*), dan Terisi.

---

## 5. Gaya Grafik & Warna Seri (`AreaChart.tsx`, `BarChart.tsx`, `Sparkline`)

1. **Konsolidasi (`Monitoring.tsx:80-120`):** Hapus `HourChart` lokal. Perluas `AreaChart.tsx` agar mendukung:
   - Segmen terputus untuk data `null` (`(number | null)[]`) ketika polling memiliki jam kosong.
   - Prop `domain?: [number, number]` (mis. `[0, 100]` untuk persentase availability).
   - Penurunan opasitas arsiran area di mode gelap (`.dark`: `0.08 -> 0`, terang: `0.14 -> 0`, per Hallmark `data-viz.md:44`).
2. **Palet 5-Seri + Redundansi Pola Garis (CVD-Safe):**
   - Seri 1 (`--color-chart-1`): Garis utuh (`strokeWidth=1.75`) — Inbound / Nilai utama / Availability.
   - Seri 2 (`--color-chart-2`): Putus panjang (`strokeDasharray="6 3"`, `strokeWidth=1.5`) — Outbound / Perbandingan.
   - Seri 3 (`--color-chart-3`): Titik-titik (`strokeDasharray="2 3"`, `strokeWidth=1.75`).
   - Seri 4 (`--color-chart-4`): Garis-titik (`strokeDasharray="8 3 2 3"`, `strokeWidth=1.5`).
   - Seri 5 (`--color-chart-5`): Putus halus (`strokeDasharray="3 3"`, `strokeWidth=1.25`) — Baseline / Referensi.
3. **Perbaikan Geometri & A11y `AreaChart.tsx`:**
   - **Padding dinamis:** Hitung `padL = Math.max(36, maxTickChars * 7 + 12)` agar angka `100%` atau `1200` tidak terpotong (`:32`).
   - **Label responsif `< 520px`:** Pindahkan label ujung kanan (`:72`) ke **Bilah Legenda & Readout di atas SVG** (`padR = 12`) di ponsel; di desktop, jalankan pemeriksa jarak vertikal minimal `15px` untuk semua N seri (bukan hanya seri 0 vs 1).
   - **Marker aman:** Jika `marker.index < labels.length * 0.25`, balik `textAnchor="start"` di `x + 4` agar teks marker (mis. `"Terdeteksi 00:15"`) tidak keluar ke kiri SVG (`:60`).
   - **Fokus & Sentuh:** Hapus `outline-none` (`:79`), gambar lingkaran fokus `stroke="var(--color-accent)"` di titik aktif saat fokus keyboard, dan tambahkan `onPointerMove`/`onPointerDown` untuk *scrubbing* jari di ponsel.
   - **Toggle seri:** Saat menonaktifkan seri dari legenda (`Overview.tsx:108`), jangan izinkan semua seri mati sekaligus (minimal 1 aktif), atau redupkan seri non-fokus ke `opacity: 0.22` saat hover legenda.
   - **Kejujuran sumbu:** Sumbu Y selalu mulai dari `0` (`Lie Factor = 1.0`). Jika suatu halaman memakai sumbu Y diperbesar, wajib tampilkan lencana `"Sumbu Y diperbesar dari X"`.
4. **Perbaikan `BarChart.tsx` (`StackedBars`):**
   - Pasang `ResizeObserver` (seperti `AreaChart.tsx:25-31`) agar ukuran huruf `11px` tetap konsisten di ponsel maupun desktop.
   - Tambahkan pola arsir diagonal `45deg` (`<pattern>`) di atas segmen `Kritis` sebagai redundansi non-warna, dan pasang `rx="2"` hanya di sudut atas segmen teratas.
   - Tambahkan scrubber hover/focus, `onSelectBar(index)` untuk menyaring tabel anomali berdasarkan hari, dan legenda inline bermotif+warna (hapus keterangan `"merah kritis, kuning peringatan"` di `Anomalies.tsx:32`).
5. **Perbaikan `Sparkline` (`src/formwork/ui.tsx:36-50`):** Terima `tone` dari pemanggil (`Overview.tsx:48-51` belum mengirim `tone`!), naikkan `strokeOpacity` ke `0.9`, dan hilangkan di layar ekstra-sempit hanya bila lebar `< 240px`.

---

## 6. Bahasa Visual Keparahan Alarm & Status (Anti-Color-Only)

Semua lencana dan baris status di `Alarms`, `Anomalies`, `Devices`, `Monitoring`, `DeviceDetail`, `Laporan`, `Kiosk`, dan `MapView` wajib memadukan **4 sinyal redundan** (Warna + Ikon/Bentuk + Teks Bahasa Indonesia + Struktur Baris):

| Tingkat | Pemakaian | Token Warna & Latar | Bentuk / Ikon Lucide | Perlakuan Baris & Peta |
| :--- | :--- | :--- | :--- | :--- |
| **Kritis / Down / Terbuka** | Perangkat down, alarm `open`, anomali skor `>= 0.90`, SLA drop parah | `--color-error` di atas `--color-surface-error` (badge eskalasi solid: `--color-error-fg` di atas `--color-error`) | Oktogon padat / `AlertOctagon` | Garis tepi kiri `3px --color-error`, nama `font-semibold`. Peta: cincin ganda merah crimson. |
| **Peringatan** | Degraded, anomali `0.80–0.89`, port `>= 85%`, SLA di bawah target | `--color-warning` di atas `--color-surface-warning` | Segitiga / `AlertTriangle` | Garis tepi kiri `2px --color-warning` bila aktif. Peta: segitiga/isian amber ochre. |
| **Ditangani (Ack)** | Alarm sudah di-ack operator, anomali status `ditangani` | `--color-accent` di atas `--color-surface-accent` | Orang/Cek / `UserCheck` | Membedakan alarm yang *belum disentuh* (merah/amber) dari yang *sudah ada penanggung jawab* (biru baja). |
| **Normal / Online / Selesai** | Perangkat UP, alarm `resolved`, status normal | `--color-success` di atas `--color-surface-success` | Lingkaran cek / `CheckCircle2` | Di tabel padat cukup titik/ikon kecil + teks tenang agar baris bermasalah lebih menonjol (rasio 60-30-10). |
| **Maintenance / Diredam** | Alarm dalam jendela maintenance (`suppressed`) | `--color-muted` di atas `--color-surface-2` + border putus-putus `1px` | Kunci pas / `Wrench` | **Dilarang memakai `opacity-70`** (`Alarms.tsx:47`) karena merusak kontras; pakai warna muted penuh. |
| **Tidak dipantau / Terdampak** | Status `unknown`, perangkat anak (`parent != null`) | `--color-subtle` di atas `--color-surface` | Lingkaran kosong / `MinusCircle` | Anak alarm memakai indentasi garis vertikal `border-l-2 border-(--color-border-strong) ml-3 pl-3`, bukan karakter `└`. |

- **Ikon Jenis Perangkat (`src/ui.ts:68`):** Ganti 4 titik warna acak (`DEV_DOT`: oranye, biru, hijau, ungu) yang bertabrakan secara visual dengan status alarm. Gunakan ikon bentuk Lucide berwarna netral `--color-muted`: `Router` (Router), `Network` (Switch), `Wifi` (Access point), `Server` (Server), sehingga warna hanya membawa makna status kesehatan & tautan peta.

---

## 7. Kepadatan Operator NOC & Mode Layar Dinding (`Kiosk.tsx`)

### 7.1 Standar Kepadatan Desktop NOC
- **Lebar Kanvas:** Perlebar wadah halaman data intensif (`Devices`, `Alarms`, `Monitoring`, `Laporan`, `Access`) dari `max-w-[1280px]` menjadi `max-w-[1440px]` (`100%` hingga `1600px` di monitor 2K NOC), sambil membatasi panjang paragraf/formulir maksimal `65ch`.
- **Tangga Permukaan (*Surface Ladder*):** Kurangi padding kotak luar dari `p-5` ke `p-4` (panel utama) dan `p-3` (panel triase padat). Gunakan latar `--color-surface` untuk sidebar & *well* statis, dan `--color-bg` dengan border rambut `1px` untuk kanvas data.
- **Tinggi Kontrol:** `h-8` (`32px`) tombol aksi tabel/toolbar padat, `h-9` (`36px`) input pencarian/filter utama, dan selalu meluas ke `min-h-11` (`44px`) di perangkat sentuh (`pointer-coarse`).
- **Kebersihan Live & Data Dummy:** Indikator kesegaran data global di `Shell` menampilkan `"Sinkron X dtk lalu"` dan berubah menjadi badge peringatan kontras tinggi jika data basi (`> 2x pollSec`) atau sumber `dummy` — **tetap terlihat di ponsel** (hapus `max-sm:hidden` di `Shell.tsx:168`).
- **Pintasan Keyboard Operator (P2):** `/` fokus ke pencarian halaman; `g r` Ringkasan, `g a` Alarm, `g p` Perangkat, `g m` Pemantauan, `g d` Digital Twin.

### 7.2 Redesign Layar Dinding NOC (`src/pages/Kiosk.tsx`, `/dinding`) — **[P0/P1]**
- **Arsitektur 2-Zona Persisten (Memperbaiki masalah 67% layar buta insiden):**
  1. **Header Status Kampus (`68px`):**
     - Kiri: Nama sistem + **Lencana Status Agregat Kampus** (`SEMUA NORMAL · 48/48` hijau-jade, atau `2 ALARM TERBUKA · 6 TERDAMPAK` merah crimson penuh).
     - Kanan: Jam `tabular-nums` besar (`clamp(2rem, 3vw, 3.25rem)`) + timestamp `"Sinkron HH:MM:SS (X dtk lalu)"` + pil **`DATA BASI`** dengan kontras `>= 6.40:1` (`bg-(--color-error) text-(--color-error-fg)`).
  2. **Kolom Kiri Persisten — Antrean Insiden (`34%` lebar, TIDAK PERNAH BERPUTAR KELUAR LAYAR):**
     - Mengambil data langsung dari `useAlarms()` (dikelompokkan akar masalah, menyaring alarm yang sedang masuk window maintenance) dengan fallback ke `useLiveDevices()`.
     - Menampilkan maksimal 6 insiden root-cause teratas dengan ukuran teks dinding `clamp(1.125rem, 1.3vw, 1.5rem)`, jumlah perangkat terdampak (`+4 terdampak`), status Ack/Belum, dan lama durasi.
     - Bagian kaki kolom kiri menampilkan catatan ringkas jika ada window maintenance aktif atau transisi status terbaru. Jika 0 alarm: tampilkan kartu tenang `"Semua perangkat terpantau online"` + log perubahan status terakhir.
  3. **Panggung Kanan Berotasi (`66%` lebar):**
     - Berputar hanya antara **2 tampilan visual**: `(1) Peta Digital Twin` (WebGL tetap terpasang agar tidak reload) dan `(2) Grid Kesehatan Gedung` (dibatasi agar pas tanpa scrollbar/clipping, dengan kartu ringkas `+N gedung normal` jika jumlah gedung banyak).
- **Kontrol & Kepatuhan Floor:**
  - Saat pointer bergerak (atau tombol ditekan), tampilkan dock melayang di kanan bawah berisi: **Jeda / Lanjut rotasi** (wajib Hallmark gate 18; otomatis terjeda saat `prefers-reduced-motion: reduce`), tombol pilih langsung `Peta` / `Gedung`, tombol `Layar penuh`, dan tautan `Keluar ke Ringkasan` (`/`).
  - Hapus semua kelas `rounded-2xl` (`Kiosk.tsx:55,144`) -> ganti `rounded-card` (`12px`).
  - Tambahkan tautan **`Layar dinding` (`/dinding`)** di bagian bawah navigasi `Shell.tsx` agar operator dapat membukanya tanpa mengetik URL manual.

---

## 8. Perilaku Ponsel & Tablet (`320px` – `1024px`)

Menyelaraskan breakpoint ke `40rem` (`640px`, `sm`), `48rem` (`768px`, `md`), dan `64rem` (`1024px`, `lg`):

1. **Navigasi `Shell.tsx`:**
   - **`>= 1024px (lg)`:** Sidebar penuh `224px` (`w-56`) bisa diciutkan ke `60px` (`w-15`).
   - **`768px – 1023px (md` Tablet/iPad):** Pertahankan **rail ikon `60px` tetap tampil** (`hidden md:flex lg:w-56`) alih-alih menyembunyikannya di balik tombol hamburger (`Shell.tsx:136`). Tablet langsung punya akses 1-ketuk ke semua rute sambil menyisakan lebar ~700–960px untuk konten.
   - **`< 768px` (Ponsel):** Drawer geser `<dialog>` + topbar ringkas `52px`: `[Menu] [Judul Halaman] ... [Live] [Dummy] [1 Aksi Utama] [Tema]`. Hapus duplikasi `"NetTwin Kampus"` di judul mobile (`Shell.tsx:151`) agar judul halaman lebih leluasa.
2. **Komponen Adaptif:**
   - `Segmented` (`ui.tsx:81`): Perbaiki tinggi terbalik (`sm: h-7`, `md: h-8`) + beri `overflow-x-auto max-w-full` bila ditaruh di baris sempit. Di `< 480px`, untuk filter `>= 4` opsi (seperti di `Devices.tsx:61-63`), izinkan beralih ke `<select>` native atau chip berbaris rapi agar tidak meluap horizontal.
   - `TelemetryRibbon` / `StatStrip`: Gunakan `grid-cols-2 gap-px bg-(--color-border)` di ponsel sehingga garis pemisah selalu konsisten untuk 3, 4, atau 5 item (item ganjil terakhir otomatis `col-span-2`).
   - **Semua Tabel:** Berubah menjadi daftar kartu triase di `< md` (`< 768px`), menjaga nama perangkat, badge status, nilai utama, dan tombol aksi (`min-h-11` / `44px`) tanpa scrollbar horizontal.
   - **Grafik:** Di `< 520px`, legenda berpindah ke atas grafik (`AreaChart` dan `StackedBars`) dan interaksi sentuh memakai pointer drag (`touch-action: pan-y`).
   - **Formulir (`MaintForm`, catatan alarm, kotak cari):** Tumpuk vertikal lebar penuh di `< sm`, `text-base` (`16px`) untuk mencegah iOS Safari *auto-zoom*, dan `env(safe-area-inset-*)` di header serta drawer.

---

## 9. Usulan Palet Alternatif: **"Batu & Selat"** (*Limestone Paper & Maritime Steel*)

### Rasional Estetika & Konsistensi Mode
Mengganti palet biru-indigo generik (`#4766ca` / `#3b82f6`) dan latar hitam pekat (`#090a0d`) dengan pasangan **Kertas Batu Kapur Hangat** (*warm limestone*, H ≈ 75–85°, chroma sangat rendah) di mode terang serta **Arang Mineral Hangat** di mode gelap (hue netral tetap identik di kedua mode, elevasi gelap naik `+3–4% L` per tingkat per Hallmark `dark-mode.md:13-21`). Aksen tunggal menggunakan **Biru Baja Maritim** (`#1A537D` / `#63B0E6`), dipadukan dengan warna status ramah buta warna (*Okabe-Ito-inspired*: Jade-Pinien untuk aman, Ochre/Emas untuk peringatan, Crimson/Koral untuk kritis).

### Tabel Nilai Hex Lengkap (Terang & Gelap)

| Token CSS | Mode Terang (`:root`) | Mode Gelap (`.dark`) | Peran |
| :--- | :--- | :--- | :--- |
| `--color-bg` | `#F6F5F0` | `#121311` | Kanvas utama halaman |
| `--color-surface` | `#ECEAE3` | `#1B1C19` | Sidebar, kartu info, header tabel lengket (di gelap lebih terang dari `bg`) |
| `--color-surface-2` | `#E1DFD6` | `#252622` | Latar hover baris, track `Segmented`, bar meter kosong |
| `--color-fg` | `#181917` | `#EFEFE9` | Teks utama, tombol CTA solid |
| `--color-muted` | `#53554F` | `#A6A8A0` | Label sekunder, header kolom tabel, subjudul |
| `--color-subtle` | `#5F615A` | `#8E9189` | Timestamp, tanda `-`, metadata minor |
| `--color-border` | `#D2CFC5` | `#32342E` | Garis rambut `1px` tabel dan sekat kartu |
| `--color-border-strong` | `#858278` | `#66695F` | Bingkai input aktif, garis crosshair scrubber, konektor pohon |
| `--color-accent` | `#1A537D` | `#63B0E6` | Fokus, item navigasi terpilih, tombol utama, Ack |
| `--color-accent-fg` | `#F6F5F0` | `#121311` | Teks di atas tombol/lencana `accent` solid |
| `--color-success` | `#0E6E5D` | `#3EC4A4` | Online / Normal / SLA terpenuhi (Pine-Jade) |
| `--color-warning` | `#8A5200` | `#E8B238` | Peringatan / Degraded / Mendekati kapasitas |
| `--color-error` | `#B3242E` | `#F26D74` | Kritis / Down / Alarm terbuka / Gagal |
| `--color-error-fg` | `#F6F5F0` | `#121311` | Teks di atas lencana `error` solid (badge alarm, `DATA BASI`) |
| `--color-surface-accent` | `#E0EBF2` | `#182936` | Latar chip `Ack` / peran Admin / fokus lembut |
| `--color-surface-success` | `#DDF0EC` | `#142B26` | Latar chip Normal / Selesai |
| `--color-surface-warning` | `#F4EBD5` | `#2F2612` | Latar chip Peringatan / baris SLA di bawah target |
| `--color-surface-error` | `#F6E0E2` | `#341B1D` | Latar chip Kritis / Terbuka / Error banner |
| `--color-chart-1` | `#1A537D` | `#63B0E6` | Seri 1 (Utuh) — Inbound / Availability / Nilai |
| `--color-chart-2` | `#9C4E0E` | `#E69952` | Seri 2 (`6 3`) — Outbound / Perbandingan |
| `--color-chart-3` | `#0E6E5D` | `#3EC4A4` | Seri 3 (`2 3`) — Seri pembanding ke-3 |
| `--color-chart-4` | `#85356B` | `#D685BA` | Seri 4 (`8 3 2 3`) — Seri pembanding ke-4 |
| `--color-chart-5` | `#5E5B54` | `#9D9A91` | Seri 5 (`3 3`) — Baseline / Referensi netral |

### Verifikasi Rasio Kontras WCAG 2.1 (Dihitung Eksak)

| Pasangan Token | Terang (di `bg` / `surface` / `surface-2`) | Gelap (di `bg` / `surface` / `surface-2`) | Standar |
| :--- | :--- | :--- | :--- |
| `fg` (Teks utama) | **16.16:1** / **14.66:1** / **13.21:1** | **16.14:1** / **14.83:1** / **13.19:1** | Lulus AAA (>= 7.0) |
| `muted` (Label/Header) | **6.92:1** / **6.27:1** / **5.66:1** | **7.75:1** / **7.12:1** / **6.33:1** | Lulus AA (>= 4.5) |
| `subtle` (Metadata) | **5.75:1** / **5.22:1** / **4.70:1** | **5.82:1** / **5.35:1** / **4.76:1** | Lulus AA (>= 4.5) |
| `accent` | **7.46:1** / **6.77:1** / **6.10:1** | **7.88:1** / **7.24:1** / **6.44:1** | Lulus AA/AAA |
| `success` | **5.65:1** / **5.12:1** / **4.62:1** | **8.55:1** / **7.86:1** / **6.99:1** | Lulus AA (>= 4.5) |
| `warning` | **5.85:1** / **5.31:1** / **4.78:1** | **9.63:1** / **8.85:1** / **7.87:1** | Lulus AA (>= 4.5) |
| `error` | **6.00:1** / **5.44:1** / **4.90:1** | **6.40:1** / **5.88:1** / **5.23:1** | Lulus AA (>= 4.5) |
| `chart-1..5` (min on `surface`) | `4.97:1` (`chart-2`) s.d. `6.77:1` | `6.09:1` (`chart-5`) s.d. `8.85:1` | Lulus Grafik & Teks AA |
| `border-strong` (UI non-teks) | **3.52:1** (`bg`) / **3.19:1** (`surface`) | **3.33:1** (`bg`) / **3.06:1** (`surface`) | Lulus WCAG 1.4.11 (>= 3.0) |
| Teks di atas warna solid | `accent-fg/accent`: **7.46:1** · `error-fg/error`: **6.00:1** | `accent-fg/accent`: **7.88:1** · `error-fg/error`: **6.40:1** | Lulus AA (perbaiki `2.65:1` lama!) |
| Teks di atas chip tinted | `accent` **6.73:1** · `success` **5.21:1** · `warning` **5.38:1** · `error` **5.20:1** | `accent` **6.30:1** · `success` **6.87:1** · `warning` **7.72:1** · `error` **5.46:1** | Lulus AA semua pasangan |

### Ketahanan Buta Warna (CVD) & Warna Peta (`MapView.tsx:126-127`)
- Menggeser hijau dari hijau murni (`#00863f`) ke **Pine-Jade kebiruan** (`#0E6E5D` terang / `#3EC4A4` gelap) menghasilkan pemisahan jarak warna RGB yang tegas terhadap Crimson (`#B3242E` / `#F26D74`) dan Ochre/Emas (`#8A5200` / `#E8B238`) dalam simulasi Deuteranopia dan Protanopia (jarak antar status `54–129` di gelap dan `39–94` di terang), selalu diperkuat dengan **ikon bentuk wajib**.
- **Turunan Warna Gedung Peta (`MapView.tsx:126-127`):**
  - *Terang:* Up fill `#CDEAE2` / stroke `#0E6E5D` · Warn fill `#F7DFAC` / stroke `#B56E00` · Down fill `#F4C8CC` / stroke `#B3242E` · Unknown fill `#D7E4EE` / stroke `#1A537D`.
  - *Gelap:* Up fill `#163B33` / stroke `#3EC4A4` · Warn fill `#473612` / stroke `#E8B238` · Down fill `#4A1D21` / stroke `#F26D74` · Unknown fill `#1B3142` / stroke `#63B0E6`.

---

## 10. Top 10 Aksi Berurutan (P0 -> P2)

1. **[P0] Satukan Token & Perbaiki Kontras WCAG** (`src/formwork/tokens.css`, `src/index.css`, `src/components/MapView.tsx`, `src/ui.ts`): pasang palet "Batu & Selat" + `--color-accent-fg`, `--color-error-fg`, `--color-chart-1..5`, hapus `--color-dash-*`, perbaiki kontras `2.65:1` badge gelap (`Shell.tsx:52`, `Kiosk.tsx:27`) & warning terang, pasang `overflow-x: clip`, ubah bobot body ke `400`.
2. **[P0] Tingkatkan Komponen Formwork Inti** (`src/formwork/ui.tsx`, `styles.ts`): buat `StatusBadge` (warna+bentuk), `TelemetryRibbon` (`gap-px` adaptif berapapun jumlah item), `DataTable` terpadu (sort, kepadatan, kartu `< md`), perbaiki tinggi `Segmented` terbalik (`ui.tsx:99`), tambah varian `Card` padat.
3. **[P0] Upgrade `AreaChart` & `BarChart`, Hapus `HourChart`** (`src/formwork/AreaChart.tsx`, `BarChart.tsx`): dukung 5 seri + pola dash/arsir, segmen `null`, `ResizeObserver` di `StackedBars`, `padL` dinamis, legenda atas `< 520px`, cincin fokus `:focus-visible`, *touch scrub*, opasitas gelap setengahnya.
4. **[P0] Rombak `Overview.tsx` (`/`)** — ganti `StatStrip` + kartu `Capacity` yatim + mini-tabel perangkat dengan Telemetry Ribbon, ribbon alarm/maintenance live, stage `8/4` Digital Twin + Panel Triase, `7/5` Throughput + Panel Tekanan (`Link | Port | SPOF`), strip Bermasalah, serta `mobileActions` Ekspor PDF.
5. **[P0] Migrasi & Rapikan `Monitoring.tsx` (`/pemantauan`)** — hapus 430 baris gaya & komponen `dash-*` lokal, pakai Formwork terpadu + `AreaChart`, perbaiki sel yatim 5-KPI di ponsel & ruang kosong 50% saat `!L`, tambah kartu tabel ponsel & target sentuh `44px`.
6. **[P0] Rombak `Alarms.tsx` (`/alarm`)** — pisahkan `Aktif | Riwayat | Maintenance` ke tab URL, banner maintenance persisten, prioritas akar masalah + garis keparahan `3px`, editor catatan disclosure penuh, konfirmasi hapus inline (tanpa `confirm()`), kartu aksi ponsel `44px`.
7. **[P0] Rombak `Kiosk.tsx` (`/dinding`)** — terapkan split persisten kiri Kolom Insiden (`/api/alarms`) + kanan Panggung Peta/Gedung berotasi, perbaiki kontras `DATA BASI`, tambah dock Jeda/Pilih/Full/Keluar + jeda otomatis `reduced-motion`, buang `rounded-2xl`, tambah link di `Shell.tsx`.
8. **[P1] Ubah `Devices.tsx` (`/perangkat`) menjadi Workbench 12-Kolom** — lebur 3 baris `Segmented` + kartu samping pasif menjadi bilah faset interaktif + `DataTable` penuh yang bisa diurutkan, simpan filter ke URL, ganti emoji `' ⚠'` (`:24`), perbaiki metrik `Down` (`:55`), tambah skeleton/error state.
9. **[P1] Perbaiki `Anomalies.tsx` (`/anomali`) & `DeviceDetail.tsx` (`/perangkat/:id`)** — hapus `delta: '-8 mnt'` palsu (`Anomalies.tsx:28`), jadikan grafik 7 hari filter interaktif; buat tata letak `DeviceDetail` adaptif saat `d.anomaly === null`, tambah banner alarm aktif, salin IP, dan kartu `Ports` di ponsel.
10. **[P1/P2] Sempurnakan `Laporan.tsx`, `Access.tsx`, & Tablet `Shell.tsx`** — tambah strip SLA kampus, bilah target pada tabel, kop cetak, dan skeleton/Retry di `Laporan`; bereskan blank screen loading, tautan `/admin`, dan tabel Log Audit 12-kolom berfilter di `Access`; pertahankan rail `60px` di tablet `md` dan tampilkan badge `Dummy` di ponsel pada `Shell`.

---

## 11. Pertanyaan Terbuka untuk Pemilik Proyek

1. **Pemisahan Peran `/` vs `/pemantauan`:** Apakah `/` tetap menjadi ringkasan eksekutif/digital-twin kampus sementara `/pemantauan` fokus pada ping real-time & LibreNMS, atau keduanya perlu digabung lebih jauh setelah integrasi SNMP (`server/metrics/snmp.ts`) menggantikan data dummy?
2. **Persetujuan Palet "Batu & Selat":** Apakah palet hangat limestone + biru baja (`#1A537D` / `#63B0E6`) disetujui menggantikan biru-indigo bawaan (`#4766ca`), termasuk penyesuaian warna gedung di `MapView.tsx` pada tahap pertama?
3. **Pembedaan Warna `Ditangani (Ack)` vs `Peringatan`:** Apakah disetujui memindahkan status alarm `Ditangani` (`ack`) ke biru aksen (`--color-accent` + ikon `UserCheck`) agar operator langsung bisa membedakan alarm yang sudah diambil rekan dari peringatan baru berwarna kuning/amber?
4. **Batas Lebar Layar Desktop NOC (`1440px` vs `1280px`):** Apakah kontainer tabel data penuh (`Devices`, `Alarms`, `Monitoring`, `Laporan`) disetujui diperlebar hingga `1440px` (atau `1600px`) pada monitor besar NOC?
5. **Akses & Sumber Data `/dinding` (Kiosk):** Apakah tautan `"Layar dinding"` di sidebar `Shell` dibuka untuk semua peran (termasuk `viewer`), dan apakah panel kiri `/dinding` boleh langsung memprioritaskan `/api/alarms` dibanding `/api/status` mentah?
6. **Alur Positif Palsu & MTTR di `Anomalies.tsx`:** `Anomalies.tsx:28` saat ini mencantumkan `delta: '-8 mnt'` secara hardcoded dan menyebut penandaan positif palsu tanpa tombol aksi. Setelah angka statis tersebut dihapus, apakah ada rencana endpoint backend untuk menandai positif palsu langsung dari UI?
