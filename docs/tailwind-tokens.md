# Token Tailwind

Berkas `app/globals.css` (diimpor terakhir oleh `app/globals.ts`) memuat tema Tailwind v4 untuk Campus NetMap. Skala bawaan Tailwind (warna, ukuran teks, radius, bayangan, ketebalan, titik putus, animasi) dibuang dengan `--*-*: initial`, sehingga hanya token app yang punya kelas. Kelas seperti `bg-red-500`, `text-sm`, `rounded-lg`, dan `shadow-md` tidak menghasilkan CSS apa pun. Nilai lepas lewat tanda kurung siku (`p-[13px]`) tetap bisa ditulis oleh Tailwind, jadi tes penjaga di Fase 2 langkah 4 yang menolaknya.

Mode gelap memakai kelas `.dark` di `<html>` (`src/theme.ts`). Kelas itu hanya mengubah `color-scheme`; nilai warna ditulis dengan `light-dark()`, jadi satu variabel berlaku untuk kedua mode. Varian `dark:` tetap tersedia untuk kasus yang memang berbeda struktur.

Semua variabel tema memakai `@theme static`: variabel dikeluarkan walaupun belum dipakai kelas, karena CSS biasa (`nm-*`, MapLibre) dan gaya inline membacanya lewat `var(--color-muted)`.

## Varian

| Varian | Arti | Pengganti StyleX |
|---|---|---|
| `dark:` | di bawah `.dark` | `light-dark()` di token |
| `coarse:` | `@media (pointer: coarse)` | `bp.coarse` |
| `short:` | `@media (max-height: 500px)` | `bp.short` |
| `phone:` / `wide:` | lebar < 700 px / >= 700 px (sama dengan `usePhone()`) | `mq.phone` / `mq.wide` |
| `sm:` `md:` `lg:` `xl:` | lebar >= 40 / 48 / 64 / 80 rem | `bp.sm` `bp.md` `bp.lg` `bp.xl` |
| `max-sm:` `max-md:` `max-lg:` | lebar < 40 / 48 / 64 rem | `bp.maxSm` `bp.maxMd` `bp.maxLg` |
| `motion-reduce:` | `prefers-reduced-motion: reduce` | `bp.reduce` |
| `print:` | cetak | `bp.print` |
| `hover:` | sudah dibungkus `@media (hover: hover)` oleh Tailwind v4 | `bp.hover` |

## Tipe

| Token lama | Kelas |
|---|---|
| `t.micro` (11/14) | `text-micro` |
| `t.caption` (13/18) | `text-caption` |
| `t.body` (14/20, 15/22 di bawah lg) | `text-body` |
| `t.secondary` (14/20 tetap) | `text-secondary` |
| `t.bodyLg` (15/22) | `text-body-lg` |
| `t.title` (17/22, tracking -0.015em) | `text-title` |
| `t.detail` (20/25) | `text-detail` |
| `t.page` (28/34, 24/32 di bawah lg) | `text-page` |
| `t.value` (28/32) | `text-value` |
| `t.wall` (40/44) | `text-wall` |
| `fw.body` / `fw.title` / `fw.figure` | `font-body` / `font-title` / `font-figure` |
| `--font-sans` / `--font-mono` | `font-sans` / `font-mono` |

Tinggi baris dan tracking ikut di dalam kelas `text-*`; jangan menambah `leading-*` atau `tracking-*` (skalanya dibuang).

## Warna

Nama kelas = nama variabel tanpa `--color-`, dipakai dengan awalan `bg-`, `text-`, `border-`, `ring-`, dan seterusnya. Kolom kiri adalah konstanta `c.*` di `src/styles/app.stylex.ts` atau variabel lama.

