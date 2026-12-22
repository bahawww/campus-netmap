# Aturan desain Campus NetMap

Satu halaman aturan untuk tiap kontrol, menu, dan tampilan. Token (warna, radius, tipe, elevasi, jarak) hanya ada di `@theme static` `app/globals.css` ([design-tokens.md](design-tokens.md)). Gaya ditulis dengan kelas Tailwind v4; kontrol memakai primitif `src/ui/`.
Aturan yang bisa dicek mesin dijaga oleh `tests/tailwind/rules.ts` (`tests/tailwind/designSystem.test.ts` dan `tests/tailwind/meta.test.ts`).

## 1. Ukuran kontrol: tiga tingkat, ditentukan oleh tempatnya

| Tingkat | `size` | Tinggi | Padding sisi (sisi ikon) | Teks | Dipakai di |
|---|---|---|---|---|---|
| Panel | `sm` | 32 px (44 px di layar sentuh) | 12 (8) | `text-caption` (12/16) | Di dalam kartu, panel samping, kepala daftar, baris daftar/tabel, properti editor, popover, menu |
| Halaman | `md` | 40 px (44 px di layar sentuh) | 16 (12) | `text-body` (14/20) | Topbar, aksi kepala halaman, bilah alat, isian formulir halaman dan dialog, kaki dialog, keadaan kosong/galat |
| Utama | `lg` | 48 px (juga di layar sentuh) | 20 (16) | `text-body` (14/20) | Form login, satu aksi utama penuh lebar di ponsel, aksi utama kartu detail |

- `size` selalu ditulis eksplisit pada `Button`, `IconButton`, `ToggleButton`, `SegmentedControl`, `Selector`, `TextInput` (aturan 6).
- Layar sentuh (`pointer: coarse`): kontrol `sm` dan `md`, tab, dan segmen 44 px, `lg` 48 px (aturan 10).

## 2. Varian tombol dan keadaan interaksi

| Varian | Arti | Bentuk | Batas |
|---|---|---|---|
| `primary` | Aksi utama tampilan | `bg-action text-on-action`, hover `bg-action-hover`, tekan `bg-action/75` | Paling banyak satu per tampilan atau dialog |
| `secondary` | Semua aksi lain yang berteks | `border-line-strong bg-surface text-fg`, hover `bg-surface-subtle`, tekan `bg-surface-active` | Bawaan untuk tombol berteks |
| `ghost` | Tombol ikon di bilah alat, aksi teks tersier | Transparan, hover `bg-surface-subtle`, tekan `bg-surface-active` | Jangan untuk aksi penting |
| `destructive` | Konfirmasi akhir yang menghapus atau mencabut | `bg-status-danger text-on-danger`, fokus merah | Hanya di langkah konfirmasi |

- Setiap kontrol interaktif wajib merancang seluruh keadaannya: default, hover, active/tekan, focus-visible, selected/checked, disabled, loading, empty, dan error.

## 3. Warna: netral lebih dulu, tanpa ungu, dinamai sesuai fungsi

- Semua token dinamai menurut perannya (`canvas`, `surface`, `surface-subtle`, `surface-hover`, `surface-active`, `fg`, `fg-muted`, `fg-subtle`, `line`, `line-strong`, `action`, `interactive`, `focus-ring`, `status-ok/warn/danger`, `series-primary/secondary/...`).
- Palet UI netral murni (tanpa ungu/indigo/periwinkle, dijaga aturan 19). Warna status (hijau/kuning/merah) hanya untuk titik status, ikon status, angka hitungan, dan garis data.
- Tanpa skala warna bawaan Tailwind dan tanpa literal hex/rgb/hsl/oklch di komponen (aturan 2 & 3).

## 4. Tipografi: satu typeface, tiga ukuran, tanpa serif, tanpa bold

