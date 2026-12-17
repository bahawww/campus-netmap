# Resep porting StyleX ke Tailwind (Fase 3)

Dokumen ini dan codemod `scripts/migrate/stylex-to-tw.ts` berbagi satu tabel (`scripts/migrate/map.ts`). Tabel token di bawah dihasilkan dari kode itu (`node scripts/migrate/porting-table.ts`), dan `tests/migrate/porting.test.ts` gagal bila dokumen ini menyimpang. Tema Tailwind: `app/globals.css`. Peta token lama ke kelas yang lebih ringkas: [tailwind-tokens.md](../tailwind-tokens.md).

## Alur per berkas

1. Jalankan `node scripts/migrate/stylex-to-tw.ts --dry <berkas>` (Node 22 lewat Docker, lihat aturan worker). Ia mencetak panggilan dan entri yang pindah dan yang tertinggal.
2. `--write <berkas>` mengubah berkas. Tambahkan `--components` bila komponen yang menerima `{...stylex.props()}` sudah dipasangi prop `className` (lihat "Komponen dan xstyle").
3. Cari `TODO(tw):` di berkas. Setiap entri `stylex.create` yang tidak bisa dipetakan 1:1 tetap ada dengan satu baris alasan (di atasnya, atau `/* TODO(tw): ... */` sebaris bila entri berbagi baris). Porting manual sesuai bagian "Yang ditinggalkan codemod", lalu hapus entri dan penandanya.
4. `npm run typecheck`, `npm run lint`, `npx vitest run tests/tailwind` (penjaga desain), lalu audit visual terang/gelap desktop/ponsel.
5. Jalankan codemod sekali lagi: hasilnya harus kosong (idempoten).

Codemod hanya memotong teks. Format dan komentar berkas lain tidak berubah, dan diff tetap bisa ditinjau. Entri yang dipindah dihapus dari `stylex.create`; `create` yang kosong, impor `@stylexjs/stylex` dan modul gaya bersama yang tak lagi dipakai, serta `const` tingkat atas yang hanya dipakai gaya itu ikut dibuang. `import { cn }` ditambahkan dengan jalur relatif ke `src/ui/cn`.

## Aturan inti

- Hanya yang ekuivalen persis yang dipindah. Sisanya tetap StyleX sampai dikerjakan manual. Tidak ada deklarasi yang hilang diam-diam.
- Semua nilai dari tema (`app/globals.css`). Tanpa `[13px]`, `[#abc]`, `w-(--x)`, hex atau rgb. Nilai di luar kisi 4 px (14, 6, `0.375rem`) tidak dipetakan ("off-grid"): putuskan desainnya, jangan memaksakan angka terdekat. Pengecualian yang diizinkan penjaga: `p-0.5` dan `gap-0.5` (2 px optik) dan `*-px` (1 px).
- `cn()` di `src/ui/cn.ts` hanya menyambung string (`filter(Boolean).join(' ')`). `tailwind-merge` TIDAK terpasang. Konsekuensinya: StyleX "yang terakhir menang" tidak berlaku di Tailwind. Dua kelas bertabrakan (`text-fg` dan `text-accent`) dimenangkan oleh urutan di CSS hasil build, bukan urutan di `cn()`. Jangan pernah mengoper dua kelas untuk properti yang sama. Pakai pilihan eksplisit: `active ? 'text-accent' : 'text-fg'`.
- Codemod menerapkan aturan itu: bila argumen yang lebih akhir menimpa properti yang sama dengan kondisi yang sama, kelas yang kalah dibuang (penimpa tanpa syarat) atau diberi syarat kebalikan (`cond && ...`). Properti yang beririsan tapi tidak identik (`padding` lawan `paddingTop`) membuat panggilan tetap StyleX dengan alasan `conflict:`.
- Tipe: `stylex.StyleXStyles` menjadi `className?: string`; argumen `xstyle` menjadi `className`.

## Token bersama

Setiap ekspor konstanta di `src/styles/app.stylex.ts` (`mq`, `bp`, `c`, `net`, `motion`, `r`) dan `src/shell/shell.stylex.ts` (`mat`). Untuk `c.*` pakai suffix dengan awalan sesuai properti: `color: c.muted` menjadi `text-muted`, `backgroundColor: c.muted` menjadi `bg-muted`, `borderColor: c.muted` menjadi `border-muted`, dan seterusnya (`outline-`, `fill-`, `stroke-`, `accent-`, `caret-`, `decoration-`).