| Token lama | Kelas (akhiran) |
|---|---|
| `c.bg`, `c.surface`, `c.surface2` | `bg`, `surface`, `surface-2` |
| `c.fg`, `c.muted`, `c.subtle` | `fg`, `muted`, `subtle` |
| `c.border`, `c.borderStrong`, `c.hairline` | `border`, `border-strong`, `hairline` |
| `c.accent`, `c.onAccent` | `accent`, `on-accent` |
| `c.success`, `c.warning`, `c.error`, `c.neutral` | `success`, `warning`, `error`, `neutral` |
| `c.surfaceAccent` / `Success` / `Warning` / `Error` | `surface-accent`, `surface-success`, `surface-warning`, `surface-error` |
| `c.accentFill`, `errorFill`, `successFill`, `warningFill`, `onFill` | `accent-fill`, `error-fill`, `success-fill`, `warning-fill`, `on-fill` |
| `c.cta`, `c.ctaHover`, `c.onCta` | `cta`, `cta-hover`, `on-cta` |
| `c.ink`, `c.onInk` | `ink`, `on-ink` |
| `c.sigSelect`, `--sig-*` | `sig-select`, `sig-normal`, `sig-unknown`, `sig-maint`, `sig-warn`, `sig-down` |
| `net.up/warn/down/none`, status titik | `status-normal`, `status-warning`, `status-down`, `status-unknown`; `net.none` = `disabled` |
| `--sev-*` | `sev-critical`, `sev-high`, `sev-medium`, `sev-low`, `sev-info` |
| `--color-chart-*` | `chart-1` sampai `chart-5`, `chart-neutral`, `chart-critical`, `chart-warning` |
| `--color-badge-neutral-*` | `badge-neutral-bg`, `badge-neutral-fg` |
| `--map-ground` | `map-ground` |
| `--bar-bg`, `--split-bg` | `bar`, `split` |
| `--fill-tertiary`, `--fill-secondary-btn` | `fill-tertiary`, `fill-secondary-btn` |
| `--seg-thumb`, `--nav-ind` | `seg-thumb`, `nav-ind` |

Contoh: `bg-surface text-muted border-hairline`, `bg-cta hover:bg-cta-hover text-on-cta`.

## Bentuk, bayangan, jarak, tinggi, lapisan, gerak

| Token lama | Kelas |
|---|---|
| `r.chip` (4) | `rounded-chip` |
| `r.inset` (ctl - 2) | `rounded-inset` |
| `r.ctl` (10) | `rounded-ctl` |
| `r.tile` (12) | `rounded-tile` |
| `r.card` (18) | `rounded-card` |
| `r.frame` (= card) | `rounded-frame` |
| `r.pill` (980) | `rounded-pill` |
| `rounded-full`, `rounded-none` | tetap ada (bukan skala tema); pakai sesuai [ui-radius.md](ui-radius.md) |
| `--shadow-1`, `-2`, `-3` | `shadow-1`, `shadow-2`, `shadow-3` |
| `r.float` (`--elev-float`), `r.modal` (`--elev-modal`) | `shadow-float`, `shadow-modal` |
| kelipatan 4 px | `p-1` = 4, `p-2` = 8, `p-3` = 12, `p-4` = 16, `p-6` = 24, `p-8` = 32 |
| `--split-x` (talang halaman) | `px-split`, `pl-split`, `w-split` |
| `--nm-gap-section`, `--nm-gap-card`, `--nm-pad-card` | `gap-section`, `gap-card`, `p-pad` |
| `r.ctlH` / `r.ctlSmH` (`--size-element-md` / `-sm`) | `h-ctl` / `h-ctl-sm` (32/28 px, 44 px di layar sentuh), `min-h-ctl`, `min-h-ctl-sm` |
| tinggi tetap + sentuh | `h-8 coarse:h-11` |
| `--z-map-overlay`, `-dock`, `-panel`, `-popover`, `-modal`, `-toast` | `z-map-overlay`, `z-dock`, `z-panel`, `z-popover`, `z-modal`, `z-toast` |
| `motion.fast/pop/swap/glide/base` | `duration-fast`, `duration-pop`, `duration-swap`, `duration-glide`, `duration-base` |
| `motion.ease`, `--ease-standard` | `ease-out`, `ease-standard` |

