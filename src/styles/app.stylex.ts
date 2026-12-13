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

// Titik putus Tailwind lama, angka persis (sm 40rem, md 48rem, lg 64rem, xl 80rem). Jangan diganti mq.phone (700 px):
// sm: dan mq.wide beda 60 px. Kunci = varian Tailwind yang diganti (sm: -> bp.sm, max-sm: -> bp.maxSm, pointer-coarse: -> bp.coarse).
export const bp = stylex.defineConsts({
  sm: '@media (width >= 40rem)',
  md: '@media (width >= 48rem)',
  lg: '@media (width >= 64rem)',
  xl: '@media (width >= 80rem)',
  maxSm: '@media (width < 40rem)',
  maxMd: '@media (width < 48rem)',
  maxLg: '@media (width < 64rem)',
  coarse: '@media (pointer: coarse)',
  short: '@media (max-height: 500px)',
  print: '@media print',
  reduce: '@media (prefers-reduced-motion: reduce)',
  // Tailwind v4 membungkus hover: dalam @media (hover: hover): ':hover': { default: null, [bp.hover]: nilai }
  hover: '@media (hover: hover)',
})

// Warna peran app (variabel :root di src/formwork/tokens.css). Satu nama per peran, sama dengan nama variabel tanpa --color-.
export const c = stylex.defineConsts({
  bg: 'var(--color-bg)',
  surface: 'var(--color-surface)',
  surface2: 'var(--color-surface-2)',
  fg: 'var(--color-fg)',
  muted: 'var(--color-muted)',
  subtle: 'var(--color-subtle)',
  neutral: 'var(--color-neutral)',
  border: 'var(--color-border)',
  borderStrong: 'var(--color-border-strong)',
  hairline: 'var(--color-hairline)',
  accent: 'var(--color-accent)',
  success: 'var(--color-success)',
  warning: 'var(--color-warning)',
  error: 'var(--color-error)',
  surfaceAccent: 'var(--color-surface-accent)',
  surfaceSuccess: 'var(--color-surface-success)',
  surfaceWarning: 'var(--color-surface-warning)',
  surfaceError: 'var(--color-surface-error)',
  accentFill: 'var(--color-accent-fill)',
  errorFill: 'var(--color-error-fill)',
  successFill: 'var(--color-success-fill)',
  warningFill: 'var(--color-warning-fill)',
  onFill: 'var(--color-on-fill)',
  onAccent: 'var(--color-on-accent)',
  cta: 'var(--color-cta)',
  ctaHover: 'var(--color-cta-hover)',
  onCta: 'var(--color-on-cta)',
  ink: 'var(--color-ink)',
  onInk: 'var(--color-on-ink)',
  sigSelect: 'var(--color-sig-select)',
})

// Gerak (variabel :root di tokens.css)
export const motion = stylex.defineConsts({
  fast: 'var(--motion-dur-fast)',
  pop: 'var(--motion-dur-pop)',
  swap: 'var(--motion-dur-swap)',
  glide: 'var(--motion-dur-glide)',
  base: 'var(--motion-dur-base)',
  ease: 'var(--motion-ease-out)',
})

// Radius dan elevasi app (rounded-chip/inset/ctl/card/frame, shadow-float/modal, h-ctl)
export const r = stylex.defineConsts({
  chip: 'var(--radius-chip)',
  inset: 'var(--radius-inner)',
  ctl: 'var(--radius-element)',
  card: 'var(--radius-container)',
  frame: 'var(--radius-frame)',
  float: 'var(--elev-float)',
  modal: 'var(--elev-modal)',
  // rounded-full Tailwind: calc(infinity * 1px), di Chrome dihitung 3.35544e7px (bukan 9999)
  pill: 'calc(infinity * 1px)',
  ctlH: 'var(--size-element-md)',
  ctlSmH: 'var(--size-element-sm)',
})