| Token | Nilai | Tailwind |
|---|---|---|
| `mq.phone` | `@media (max-width: 699.98px)` | `phone:` |
| `mq.wide` | `@media (min-width: 700px)` | `wide:` |
| `bp.sm` | `@media (width >= 40rem)` | `sm:` |
| `bp.md` | `@media (width >= 48rem)` | `md:` |
| `bp.lg` | `@media (width >= 64rem)` | `lg:` |
| `bp.xl` | `@media (width >= 80rem)` | `xl:` |
| `bp.maxSm` | `@media (width < 40rem)` | `max-sm:` |
| `bp.maxMd` | `@media (width < 48rem)` | `max-md:` |
| `bp.maxLg` | `@media (width < 64rem)` | `max-lg:` |
| `bp.coarse` | `@media (pointer: coarse)` | `coarse:` |
| `bp.short` | `@media (max-height: 500px)` | `short:` |
| `bp.print` | `@media print` | `print:` |
| `bp.reduce` | `@media (prefers-reduced-motion: reduce)` | `motion-reduce:` |
| `bp.hover` | `@media (hover: hover)` | `hover:` |
| `c.bg` | `var(--color-bg)` | `bg` (awalan warna) |
| `c.surface` | `var(--color-surface)` | `surface` (awalan warna) |
| `c.surface2` | `var(--color-surface-2)` | `surface-2` (awalan warna) |
| `c.fg` | `var(--color-fg)` | `fg` (awalan warna) |
| `c.muted` | `var(--color-muted)` | `muted` (awalan warna) |
| `c.subtle` | `var(--color-subtle)` | `subtle` (awalan warna) |
| `c.neutral` | `var(--color-neutral)` | `neutral` (awalan warna) |
| `c.border` | `var(--color-border)` | `border` (awalan warna) |
| `c.borderStrong` | `var(--color-border-strong)` | `border-strong` (awalan warna) |
| `c.hairline` | `var(--color-hairline)` | `hairline` (awalan warna) |
| `c.accent` | `var(--color-accent)` | `accent` (awalan warna) |
| `c.success` | `var(--color-success)` | `success` (awalan warna) |
| `c.warning` | `var(--color-warning)` | `warning` (awalan warna) |
| `c.error` | `var(--color-error)` | `error` (awalan warna) |
| `c.surfaceAccent` | `var(--color-surface-accent)` | `surface-accent` (awalan warna) |
| `c.surfaceSuccess` | `var(--color-surface-success)` | `surface-success` (awalan warna) |
| `c.surfaceWarning` | `var(--color-surface-warning)` | `surface-warning` (awalan warna) |
| `c.surfaceError` | `var(--color-surface-error)` | `surface-error` (awalan warna) |
| `c.accentFill` | `var(--color-accent-fill)` | `accent-fill` (awalan warna) |
| `c.errorFill` | `var(--color-error-fill)` | `error-fill` (awalan warna) |
| `c.successFill` | `var(--color-success-fill)` | `success-fill` (awalan warna) |
| `c.warningFill` | `var(--color-warning-fill)` | `warning-fill` (awalan warna) |
| `c.onFill` | `var(--color-on-fill)` | `on-fill` (awalan warna) |
| `c.onAccent` | `var(--color-on-accent)` | `on-accent` (awalan warna) |
| `c.cta` | `var(--color-cta)` | `cta` (awalan warna) |
| `c.ctaHover` | `var(--color-cta-hover)` | `cta-hover` (awalan warna) |
| `c.onCta` | `var(--color-on-cta)` | `on-cta` (awalan warna) |
| `c.ink` | `var(--color-ink)` | `ink` (awalan warna) |
| `c.onInk` | `var(--color-on-ink)` | `on-ink` (awalan warna) |
| `c.sigSelect` | `var(--color-sig-select)` | `sig-select` (awalan warna) |
| `net.up` | `var(--color-success)` | `success` (sama nilainya dengan status-normal) |
| `net.warn` | `var(--color-warning)` | `warning` (sama nilainya dengan status-warning) |
| `net.down` | `var(--color-error)` | `error` (sama nilainya dengan status-down) |
| `net.none` | `var(--color-text-disabled)` | `disabled` |
| `motion.fast` | `var(--motion-dur-fast)` | `duration-fast` |
| `motion.pop` | `var(--motion-dur-pop)` | `duration-pop` |
| `motion.swap` | `var(--motion-dur-swap)` | `duration-swap` |
| `motion.glide` | `var(--motion-dur-glide)` | `duration-glide` |
| `motion.base` | `var(--motion-dur-base)` | `duration-base` |
| `motion.ease` | `var(--motion-ease-out)` | `ease-out` |
| `r.chip` | `var(--radius-chip)` | `rounded-chip` |
| `r.inset` | `var(--radius-inner)` | `rounded-inset` |
| `r.ctl` | `var(--radius-ctl)` | `rounded-ctl` |
| `r.tile` | `var(--radius-tile)` | `rounded-tile` |
| `r.card` | `var(--radius-card)` | `rounded-card` |
| `r.frame` | `var(--radius-frame)` | `rounded-frame` |
| `r.float` | `var(--elev-float)` | `shadow-float` |
| `r.modal` | `var(--elev-modal)` | `shadow-modal` |
| `r.pill` | `var(--radius-pill)` | `rounded-pill` |
| `r.ctlH` | `var(--size-element-md)` | `h-ctl / min-h-ctl` |
| `r.ctlSmH` | `var(--size-element-sm)` | `h-ctl-sm / min-h-ctl-sm` |
| `mat.hairline` | `var(--hairline)` | `hairline` (juga border-hairline, rule-*) |
| `mat.barBg` | `var(--bar-bg)` | `bar` |
| `mat.page` | `var(--color-background-body)` | `bg` |
| `mat.card` | `var(--color-background-surface)` | `surface` |
| `mat.shadowSm` | `var(--shadow-1)` | `shadow-1` |
| `mat.shadowFloat` | `var(--shadow-3)` | `shadow-3` (BUKAN shadow-float, itu shadow-2) |
| `mat.fieldFill` | `var(--fill-tertiary)` | `fill-tertiary` |
| `mat.ease` | `var(--ease-standard)` | `ease-standard` |
| `mat.dur` | `var(--dur-standard)` | `duration-standard` (BELUM ada di tema (220ms): tambahan tema) |

