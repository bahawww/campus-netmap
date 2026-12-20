# Token Tailwind

Berkas `app/globals.css` (diimpor oleh `app/globals.ts`) memuat tema Tailwind v4 untuk Campus NetMap dan satu-satunya tempat token app. Skala bawaan Tailwind (warna, ukuran teks, radius, bayangan, ketebalan, titik putus, animasi) dibuang dengan `--*-*: initial`, sehingga hanya token app yang punya kelas. Semua token dinamai berdasarkan fungsinya.

## Varian

| Varian | Arti |
|---|---|
| `dark:` | di bawah `.dark` |
| `coarse:` | `@media (pointer: coarse)` |
| `short:` | `@media (max-height: 500px)` |
| `phone:` / `wide:` | lebar < 700 px / >= 700 px (sama dengan `usePhone()`) |
| `sm:` `md:` `lg:` `xl:` | lebar >= 40 / 48 / 64 / 80 rem |
| `max-sm:` `max-md:` `max-lg:` | lebar < 40 / 48 / 64 rem |
| `motion-reduce:` | `prefers-reduced-motion: reduce` |
| `print:` | cetak |
| `hover:` | sudah dibungkus `@media (hover: hover)` oleh Tailwind v4 |

## Tipe (1 typeface, 3 ukuran, tanpa bold)

| Peran | Kelas | Nilai |
|---|---|---|
| Label, metadata, badge, kepala tabel | `text-caption` | 12/16 px |
| Isi, kontrol, navigasi, judul kartu | `text-body` | 14/20 px |
| Judul halaman, detail, angka KPI utama | `text-heading` | 24/32 px, tracking -0.02em |
| Bobot isi | `font-body` | 400 |
| Bobot penekanan (tanpa bold) | `font-emphasis` | 500 |
| Typeface tunggal | `font-sans` | Inter Variable |

## Warna (netral lebih dulu, tanpa ungu)

| Peran | Kelas (akhiran) |
|---|---|
| Permukaan | `canvas`, `surface`, `surface-subtle`, `surface-hover`, `surface-active`, `surface-split`, `surface-elevated`, `surface-selected`, `scrim` |
| Konten & teks | `fg`, `fg-muted`, `fg-subtle`, `fg-disabled` |
| Garis | `line`, `line-strong`, `line-input`, `line-warning` |
| Aksi & fokus | `action`, `action-hover`, `on-action`, `interactive`, `brand`, `focus-ring` |
| Status | `status-ok`, `status-ok-surface`, `status-ok-dot`, `status-warn`, `status-warn-surface`, `status-warn-dot`, `status-danger`, `status-danger-surface`, `status-danger-dot`, `status-danger-text`, `on-danger`, `status-unknown` |
| Kontrol & meter | `control-track`, `control-thumb`, `control-knob`, `skeleton`, `meter-track`, `meter-fill`, `meter-danger`, `hover-overlay`, `press-overlay` |
| Seri grafik | `series-primary`, `series-secondary`, `series-tertiary`, `series-ok`, `series-warn`, `series-danger`, `series-muted` |
| Peta & keparahan | `map-ground`, `sig-normal`, `sig-unknown`, `sig-maint`, `sig-warn`, `sig-down`, `sig-select`, `sev-critical`, `sev-high`, `sev-medium`, `sev-low`, `sev-info` |

## Radius, elevasi, jarak, lapisan, gerak

| Peran | Kelas |
|---|---|
| Radius | `rounded-badge` (4), `rounded-inset` (8), `rounded-control` (12), `rounded-panel` (12), `rounded-card` (16), `rounded-pill` (980), `rounded-full`, `rounded-none` |
| Elevasi | `shadow-none`, `shadow-popover`, `shadow-modal`, `shadow-focus` |
| Jarak (kelipatan 4 px) | `p-1` = 4, `p-2` = 8, `p-3` = 12, `p-4` = 16, `p-6` = 24, `p-8` = 32, `px-split`, `gap-section`, `gap-card`, `p-pad` |
| Tinggi kontrol | `h-ctl` / `h-ctl-sm`, `min-h-ctl`, `min-h-ctl-sm`, `h-8 coarse:h-11` |
| Lapisan z | `z-map-overlay`, `z-dock`, `z-panel`, `z-popover`, `z-modal`, `z-toast` |
| Gerak | `duration-fast`, `duration-pop`, `duration-swap`, `duration-glide`, `duration-base`, `duration-standard`, `ease-out`, `ease-standard` |
| Stabilitas gulir | `scroll-stable` (`scrollbar-gutter: stable`) |