- Satu typeface di seluruh produk: **Inter Variable** (`--font-sans`). Tanpa monospace sekunder dan tanpa font serif (aturan 4 & 18). Angka sejajar memakai `tabular-nums slashed-zero`.
- Tepat tiga ukuran teks: `text-caption` (12/16), `text-body` (14/20), `text-heading` (24/32) (aturan 4 & 14).
- Tanpa bobot bold (`>= 600`): hanya `font-body` (400) dan `font-emphasis` (500) (aturan 4, 14 & 18).
- Tanpa teks eyebrow di atas judul dan tanpa label seksi dekoratif di sidebar atau panel.
- Titik tengah (`·`, `•`, `meta-sep`) dan simbol panah teks (`→`, `←`, `↑`, `↓`, `↔`, `▶`, `summary-arrow`) dilarang (aturan 16 & 17). Gunakan koma/jarak untuk pemisah dan ikon dari `src/icons.ts` untuk penunjuk arah.

## 5. Ikon: satu set tunggal

- Seluruh ikon UI berasal dari satu set tunggal (**Tabler Icons**, `@tabler/icons-react`) lewat `src/icons.ts`. `lucide-react` dilarang (aturan 18).

## 6. Jarak, kesejajaran, dan tanpa pergeseran tata letak (CLS)

- Kelipatan 4 px (`--spacing: 4px`, aturan 5). Nilai arbitrer dilarang (aturan 1).
- Tanpa pergeseran tata letak: `scrollbar-gutter: stable` (`scroll-stable`), tinggi skeleton menyamai konten final, lebar tab/tombol dinamis ditahan dengan lapisan kembar tak terlihat, dan ikon urut tabel tetap mempertahankan slotnya.

## 7. Bentuk dan mode gelap

- Radius semantik: `rounded-badge` (4), `rounded-inset` (8), `rounded-control` (12), `rounded-panel` (12), `rounded-card` (16), `rounded-pill` (980) (aturan 8).
- Elevasi semantik: `shadow-none`, `shadow-popover`, `shadow-modal`, `shadow-focus`.
- Tanpa kelas slop (`backdrop-*`, `blur`, `transition-all`, gradien, bayangan bernomor/bawaan; aturan 12). Mode gelap hanya lewat `light-dark()` dan varian `dark:` dari `app/globals.css` (aturan 11).

## 8. Gerak: satu sistem, tanpa kedip

- Pindah layar memakai View Transitions lewat `navigate()` (`src/router.ts`, jenis gerak di `MotionType`) dan `<ViewTransition>` React; durasi dan kurva hanya dari token `--motion-*` dan `--ease-*` di `app/globals.css`.

| Gerak | Kapan | Bentuk |
|---|---|---|
| `page` | Antar menu | Isi baru memudar masuk di atas isi lama yang tetap pekat. Sidebar dan topbar diam |
| `morph` | Ke/dari Digital twin | `page` + peta membesar atau mengecil di tempatnya |
| `detail-open` / `detail-close` | Buka/tutup detail | Desktop: panel meluncur dari kanan, tabel menyesuaikan lebar. Ponsel: layar didorong dari kanan, kembali = kebalikannya |
| `view` | Ganti tampilan di jalur yang sama | Bersilang-pudar |

- Navbar bawah ponsel: isi berganti seketika tanpa View Transition, seperti tab aplikasi. Kapsul penanda tumbuh di tempatnya, tidak meluncur antar tab.
- Klik menu memulihkan tampilan terakhir halaman itu: periode, filter, urutan, gulir, dan sudut peta (`src/menuMemory.ts`). Param baru yang merupakan pilihan tampilan didaftarkan di `KEEP`. Mengetuk menu yang sedang aktif menggulir ke atas.
- Ponsel: Laporan, Alarm, dan Akses dibuka dari lembar avatar, bukan dari halaman lain. Kredit peta ada di popover Lapisan, bukan tombol di atas peta.
- Ponsel: tidak ada strip menetap di antara peta dan navbar bawah. Lembar panel tertutup penuh sampai dibuka.
- Hanya `opacity`, `transform`, dan `clip-path` yang dianimasikan. Lebar, tinggi, dan posisi tata letak tidak di-tween.
- Opacity halaman tidak pernah turun lalu naik: yang lama tetap pekat sampai yang baru menutupinya.
- Data yang pernah dimuat tampil lagi seketika saat halaman dibuka ulang; skeleton hanya untuk pemuatan pertama. Pindah antar item (J/K) menahan detail lama sampai detail baru siap.
- Pekerjaan berat (peta WebGL, grafik) dipasang setelah gerak selesai.
- `prefers-reduced-motion: reduce`: semua perpindahan seketika. Back/Forward browser tidak dianimasikan.