`color-mix(in oklab, var(--color-X) N%, transparent)` menjadi `X/N` (Tailwind v4 menghasilkan persis `color-mix(in oklab, var(--color-X) N%, transparent)`; yang memakai `srgb` TIDAK sama dan tidak dipetakan). `transparent` menjadi `bg-transparent`, `currentColor` menjadi `current`.

## Gaya bersama (`stylex.create` yang diimpor)

`t` dan `fw` dan `u` dari `src/styles/ui.ts`, `kit` dan `handle` dari `src/styles/kit.ts`, `k` dari `src/components/editor/kit/base.ts`. Codemod membacanya dari definisi StyleX-nya (kecuali `u.*`, yang kelasnya sudah ada sebagai `@utility` di `globals.css`). Baris "TETAP StyleX" tidak bisa dipetakan: pakai resep manual.

- `text-*` membawa ukuran, tinggi baris, dan tracking (judul): jangan menambah `leading-*` atau `tracking-*`. `fontSize` dan `lineHeight` hanya dipetakan sebagai pasangan yang cocok; `kit.hint` memakai `lineHeight: 1.625` yang tidak punya padanan sehingga tetap StyleX (lihat "Tambahan tema").
- `k.i16`/`k.i20` adalah `w-4 h-4` / `w-5 h-5`. Pada ikon SVG yang sudah punya `size`, hapus saja.
- `stylex.defaultMarker()` / `rowMarker` / `brandMarker` bersama `stylex.when.ancestor(...)` tidak dipetakan otomatis: lihat "Marker dan `group`".

