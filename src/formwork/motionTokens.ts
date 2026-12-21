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

export const springDurations = {
  crisp: 400,
  snappy: 420,
  soft: 440,
  page: 420,
  glide: 440,
  hold: 800,
} as const;

export const springEasings = {
  snappy: 'linear(0, 0.069 7.1%, 0.222 14.3%, 0.391 21.4%, 0.555 28.6%, 0.688 35.7%, 0.795 42.9%, 0.872 50%, 0.926 57.1%, 0.963 64.3%, 0.985 71.4%, 0.999 78.6%, 1.005 85.7%, 1.008 92.9%, 1)',
  crisp: 'linear(0, 0.081 7.1%, 0.239 14.3%, 0.418 21.4%, 0.575 28.6%, 0.708 35.7%, 0.805 42.9%, 0.878 50%, 0.928 57.1%, 0.96 64.3%, 0.98 71.4%, 0.992 78.6%, 0.999 85.7%, 1.002 92.9%, 1)',
  soft: 'linear(0, 0.08 7.1%, 0.237 14.3%, 0.405 21.4%, 0.549 28.6%, 0.671 35.7%, 0.765 42.9%, 0.835 50%, 0.886 57.1%, 0.922 64.3%, 0.947 71.4%, 0.964 78.6%, 0.976 85.7%, 0.984 92.9%, 1)',
  glide: 'cubic-bezier(0.28, 0.11, 0.32, 1)',
} as const;

// WAAPI dan View Transitions wajib memeriksa ini sendiri; kill switch CSS di index.css hanya menutup animasi CSS.
export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
