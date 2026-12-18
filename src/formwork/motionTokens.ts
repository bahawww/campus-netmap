// Disalin dari formwork-ui (skills/anti-slop-formwork/assets/motionTokens.ts). Nilai yang sama ada sebagai variabel CSS di tokens.css.
export const durations = {
  instant: '50ms',
  fast: '120ms',
  pop: '140ms', // M6 popover/menu
  swap: '160ms', // M5 detail-enter, M9 fade-in, M10 tick
  glide: '180ms', // M2 split-glide, M3 tab-glide
  base: '200ms',
  slow: '320ms',
  stagger: '40ms',
} as const;

export const easings = {
  out: 'cubic-bezier(0.22, 1, 0.36, 1)',
  inOut: 'cubic-bezier(0.65, 0, 0.35, 1)',
} as const;

// WAAPI dan View Transitions wajib memeriksa ini sendiri; kill switch CSS di index.css hanya menutup animasi CSS.
export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
