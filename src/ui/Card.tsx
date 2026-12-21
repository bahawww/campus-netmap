import { useRef, type ReactNode } from 'react'
import { useVelocityTilt } from '../formwork/spring'
import { cn } from './cn'

// Card token B (layout.html §kartu): radius 16, garis hairline, tanpa bayangan. Kepala judul 16/24 + sub 13/20,
// padding 24 (HP 16); kaki 44 bergaris atas, teks 13/20. Tanpa kepala/kaki: kotak isi dengan padding pilihan.
const PAD = { 0: '', 2: 'p-2', 3: 'p-3', 4: 'p-4' } as const

export function Card({ padding, title, description, action, footer, tilt = false, className, children }: {
  padding: keyof typeof PAD
  /** Judul kepala kartu (bukan heading: hierarki heading milik halaman). */
  title?: ReactNode
  description?: ReactNode
  /** Aksi di kanan kepala, mis. tombol ringkas. */
  action?: ReactNode
  /** Isi kaki 44 px, mis. "Diperbarui 2 menit lalu" dan tautan. */
  footer?: ReactNode
  /** Kemiringan halus mengikuti kecepatan pointer (khusus kartu non-WebGL). */
  tilt?: boolean
  className?: string
  children?: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useVelocityTilt(ref, { enabled: tilt, maxDeg: 1.5 })
  const framed = title !== undefined || footer !== undefined
  return (
    <div ref={ref} className={cn('overflow-clip rounded-card border border-line bg-surface', tilt && 'ui-velocity-tilt', framed && 'flex flex-col', !framed && PAD[padding], className)}>
      {title !== undefined && (
        <div className="flex items-start justify-between gap-4 px-6 pt-5 phone:px-4 phone:pt-4">
          <div className="flex min-w-0 flex-col">
            <p className="text-body font-emphasis text-fg">{title}</p>
            {description && <p className="text-caption text-fg-muted">{description}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </div>
      )}
      {framed ? <div className={cn('min-h-0 flex-1', PAD[padding] || 'px-6 py-4 phone:px-4')}>{children}</div> : children}
      {footer !== undefined && (
        <div className="flex min-h-11 items-center justify-between gap-4 border-t border-line px-6 text-caption text-fg-muted phone:px-4">{footer}</div>
      )}
    </div>
  )
}
