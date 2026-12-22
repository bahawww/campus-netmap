import { useRef, useState, type ReactNode } from 'react'
import { Dialog as RD } from '@base-ui/react/dialog'
import { cn } from './cn'
import { SCRIM, useReturnFocus } from './Dialog'

export interface BottomSheetProps {
  label: string
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  /** Tinggi CSS, mis. "62dvh". */
  height: string
  children: ReactNode
  className?: string
}

const DISMISS_PX = 96

// Lembar bawah modal token B: sudut atas radius 16, tinggi paling banyak --sheet-max (85svh), pegangan 36x4, tarik ke bawah untuk menutup, Esc, ketuk scrim. Fokus terjebak oleh Base UI.
export function BottomSheet({ label, isOpen, onOpenChange, height, children, className }: BottomSheetProps) {
  const [dy, setDy] = useState(0)
  const y0 = useRef<number | null>(null)
  const lastY = useRef(0)
  const lastT = useRef(0)
  const vy = useRef(0)
  const [dragging, setDragging] = useState(false)
  const focus = useReturnFocus()
  const now = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now())
  return (
    <RD.Root open={isOpen} onOpenChange={(o) => onOpenChange(o)}>
      <RD.Portal>
        <RD.Backdrop className={SCRIM} />
        <RD.Popup
          {...focus}
          aria-label={label}
          aria-describedby={undefined}
          style={{
            height,
            maxHeight: 'var(--sheet-max)',
            transform: dy ? `translateY(${dy}px)` : undefined,
            transition: dragging ? 'none' : 'transform var(--motion-dur-spring) var(--ease-spring)',
          }}
          className={cn('fixed inset-x-0 bottom-0 z-modal flex flex-col overflow-hidden rounded-t-card border border-b-0 border-line bg-surface text-fg shadow-modal outline-none ui-sheet-motion', className)}
        >
          <RD.Title className="sr-only">{label}</RD.Title>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-6 pb-4">{children}</div>
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 flex h-6 touch-none justify-center pt-2"
            onPointerDown={(e) => {
              y0.current = e.clientY
              lastY.current = e.clientY
              lastT.current = now()
              vy.current = 0
              setDragging(true)
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              if (y0.current === null) return
              const t = now()
              const dt = t - lastT.current
              if (dt >= 8) {
                vy.current = (e.clientY - lastY.current) / dt
                lastY.current = e.clientY
                lastT.current = t
              }
              setDy(Math.max(0, e.clientY - y0.current))
            }}
            onPointerUp={() => {
              const d = dy
              const v = vy.current
              y0.current = null
              vy.current = 0
              setDragging(false)
              setDy(0)
              if (d > DISMISS_PX || (d > 24 && v > 0.55)) onOpenChange(false)
            }}
            onPointerCancel={() => { y0.current = null; vy.current = 0; setDragging(false); setDy(0) }}
          >
            <div className="h-1 w-9 rounded-full bg-line-strong" />
          </div>
        </RD.Popup>
      </RD.Portal>
    </RD.Root>
  )
}
