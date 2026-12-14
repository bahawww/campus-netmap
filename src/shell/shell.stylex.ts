import * as stylex from '@stylexjs/stylex'

// Penanda untuk group-hover/group-focus-visible pada tombol logo (bukan defaultMarker, supaya tidak bentrok dengan Astryx)
export const brandMarker = stylex.defineMarker()

// Material chrome bergaya Apple. Token di src/formwork/tokens.css; vibrancy (blur) lewat kelas global nm-material
// (blur hanya boleh di tokens.css), dipasang dengan withClass().
export const mat = stylex.defineConsts({
  hairline: 'var(--hairline)',
  barBg: 'var(--bar-bg)',
  page: 'var(--color-background-body)',
  card: 'var(--color-background-surface)',
  shadowSm: 'var(--shadow-1)',
  shadowFloat: 'var(--shadow-3)',
  radiusCard: 'var(--radius-card)',
  radiusTile: 'var(--radius-tile)',
  radiusCtl: 'var(--radius-control)',
  fieldFill: 'var(--fill-tertiary)',
  ease: 'var(--ease-standard)',
  dur: 'var(--dur-standard)',
})
