import { useEffect } from 'react'
import { registerSkeleton } from '../components/SkeletonHandoff'
import { cn } from './cn'

type Dim = number | string

// `radius` bukan piksel melainkan tangga: 0 = 0, 1 = 8, 2 = 10, 3 dan lebih = 18 (bawaan 18). Nilai terukur dari alpha.
const RADIUS = ['rounded-none', 'rounded-inset', 'rounded-control'] as const
// `index` menggeser awal denyut per baris (kelipatan 100 ms setelah jeda 1 s).
export function Skeleton({ width, height, radius, className, index = 0 }: { width?: Dim; height?: Dim; radius?: number; index?: number; className?: string }) {
  useEffect(() => registerSkeleton(), [])
  return (
    <div
      data-skeleton=""
      aria-hidden="true"
      className={cn('block bg-skeleton animate-skeleton motion-reduce:animate-none motion-reduce:opacity-25', RADIUS[radius ?? 3] ?? 'rounded-card', className)}
      style={{ width, height, animationDelay: `${1000 + index * 100}ms` }}
    />
  )
}
