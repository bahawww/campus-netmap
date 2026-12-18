# Token Tailwind

Berkas `app/globals.css` (diimpor oleh `app/globals.ts`) memuat tema Tailwind v4 untuk Campus NetMap dan satu-satunya tempat token app. Skala bawaan Tailwind (warna, ukuran teks, radius, bayangan, ketebalan, titik putus, animasi) dibuang dengan `--*-*: initial`, sehingga hanya token app yang punya kelas. Kelas seperti `bg-red-500`, `text-sm`, `rounded-lg`, dan `shadow-md` tidak menghasilkan CSS apa pun. Nilai lepas lewat tanda kurung siku (`p-[13px]`) tetap bisa ditulis oleh Tailwind, jadi tes penjaga yang menolaknya (aturan 1 di `tests/tailwind/rules.ts`, lihat [design-rules.md](design-rules.md)).

Mode gelap memakai kelas `.dark` di `<html>` (`src/theme.ts`). Kelas itu hanya mengubah `color-scheme`; nilai warna ditulis dengan `light-dark()`, jadi satu variabel berlaku untuk kedua mode. Varian `dark:` tetap tersedia untuk kasus yang memang berbeda struktur.

Semua variabel tema memakai `@theme static`: variabel dikeluarkan walaupun belum dipakai kelas, karena CSS biasa (`nm-*`, MapLibre) dan gaya inline membacanya lewat `var(--color-muted)`.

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

Nama kelas = nama variabel tanpa `--color-`, dipakai dengan awalan `bg-`, `text-`, `border-`, `ring-`, dan seterusnya. Kolom kiri tabel di dokumen ini adalah nama lama (konstanta `c.*`, `t.*`, `r.*`, `u.*` dari modul gaya sebelum migrasi, sudah dihapus) atau variabel CSS lama. Kolom itu hanya untuk membaca commit lama; kode baru memakai kolom kanan.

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

## Asal nilai (Fase 2)

Nilai `@theme` disalin apa adanya dari token lama, jadi peralihan tidak mengubah piksel. Skrip pembanding mencocokkan 174 deklarasi custom property lama dengan `app/globals.css`: 143 identik, 0 berbeda nilai, 31 tidak dipindahkan. Ke-31 itu hanya menyetel variabel atau kelas internal pustaka komponen lama (pemetaan radius dan langkah spasi 3,5 px, ukuran segmen 36 px, variabel privat segmented control, cincin fokus item sidebar, ukuran teks di bawah 11 px). Primitif `src/ui/` memakai token app langsung, jadi pengatur itu tidak diperlukan. `--size-element-sm/md/lg` untuk layar sentuh tidak dibuang: nilainya (44/44/48 px) dipindah ke `:root`.

Warna dasar yang dulu datang dari tema pustaka lama (`--color-background-surface`, `--color-background-body`, `--color-text-primary`, `--color-text-secondary`, `--color-text-disabled`, `--color-icon-secondary`, `--color-accent`, `--color-on-accent`, `--color-success`, `--color-warning`, `--color-error`, `--color-neutral`, `--color-border`, dan enam `--color-data-categorical-*`) sekarang didefinisikan di `app/globals.css`. Variabel `--map-ground`, `--sig-*`, dan `--sev-*` tetap dipasang oleh `src/theme.ts` dari `src/mapPalette.ts` (satu-satunya sumber hex peta); `globals.css` hanya membacanya.

## Pemasangan dan urutan layer

`app/globals.css` mengimpor `tailwindcss/theme.css` ke layer `theme` dan `tailwindcss/utilities.css` ke layer `utilities` dengan `source(none)`, lalu `@source` hanya `src/` dan `app/` (bukan `docs/`, `.scratch/`, `.worktrees/`). Urutan layer dideklarasikan sekali di `src/layers.css`, impor pertama `app/globals.ts`; `utilities` paling akhir supaya kelas Tailwind menang atas CSS biasa. `tests/tailwind/globalsCss.test.ts` menjaga urutan impor, isi layer di keluaran build, dan bahwa kelas yang tidak dipakai tidak menghasilkan CSS.

Mode gelap: kelas `.dark` di `<html>`. Skop `.dark` yang bersarang (mis. `<div class="dark">` di halaman terang) dulu tidak membalik warna: lightningcss menulis `light-dark()` sebagai `var(--lightningcss-light/-dark)` yang diselesaikan di elemen tempat variabel dideklarasikan (`:root`), jadi `bg-surface` membeku terang. Perbaikan: semua variabel warna dan bayangan (primitif + isi `@theme`) dideklarasikan ulang di `@layer base { :root, .dark { ... } }`. Tes penjaga membandingkan blok itu dengan `@theme`.

Token tambahan untuk primitif: `bg-background-muted` / `border-border-emphasized`, `animate-spin`, `animate-pulse` (+ `@keyframes spin`, `pulse`), `duration-standard` (220 ms), `leading-relaxed` (1.625). Kueri kontainer (`@container`, `@md:`) sudah bawaan Tailwind v4, tanpa varian tambahan.