## Utilitas dari `u.*` dan kelas `nm-*`

| Token lama | Kelas |
|---|---|
| `u.enter`, `u.pop`, `u.fadeIn`, `u.tick` | `enter`, `pop`, `fade-in`, `tick` (mati di reduced-motion) |
| `u.ruleT/B/L/R` | `rule-t`, `rule-b`, `rule-l`, `rule-r` |
| `u.treeMid`, `u.treeLast` | `tree-mid`, `tree-last` |
| `u.metaSep` | `meta-sep` |
| `u.srOnly`, `u.truncate` | `sr-only`, `truncate` (bawaan Tailwind) |
| `nm-material`, `nm-map-float`, `nm-float-hover` | `nm-material`, `nm-map-float`, `nm-float-hover` |
| `nm-divide-rule`, `nm-scroll-fade-x`, `nm-scroll-fade-y` | sama |
| `nm-tool-options`, `nm-tool-options-m`, `nm-fill-kids`, `nm-hit`, `nm-popup` | sama |

Kelas `nm-*` ditulis dengan `@utility`, jadi bisa dipasangi varian (`lg:nm-hit`).

## Token yang tidak dipindahkan

Skrip pembanding membaca setiap deklarasi custom property di `src/formwork/tokens.css` (174 deklarasi) dan mencocokkan nama, konteks (`:root`, `@media`, `@keyframes`), dan nilainya dengan `app/globals.css`. Hasilnya 143 identik, 0 berbeda nilai, 31 tidak dipindahkan. Semua 31 itu menyetel variabel Astryx atau kelas internal Astryx. Astryx dibuang di migrasi ini, jadi pengaturnya ikut hilang.

| Token yang dibuang | Alasan |
|---|---|
| `--radius-container`, `--radius-element`, `--radius-inner` pada `[data-astryx-theme]` | Hanya menyambungkan radius Astryx ke token app. Primitif baru memakai `rounded-card`, `rounded-ctl`, `rounded-inset` langsung. |
| `--spacing-0-5` sampai `--spacing-12` pada `[data-astryx-theme]` | Memetakan ulang langkah spasi Astryx (3,5 px) ke kelipatan 4 px. Tailwind memakai `--spacing: 4px`, jadi pemetaan itu tidak diperlukan. |
| `--size-element-sm/md/lg` pada `[data-astryx-theme]` di `pointer: coarse` | Dipindah ke `:root` dengan nilai sama (44/44/48 px), bukan dibuang. Skrip menandainya karena konteks selektornya berbeda. |
| `--size-element-md` pada `.nm-seg36` (`pointer: fine`) | Kelas `.nm-seg36` mengubah ukuran segmen Astryx menjadi 36 px. Segmen buatan sendiri memakai `h-9` langsung. |
| `--size-element-*` pada `.nm-phone-ctl` | Kelas pembantu panel ponsel untuk kontrol Astryx. Primitif baru memakai `h-ctl` dan varian `coarse:` / `phone:`. |
| `--_segmented-control-padding`, `--_segmented-control-radius` | Variabel privat komponen `SegmentedControl` Astryx. |
| `--focus-outline-offset` pada `.astryx-side-nav-item` | Mengatur cincin fokus item sidebar Astryx. |
| `--font-size-xs`, `-2xs`, `-3xs`, `-4xs` pada `[data-astryx-theme]` | Menaikkan teks terkecil Astryx ke 11 px di ponsel. Skala baru tidak punya ukuran di bawah `text-micro` (11 px). |

Aturan CSS yang menargetkan kelas Astryx (`.astryx-*`, `.nm-pill`, `.nm-map-tools`, `.nm-toggle-pill`, `.nm-panel-foot`, `.nm-band-tabs`, `.nm-seg36`, `.nm-phone-ctl`) juga tidak disalin. Primitif di `src/ui/` menggantikannya. Aturan yang berlaku umum tetap ada: transisi tampilan (View Transitions), pudar tepi gulir, popup MapLibre, dan penanda `[data-glide-ready]`.