| Token | Nilai | Tailwind |
|---|---|---|
| `t.micro` |  | `text-micro` |
| `t.caption` |  | `text-caption` |
| `t.body` |  | `text-body` |
| `t.secondary` |  | `text-secondary` |
| `t.bodyLg` |  | `text-body-lg` |
| `t.title` |  | `text-title` |
| `t.detail` |  | `text-detail` |
| `t.page` |  | `text-page` |
| `t.value` |  | `text-value` |
| `t.wall` |  | `text-wall` |
| `fw.body` |  | `font-body` |
| `fw.title` |  | `font-title` |
| `fw.figure` |  | `font-figure` |
| `u.enter` |  | `enter` |
| `u.pop` |  | `pop` |
| `u.fadeIn` |  | `fade-in` |
| `u.tick` |  | `tick` |
| `u.ruleT` |  | `rule-t` |
| `u.ruleB` |  | `rule-b` |
| `u.ruleL` |  | `rule-l` |
| `u.ruleR` |  | `rule-r` |
| `u.treeMid` |  | `tree-mid` |
| `u.treeLast` |  | `tree-last` |
| `u.metaSep` |  | `meta-sep` |
| `u.srOnly` |  | `sr-only` |
| `u.truncate` |  | `truncate` |
| `kit.search` |  | `border-transparent bg-fill-tertiary focus-visible:border-accent` |
| `kit.field` |  | `min-w-0 w-full rounded-pill border border-border-strong bg-bg text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:border-border disabled:bg-surface disabled:text-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-error aria-invalid:bg-surface-error/30 placeholder:text-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-error coarse:min-h-11` |
| `kit.input` |  | `text-body h-ctl px-3` |
| `kit.select` |  | `cursor-pointer` |
| `kit.check` |  | `w-4 h-4 shrink-0 cursor-pointer accent-accent` |
| `kit.range` |  | `w-full cursor-pointer accent-accent` |
| `kit.hint` |  | TETAP StyleX: value:lineHeight:1.625 |
| `kit.err` |  | `text-caption font-title text-error` |
| `kit.h2` |  | `text-caption mt-5 mb-2 font-title text-fg` |
| `kit.h3` |  | `text-caption mt-3 mb-1 font-title text-muted` |
| `kit.label` |  | `text-caption mt-2 block text-muted` |
| `kit.labelField` |  | `mt-1` |
| `kit.chk` |  | `text-caption my-2 flex items-center gap-2 text-muted cursor-pointer` |
| `kit.kbd` |  | `text-micro rounded-chip border border-border bg-surface px-2 py-px font-mono whitespace-nowrap text-fg` |
| `kit.row` |  | `my-2 flex items-center gap-2` |
| `kit.tools` |  | `my-2 flex flex-wrap gap-2` |
| `kit.toolsItem` |  | `flex-1` |
| `kit.grid2` |  | `grid grid-cols-2 gap-x-2` |
| `kit.item` |  | `text-body cursor-pointer rounded-ctl px-3 py-2 transition-colors duration-fast ease-out` |
| `kit.itemOn` |  | `bg-surface-accent text-accent ring-1 ring-accent/30` |
| `kit.itemOff` |  | `text-fg hover:bg-surface` |
| `kit.sub` |  | TETAP StyleX: off-grid:marginTop:0.125rem |
| `kit.section` |  | TETAP StyleX: property:borderTopStyle |
| `kit.summary` |  | TETAP StyleX: pseudo-element:::-webkit-details-marker |
| `kit.chip` |  | `text-caption inline-flex cursor-pointer items-center gap-2 rounded-pill border border-border bg-bg px-3 py-1 font-title text-fg transition-colors duration-fast ease-out has-checked:border-accent/40 has-checked:bg-surface-accent has-checked:text-accent hover:bg-surface` |
| `kit.stUp` |  | `font-title text-success` |
| `kit.stDown` |  | `font-title text-error` |
| `handle.base` |  | TETAP StyleX: pseudo-element:::after |
| `handle.noScale` |  | `(tanpa kelas)` |
| `handle.ring` |  | `ring-1 ring-border-strong` |
| `handle.vertex` |  | TETAP StyleX: off-grid:width:0.875rem |
| `handle.mid` |  | TETAP StyleX: off-grid:width:0.625rem |
| `handle.resize` |  | TETAP StyleX: off-grid:width:0.875rem |
| `handle.rotate` |  | TETAP StyleX: off-grid:width:1.125rem |
| `handle.move` |  | `w-6 h-6 cursor-move rounded-pill border-2 border-bg bg-sig-select/60` |
| `handle.dev` |  | TETAP StyleX: off-grid:width:1.625rem |
| `k.colors` |  | `transition-colors duration-fast ease-out motion-reduce:transition-none` |
| `k.colorsFast` |  | `transition-colors duration-fast motion-reduce:transition-none` |
| `k.turn` |  | `transition-transform duration-150 motion-reduce:transition-none` |
| `k.turnFast` |  | `transition-transform duration-fast motion-reduce:transition-none` |
| `k.flip` |  | `rotate-180` |
| `k.open` |  | `rotate-90` |
| `k.ring0` |  | `focus-visible:outline-2 focus-visible:outline-accent` |
| `k.ring` |  | `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent` |
| `k.ringIn` |  | `focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent` |
| `k.i16` |  | `w-4 h-4` |
| `k.i20` |  | `w-5 h-5` |
| `k.shrink` |  | `shrink-0` |
| `k.muted` |  | `text-muted` |

### Variabel Astryx

`colorVars`, `spacingVars`, `radiusVars` dari `@astryxdesign/core/theme/tokens.stylex` hanya dibaca lewat kunci string. Nilai efektifnya sesudah `src/formwork/tokens.css`:

| Ekspresi | Tailwind |
|---|---|
| `colorVars['--color-text-primary']` | `fg` |
| `colorVars['--color-text-secondary']` | `muted` |
| `colorVars['--color-text-disabled']` | `disabled` |
| `colorVars['--color-background-surface']` | `surface` |
| `colorVars['--color-background-body']` | `bg` |
| `colorVars['--color-border']` | `border` |
| `colorVars['--color-accent']`, `-error`, `-warning`, `-success` | `accent`, `error`, `warning`, `success` |
| `colorVars['--color-background-muted']` | BELUM ada di tema (6 pemakaian): tambahan tema, codemod tidak memetakan |
| `colorVars['--color-border-emphasized']` | BELUM ada di tema (2 pemakaian): tambahan tema. Bukan `border-strong` (nilainya beda). |
| `spacingVars['--spacing-N']` | langkah `N` (1 = `p-1` = 4 px, 2 = 8, 3 = 12, 4 = 16, 6 = 24). Mengandalkan `tokens.css` yang memetakan ulang Astryx 3,5 px ke kelipatan 4 px |
| `radiusVars['--radius-element']` | `rounded-ctl` |
| `radiusVars['--radius-inner']` | `rounded-inset` |
| `radiusVars['--radius-container']` | `rounded-card` |

## Properti ke kelas

Satuan: angka StyleX adalah piksel (kecuali `lineHeight`, `opacity`, `zIndex`, `flex*`, `fontWeight`, `order`, `scale`), `rem` dikali 16, lalu dibagi 4 untuk langkah. Hasil di luar kisi tidak dipetakan.

