import { cn } from './cn'

type Dim = number | string

// `radius` bukan piksel di Astryx 0.7.17 melainkan tangga: 0 = 0, 1 = 8, 2 = 10, 3 dan lebih = 18 (bawaan 18). Diukur di /dev/parity-w2.
const RADIUS = ['rounded-none', 'rounded-inset', 'rounded-ctl'] as const
// `index` menggeser awal denyut per baris (kelipatan 100 ms setelah jeda 1 s).
export function Skeleton({ width, height, radius, className, index = 0 }: { width?: Dim; height?: Dim; radius?: number; index?: number; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('block bg-skeleton animate-skeleton motion-reduce:animate-none motion-reduce:opacity-25', RADIUS[radius ?? 3] ?? 'rounded-card', className)}
      style={{ width, height, animationDelay: `${1000 + index * 100}ms` }}
    />
  )
}
