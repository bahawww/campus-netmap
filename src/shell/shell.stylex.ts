import * as stylex from '@stylexjs/stylex'

// Penanda untuk group-hover/group-focus-visible pada tombol logo (bukan defaultMarker, supaya tidak bentrok dengan Astryx)
export const brandMarker = stylex.defineMarker()

// Material chrome bergaya Apple: bilah pekat + garis rambut, tanpa kaca. Isi tidak bergulir di bawah bilah (AppShell height fill),
// jadi blur tidak perlu (blur hanya boleh di tokens.css). Token tema (--bar-bg, --hairline, --shadow-*, --radius-*)
// dipakai bila ada; cadangannya dari token yang sudah ada, supaya tanpa warna mentah di luar berkas token.
export const mat = stylex.defineConsts({
  hairline: 'var(--hairline, var(--color-hairline))',
  barBg: 'var(--bar-bg, var(--color-bg))',
  page: 'var(--color-background-body)',
  card: 'var(--color-background-surface)',
  shadowSm: 'var(--shadow-sm, 0 1px 2px color-mix(in srgb, black 4%, transparent), 0 4px 16px color-mix(in srgb, black 6%, transparent))',
  shadowFloat: 'var(--shadow-float, var(--elev-float))',
  radiusCard: 'var(--radius-card, 18px)',
  radiusTile: 'var(--radius-tile, 12px)',
  radiusCtl: 'var(--radius-ctl, 10px)',
  fieldFill: 'color-mix(in srgb, var(--color-text-secondary) 12%, transparent)',
  ease: 'var(--ease-standard, cubic-bezier(0.2, 0.8, 0.2, 1))',
  dur: 'var(--dur-standard, 220ms)',
})
