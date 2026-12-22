import { prefersReducedMotion } from '../../formwork/motionTokens'

/** Nilai `transition` panel peta: masuk memakai durasi panel, keluar durasi halaman (docs/design-rules.md bagian 8). */
export const glide = (open: boolean, ...props: ('translate' | 'opacity' | 'visibility')[]) =>
  prefersReducedMotion() ? undefined : props.map((p) => `${p} var(${open ? '--motion-dur-panel' : '--motion-dur-page'}) var(--ease-panel)`).join(', ')
