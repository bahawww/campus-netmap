import { cn } from './cn'

type Dim = number | string

// width/height/radius mengikuti Astryx (angka = px). Gaya inline, bukan kelas: nilainya dinamis per pemakaian.
export function Skeleton({ width, height, radius, className }: { width?: Dim; height?: Dim; radius?: Dim; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse bg-fill-tertiary motion-reduce:animate-none', radius === undefined && 'rounded-ctl', className)}
      style={{ width, height, borderRadius: radius }}
    />
  )
}