| StyleX | Tailwind |
|---|---|
| `padding`/`margin`/`gap`/`inset`/`top`... | `p-N`, `px-N`, `py-N`, `pt-N`, `ps-N`/`pe-N` (inline start/end), `m-N`, `-mt-N`, `gap-N`, `gap-x-N`, `gap-y-N`, `inset-N`, `top-N`, `start-N`, `end-N`; `1` = `px`, `2` = `0.5` hanya `p-`/`gap-`; `auto` = `*-auto`; `'50%'` = `1/2`, `'100%'` = `full` pada `top`/`inset`/ukuran |
| `paddingInline: var(--split-x)` | `px-split` (juga `pl-split`, `m*-split`) |
| `width`/`height`/`min*`/`max*` | `w-N`, `h-N`, `min-h-N`, `max-w-N`; `'100%'` = `full`, `100vw/100vh` = `screen`, `fit-content` = `fit`, `none` = `none`, `r.ctlH` = `h-ctl` |
| `display`, `position`, `flex*`, `align*`, `justify*`, `place*`, `overflow*`, `visibility` | kata kunci: `flex`, `hidden`, `relative`, `flex-col`, `items-center`, `justify-between`, `overflow-hidden`, `invisible` |
| `flex: 1` | `flex-1`; `flexShrink: 0` = `shrink-0`; `flexGrow: 1` = `grow` |
| `gridTemplateColumns: 'repeat(N, minmax(0, 1fr))'` | `grid-cols-N` (hanya bentuk `minmax(0, 1fr)`; `1fr` polos berbeda) |
| `fontSize: var(--text-X)` + `lineHeight` | `text-X` (lihat catatan di atas) |
| `fontWeight: var(--font-weight-X)` / 400/600/700 | `font-body`/`font-title`/`font-figure` |
| `fontFamily: var(--font-mono)` | `font-mono` |
| `borderRadius: r.*` | `rounded-*`; `0` = `rounded-none` |
| `borderWidth: 1` | `border`; `2` = `border-2`; sisi: `border-t`, `border-b`, `border-s`... |
| `borderStyle: 'solid'` bersama lebar | dihilangkan (preflight sudah solid); `dashed` = `border-dashed` |
| `borderColor`/`color`/`backgroundColor`/`fill`/`stroke` | `border-X`, `text-X`, `bg-X`, `fill-X`, `stroke-X` |
| `boxShadow: var(--shadow-N)` / `r.float` | `shadow-N` / `shadow-float`; `0 0 0 1px <warna>` = `ring-1 ring-<warna>` |
| `opacity: 0.7` | `opacity-70` |
| `outlineWidth: 2` + offset | `outline-2`, `outline-offset-N`, `-outline-offset-N` |
| `transitionProperty` (daftar warna) | `transition-colors`; `opacity` = `transition-opacity`; `transform, translate, scale, rotate` = `transition-transform`; `none` = `transition-none`. Himpunan bagian warna (`background-color, border-color, color`) dipetakan ke `transition-colors` (superset, tak terlihat dalam praktik) |
| `transitionDuration: motion.fast` | `duration-fast`; `'150ms'` = `duration-150` |
| `transitionTimingFunction: motion.ease` | `ease-out`; `cubic-bezier(0.4, 0, 0.2, 1)` = tanpa kelas (bawaan Tailwind lewat `--default-transition-timing-function`, sudah dicek ada) |
| `rotate: '90deg'`, `scale: 1.25` | `rotate-90`, `scale-125` |
| `cursor`, `pointerEvents`, `userSelect`, `touchAction`, `textAlign`, `whiteSpace`, `textOverflow`, `textTransform`, `fontVariantNumeric`, `listStyle: none`, `scrollbarWidth: none`, `appearance`, `resize`, `objectFit` | kata kunci: `cursor-pointer`, `pointer-events-none`, `select-none`, `touch-none`, `text-center`, `whitespace-nowrap`, `text-ellipsis`, `uppercase`, `tabular-nums`, `list-none`, `scrollbar-none` |
| `zIndex: 5` / `var(--z-dock)` | `z-5` / `z-dock` |

## Kondisi, pseudo, media

StyleX meletakkan kondisi sebagai objek bercabang (`{ default, ':hover': ..., [bp.lg]: ... }`). Tailwind meletakkan awalan varian di kelas. `default: null` berarti tanpa kelas dasar.