## Nilai yang dipindahkan dari Astryx

Variabel berikut tidak ada di `tokens.css` karena berasal dari tema Astryx (`themes/netmap/netmap.css`, blok akar). Nilainya disalin apa adanya ke `app/globals.css` supaya `tokens.css` tetap bisa dibaca tanpa Astryx: `--color-background-surface`, `--color-background-body`, `--color-text-primary`, `--color-text-secondary`, `--color-text-disabled`, `--color-icon-secondary`, `--color-accent`, `--color-on-accent`, `--color-success`, `--color-warning`, `--color-error`, `--color-neutral`, `--color-border`. Enam warna data kategori (`--color-data-categorical-blue/orange/purple/green/teal/red`) diambil dari hasil build Astryx core 0.7.17; nilainya sama di kedua mode. Variabel `--map-ground`, `--sig-*`, dan `--sev-*` tetap dipasang oleh `src/theme.ts` dari `src/mapPalette.ts` (satu-satunya sumber hex peta); `globals.css` hanya membacanya.

## Pemasangan, urutan layer, dan tabrakan nama (Fase 2)

Tailwind dipasang tanpa preflight (preflight milik sendiri, `src/styles/preflight.css`, tetap sampai Fase 4): `app/globals.css` mengimpor `tailwindcss/theme.css` ke layer `theme` dan `tailwindcss/utilities.css` ke layer `utilities` dengan `source(none)`, lalu `@source` hanya `src/` dan `app/`. Urutan layer satu-satunya, di `src/layers.css`:

`reset, theme, base, astryx-base, astryx-theme, components, stylex, utilities`

Utilitas Tailwind ada di layer paling akhir, jadi pada elemen yang masih campuran selama Fase 3 kelas Tailwind menang atas `astryx-*`, `components`, dan `stylex`. Kelas `nm-*` lama di `tokens.css` juga ada di layer `utilities`; `globals.css` diimpor paling akhir supaya utilitas Tailwind menang seri (spesifisitas sama).

Tabrakan nama yang diperiksa (setiap `--color-*`, `--spacing*`, `--radius*`, `--font*`, `--text*`, `--shadow*`, `--ease*` dari `@theme` terhadap `tokens.css`, `netmap.css`, `index.css`): semuanya bernilai sama dengan definisi lama (diperiksa otomatis oleh `tests/tailwind/globalsCss.test.ts`), jadi tidak ada piksel yang berubah. Karena `@theme` ada di layer `theme` (paling bawah), definisi lama (tak-berlayer atau `astryx-theme`) menang; nilai Tailwind baru dipakai setelah Fase 4 menghapusnya.

Mode gelap: kelas `.dark` di `<html>` bekerja seperti sebelumnya. Skop `.dark` yang bersarang (mis. `<div class="dark">` di halaman terang) dulu tidak membalik warna: lightningcss menulis `light-dark()` sebagai `var(--lightningcss-light/-dark)` yang diselesaikan di elemen tempat variabel dideklarasikan (`:root`), jadi `bg-surface` membeku terang. Perbaikan: semua variabel warna dan bayangan (primitif + isi `@theme`) dideklarasikan ulang di `@layer base { :root, .dark { ... } }`. Tes penjaga membandingkan blok itu dengan `@theme`.

Tambahan untuk primitif baru (nilai sama dengan tema Astryx, tidak mengubah tampilan sampai dipakai): `bg-background-muted` / `border-border-emphasized`, `animate-spin`, `animate-pulse` (+ `@keyframes spin`, `pulse`), `duration-standard` (220 ms), `leading-relaxed` (1.625). Kueri kontainer (`@container`, `@md:`) sudah bawaan Tailwind v4, tanpa varian tambahan.
