import { useEffect } from 'react'
import { registerSkeleton } from '../components/SkeletonHandoff'
import { cn } from './cn'

type Dim = number | string

// `radius`: tangga token semantik: 0 = none (0), 1 = inset (8), 2 = control (12), 3 = card (16, bawaan), 4 atau >= 900 = pill (980).
// Nilai lain (mis. 16 di pemanggil lama) tetap jatuh ke rounded-card agar bentuk kartu tidak berubah.
const RADIUS = ['rounded-none', 'rounded-inset', 'rounded-control', 'rounded-card', 'rounded-pill'] as const

function radiusClass(radius?: number, className?: string): string {
  if (radius === undefined) {
    if (className && /\brounded(?:-[a-z0-9-]+)?\b/.test(className)) return ''
    return 'rounded-card'
  }
  if (radius >= 900) return 'rounded-pill'
  return RADIUS[radius] ?? 'rounded-card'
}

// `index` menggeser awal denyut per baris (kelipatan 100 ms setelah jeda 1 s).
export function Skeleton({ width, height, radius, className, index = 0 }: { width?: Dim; height?: Dim; radius?: number; index?: number; className?: string }) {
  useEffect(() => registerSkeleton(), [])
  return (
    <div
      data-skeleton=""
      aria-hidden="true"
      className={cn('block bg-skeleton animate-skeleton motion-reduce:animate-none motion-reduce:opacity-25', radiusClass(radius, className), className)}
      style={{ width, height, animationDelay: `${1000 + index * 100}ms` }}
    />
  )
}