| StyleX | Tailwind |
|---|---|
| `':hover': { default: null, [bp.hover]: X }` | `hover:X` (v4 sudah membungkus dengan `@media (hover: hover)`) |
| `':focus-visible'`, `':focus'`, `':focus-within'`, `':active'`, `':disabled'`, `':enabled'`, `':checked'` | `focus-visible:`, `focus:`, `focus-within:`, `active:`, `disabled:`, `enabled:`, `checked:` |
| `':enabled:hover'` | `enabled:hover:` |
| `':is([aria-invalid=true])'` | `aria-invalid:` |
| `':has(:checked)'` | `has-checked:` |
| `':first-child'`, `':last-child'`, `':nth-last-child(1)'`, `':not(:last-child)'` | `first:`, `last:`, `last:`, `not-last:` |
| `'::placeholder': { color }` | `placeholder:text-X` |
| `[mq.phone]`, `[mq.wide]` | `phone:`, `wide:` (700 px, sama dengan `usePhone()`) |
| `[bp.sm]`, `[bp.lg]`, `[bp.maxLg]`... | `sm:`, `lg:`, `max-lg:` ... |
| `[bp.coarse]`, `[bp.short]`, `[bp.print]` | `coarse:`, `short:`, `print:` |
| `[bp.reduce]: 'none'` | `motion-reduce:transition-none` (atau `motion-reduce:animate-none`) |
| `'@media (width < 700px)'` (literal lokal) | `phone:` (699,98 px lawan 700 px: sama untuk lebar bulat; ganti literalnya di sumber bila ingin persis) |
| varian bertumpuk | urutan bebas: `lg:hover:`, `phone:coarse:` |

Kondisi lain (`@container`, `@supports`, `::before`, `::after`, `::-webkit-details-marker`, `:is(button:focus-visible > *)`, `stylex.when.*`) tidak dipetakan: lihat bagian manual.

Urutan prioritas: StyleX mengurutkan pseudo di atas media, Tailwind mengurutkan menurut daftar varian. Beda hanya bila dua kondisi yang sama-sama aktif mengisi properti yang sama (mis. `hover:` dan `lg:` pada `padding`). Itu jarang; bila terjadi, pecah menjadi dua properti atau satu varian gabungan, dan cek visual.

## `light-dark()`

Token tema sudah memakai `light-dark()` (warna, bayangan), jadi satu kelas berlaku di kedua mode: `bg-surface`, `shadow-2`. Nilai `light-dark(a, b)` di komponen yang bukan token: buat token di `@theme` (disarankan), atau pasangkan dua token dengan `dark:`: `bg-surface dark:bg-fill-tertiary` (varian `dark` mengikuti kelas `.dark`). Hex/rgb di komponen dilarang penjaga desain.

## Gaya dinamis (fungsi StyleX)

`dyn: (w: number) => ({ width: w })` dan `stylex.props(s.dyn(n))` tidak dipetakan otomatis (`dynamic-fn`). Pilih satu:

- Himpunan nilai terbatas: tabel kelas. `const TONE: Record<Tone, string> = { up: 'text-success', down: 'text-error' }`, lalu `className={TONE[tone]}`.
- Angka yang benar-benar bebas (lebar bar, posisi): tetap `style={{ width: n }}` biasa (bukan kelas); bagian statis lain jadi kelas.
- Variabel yang dibaca kelas tema: `style={{ '--i': i }}` bersama `enter` (lihat `enterDelay` di `src/formwork/styles.ts`). Jangan menulis `w-(--x)` atau `w-[...]`: penjaga menolak nilai arbitrer.

## Keyframes dan animasi

`stylex.keyframes` dan `animationName` tidak dipetakan otomatis (codemod memberi `TODO(tw): keyframes`). Pindahkan `@keyframes` ke `app/globals.css` dan daftarkan `--animate-*` di `@theme`, lalu pakai `animate-*` dan `motion-reduce:animate-none`. Yang ada di kode sekarang:

| Sumber | Keyframes | Tema yang dibutuhkan |
|---|---|---|
| `ConnectionStatus.tsx` `kSpin`, `editor/TopBar.tsx` `kSpin` | `to { transform: rotate(360deg) }`, 1s linear infinite | `--animate-spin: spin 1s linear infinite` + `@keyframes spin` |
| `editor/TopBar.tsx` `kPulse` | `50% { opacity: .5 }`, 2s `cubic-bezier(.4,0,.6,1)` infinite | `--animate-pulse: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite` + `@keyframes pulse` |
| `u.enter`, `u.pop`, `u.fadeIn`, `u.tick` | sudah ada: `@utility enter/pop/fade-in/tick` | tidak ada |

`--animate-*` di tema saat ini dikosongkan (`--animate-*: initial`), jadi `animate-spin` belum menghasilkan CSS.

## `xstyle` dan batas komponen

Komponen yang menerima gaya dari pemanggil lewat `xstyle?: stylex.StyleXStyles` berpindah ke `className?: string`, digabung dengan `cn()` di akar komponen: `<div className={cn('flex gap-2', className)}>`. Pemanggil mengoper string: `<Panel className="shadow-2 rounded-card" />`. Karena `cn()` tidak membereskan tabrakan, pemanggil tidak boleh mengoper kelas yang menimpa kelas dasar komponen (mis. `p-4` ke komponen yang sudah `p-3`): beri komponen varian atau prop yang eksplisit.

