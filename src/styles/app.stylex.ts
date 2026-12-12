import * as stylex from '@stylexjs/stylex'

// Titik putus ponsel. JS memakai usePhone(); CSS StyleX memakai konstanta ini supaya keduanya satu angka.
export const mq = stylex.defineConsts({
  phone: '@media (max-width: 699.98px)',
  wide: '@media (min-width: 700px)',
})

// Status jaringan: satu pemetaan ke token Astryx/netmap, dipakai semua layar baru.
export const net = stylex.defineVars({
  up: 'var(--color-success)',
  warn: 'var(--color-warning)',
  down: 'var(--color-error)',
  none: 'var(--color-text-disabled)',
})
