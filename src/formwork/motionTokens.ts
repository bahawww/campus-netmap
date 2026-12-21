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
  crisp: 280,
  snappy: 340,
  soft: 320,
  hold: 650,
} as const;

export const springEasings = {
  snappy: 'linear(0, 0.008 1.2%, 0.031 2.5%, 0.118 5.2%, 0.483 13%, 0.728 19.2%, 0.889 25.1%, 0.976 30.8%, 1.014 36.8%, 1.022 43.2%, 1.015 51.5%, 1.005 63.1%, 1.001 76%, 1)',
  crisp: 'linear(0, 0.011 1.4%, 0.044 2.9%, 0.163 6.1%, 0.562 15.1%, 0.799 22.4%, 0.935 30%, 0.992 38.4%, 1.006 47.6%, 1.004 59.5%, 1.001 74%, 1)',
  soft: 'linear(0, 0.006 1.5%, 0.025 3.1%, 0.098 6.5%, 0.422 16.5%, 0.684 25.6%, 0.846 35.1%, 0.934 45.2%, 0.976 56.5%, 0.993 70%, 0.999 85%, 1)',
} as const;

// WAAPI dan View Transitions wajib memeriksa ini sendiri; kill switch CSS di index.css hanya menutup animasi CSS.
export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