Urutan kerja untuk komponen yang punya `xstyle` (72 berkas): (1) ubah prop komponen menjadi `className`, (2) jalankan codemod pada komponen itu, (3) ubah pemanggil, lalu jalankan codemod dengan `--components` agar `<Komponen {...stylex.props(a)} />` menjadi `<Komponen className="..." />`. Tanpa `--components`, spread pada komponen (`spread-on-component`) dibiarkan, karena codemod tidak tahu apakah komponen itu meneruskan `className`. `xstyle={styles.x}` di pemanggil menahan entri `x` (`xstyle`); ubah manual menjadi `className="..."` setelah komponennya siap.

## Marker dan `group`

`stylex.defineMarker()` / `defaultMarker()` dengan `stylex.when.ancestor(':hover', marker)` menjadi `group` Tailwind. Beri leluhur kelas `group` (atau `group/row` bila bertingkat) dan anak `group-hover:`, `group-focus-visible:`, `group-focus-within/row:`. Contoh `TreeRow.tsx` (aksi baris tampil saat hover atau fokus di dalam baris):

```tsx
// sebelum: rowMarker pada baris, gaya anak
actions: { display: { default: 'none', [stylex.when.ancestor(':hover', rowMarker)]: { default: null, [bp.hover]: 'flex' }, [stylex.when.ancestor(':focus-within', rowMarker)]: 'flex' } }
// sesudah
<div className="group/row ..."> <div className="hidden group-hover/row:flex group-focus-within/row:flex"> ... </div> </div>
```

Penanda `rowMarker` dipakai bersama komponen lain (`defaultMarker`): ganti semua pemakainya dalam satu PR.

## Yang ditinggalkan codemod (alasan di `TODO(tw)`) dan cara menyelesaikannya

| Alasan | Arti dan resep |
|---|---|
| `spread-on-component` | `{...stylex.props()}` pada komponen. Siapkan prop `className`, lalu jalankan `--components`. |
| `xstyle` / `used-outside-props` | entri dipakai di luar `stylex.props` (xstyle, diindeks `s[k]`, diekspor). Ubah pemakai, lalu hapus entri. |
| `off-grid:<prop>:<nilai>` | angka di luar kisi 4 px (14, 6, 0.375rem). Putuskan: bulatkan ke kisi (cek visual) atau sepakati pengecualian. |
| `value:<prop>:<nilai>` | nilai tak punya token (`lineHeight: 1.625`, `flex: '1 1 12rem'`, `color-mix(in srgb ...)`). Tambahkan token atau pilih nilai sistem. |
| `property:<prop>` | properti tanpa padanan 1:1 (`borderTopStyle`, `containerType`, `WebkitTapHighlightColor`, `clipPath`, `scrollSnapAlign`...). Pakai kelas yang ada atau `@utility` baru di `globals.css`. |
| `pseudo-element:*` | `::before`/`::after`: tulis `before:content-['x']` DILARANG (arbitrer). Buat `@utility` seperti `tree-mid` atau `meta-sep`. |
| `condition:@container ...` / `@supports` | belum ada varian: tambahkan `@custom-variant` di `globals.css` atau pindah ke `@utility`. |
| `token-missing:--color-background-muted` / `--color-border-emphasized` | token belum ada di tema: tambahkan, lalu ulang codemod. |
| `dynamic-fn` / `dynamic-value` / `arg:CallExpression` | gaya dinamis: lihat bagian di atas. |
| `conflict:<a>/<b>` | dua entri menyentuh properti yang beririsan (`padding` lawan `paddingTop`). Gabungkan menjadi satu entri atau pilih satu per kondisi. |
| `className-conflict` | elemen sudah punya `className` sendiri. Gabungkan ke `cn('...', className)` manual (aslinya `className` menimpa StyleX, jadi periksa dulu apakah itu disengaja). |
| `not-jsx-spread` | `stylex.props` dipakai di luar spread JSX (`const p = stylex.props(...)`, objek, prop lain). Ubah pemanggilnya. |
| `arg:Identifier` / `arg:ArrayExpression` / `arg:computed` | argumen bukan `styles.kunci`: variabel gaya (`xstyle`), array, `styles[k]`. Ubah menjadi pilihan eksplisit. |
| `keyframes` | lihat bagian keyframes. |

## Contoh nyata (sebelum dan sesudah)

Semuanya hasil codemod pada berkas asli (`src/formwork/AreaChart.tsx`, `src/shell/BottomNav.tsx`) atau fixture `tests/migrate/fixtures/`.

Statis, token, shared `t`/`fw`:

```tsx
// sebelum
const styles = stylex.create({
  tip: { borderRadius: r.card, borderWidth: 1, borderStyle: 'solid', borderColor: c.border, backgroundColor: c.bg, paddingInline: '0.75rem', paddingBlock: '0.5rem', color: c.fg, boxShadow: r.float },
  tipTitle: { marginBottom: '0.25rem', fontVariantNumeric: 'tabular-nums' },
})
<div {...stylex.props(styles.tip, t.caption)}>
  <div {...stylex.props(styles.tipTitle, fw.title)}>{label}</div>
// sesudah
<div className="rounded-card border border-border bg-bg px-3 py-2 text-fg shadow-float text-caption">
  <div className="mb-1 tabular-nums font-title">{label}</div>
```

Kondisi `&&` dan ternary menjadi `cn(...)`:

```tsx
// sebelum
<figure {...stylex.props(styles.fig, fill && styles.figFill)} />
// sesudah
<figure className={cn('m-0 flex flex-col gap-1', fill && 'grow')} />
```

Media dan pseudo (fixture `static`): `padding: { default: '1rem', [mq.phone]: '0.75rem' }` + `minHeight: { default: null, [bp.coarse]: '2.75rem' }` menjadi `p-4 phone:p-3 coarse:min-h-11`; `backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface2 } }` menjadi `hover:bg-surface-2`; `transitionProperty: { default: <daftar warna>, [bp.reduce]: 'none' }` + `motion.fast` + `motion.ease` menjadi `transition-colors duration-fast ease-out motion-reduce:transition-none`.

Menimpa (last wins) menjadi pilihan eksplisit:

```tsx
// sebelum: row.color = muted; ditimpa on (accent) atau off (fg)
<button {...stylex.props(s.row, fw.title, active ? s.on : s.off)} />
<span {...stylex.props(s.row, active && s.on)} />
// sesudah: kelas warna row tidak pernah bertabrakan dengan penimpanya
<button className={cn('flex items-center ... font-title', active ? 'text-accent bg-surface-accent' : 'text-fg')} />
<span className={cn('flex items-center ...', !active && 'text-muted', active && 'text-accent bg-surface-accent')} />
```

`withClass`:

```tsx
{...withClass('nm-material', stylex.props(s.off))}   ->   className={cn('nm-material', 'text-fg')}
```

Modul bersama (`k.i20`, `u.srOnly`):

```tsx
<Ic {...stylex.props(k.i20)} aria-hidden />   ->   <Ic className="w-5 h-5" aria-hidden />
<figcaption {...stylex.props(u.srOnly)}>      ->   <figcaption className="sr-only">
```

Tersisa (tetap StyleX, ditandai):

```tsx
// TODO(tw): off-grid:paddingBlock:0.375rem
odd: { paddingBlock: '0.375rem', color: c.muted },
```

## Tambahan tema yang diperlukan (milik pemilik `app/globals.css`)

Hasil pemeriksaan terhadap compiler Tailwind dengan tema saat ini (`scripts/migrate/tw.ts`): seluruh kelas yang dipancarkan codemod pada `src/` sah. Yang masih harus ditambahkan agar sisanya bisa dipindah:

1. `--animate-spin`, `--animate-pulse` dan `@keyframes spin`, `@keyframes pulse` (tabel keyframes di atas).
2. `--color-background-muted` (pemilik tema menentukan nama kelasnya) dan `--color-border-emphasized` (6 dan 2 pemakaian). Nilainya sudah ada di `themes/netmap/netmap.css`: `light-dark(#F5F5F7, #1C1C1E)` dan `light-dark(#D2D2D7, #424245)`.
3. `duration-standard` untuk `mat.dur` (`--dur-standard` 220 ms). Tersedia sebagai variabel, belum sebagai `@utility`.
4. `leading-relaxed` (`--leading-relaxed: 1.625`) atau token tipe baru untuk `kit.hint` (60 pemakaian: `text-caption` dengan tinggi baris 1,625). Tanpa ini `kit.hint` tidak bisa pindah.
5. `@custom-variant` untuk `@container (width >= Nrem)` (lebih dari 20 pemakaian di layar Access/Laporan/Alarm) bila kontainer query tetap dipakai.
6. Nama warna penjaga: `tests/tailwind/rules.ts` `COLOR_EXACT` belum memuat `accent`, `error`, `success`, `warning`, `neutral`, `border`, `on-accent`, `disabled`, jadi `text-accent` dan `border-border` ditandai "bukan warna tema" oleh aturan 3 padahal sah di tema. Perbarui daftar itu (atau tambahkan pola) sebelum Fase 3 dimulai.
7. `duration-fast` dan sesamanya hanya mengatur `transition-duration` (bukan `--tw-duration`). Dengan `transition-colors` urutan CSS membuatnya menang (dicek), tetapi bila ingin aman, definisikan `@utility duration-fast { --tw-duration: var(--motion-dur-fast); transition-duration: var(--motion-dur-fast); }`.

## Verifikasi

- `npx vitest run tests/migrate`: golden fixture (`.in.tsx` ke `.out.tsx`), idempoten, tidak ada deklarasi yang hilang, kelas valid di compiler Tailwind, dry run atas seluruh `src/`.
- Tipe hasil: `npm run typecheck` (fixture `.out.tsx` ada di `tests/migrate/fixtures/`; cek dengan `tsconfig` sementara yang menyertakannya).
- `--dry` di CI Fase 3 sebagai ukuran sisa: jumlah `TODO(tw)` harus menurun ke nol sebelum Fase 4.
