import { useRef, useState, type ReactNode } from 'react'
import * as RD from '@radix-ui/react-dialog'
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

// Lembar bawah modal token B: sudut atas radius 16, tinggi paling banyak --sheet-max (85svh), pegangan 36x4, tarik ke bawah untuk menutup, Esc, ketuk scrim. Fokus terjebak oleh Radix.
export function BottomSheet({ label, isOpen, onOpenChange, height, children, className }: BottomSheetProps) {
  const [dy, setDy] = useState(0)
  const y0 = useRef<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const focus = useReturnFocus()
  return (
    <RD.Root open={isOpen} onOpenChange={onOpenChange}>
      <RD.Portal>
        <RD.Overlay className={SCRIM} />
        <RD.Content
          {...focus}
          aria-label={label}
          aria-describedby={undefined}
          style={{ height, maxHeight: 'var(--sheet-max)', transform: dy ? `translateY(${dy}px)` : undefined, transition: dragging ? 'none' : undefined }}
          className={cn('fixed inset-x-0 bottom-0 z-modal flex flex-col overflow-hidden rounded-t-card border border-b-0 border-hairline bg-surface text-fg shadow-3 outline-none ui-sheet-motion', className)}
        >
          <RD.Title className="sr-only">{label}</RD.Title>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-6 pb-4">{children}</div>
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 flex h-6 touch-none justify-center pt-2"
            onPointerDown={(e) => { y0.current = e.clientY; setDragging(true); e.currentTarget.setPointerCapture(e.pointerId) }}
            onPointerMove={(e) => { if (y0.current !== null) setDy(Math.max(0, e.clientY - y0.current)) }}
            onPointerUp={() => { const d = dy; y0.current = null; setDragging(false); setDy(0); if (d > DISMISS_PX) onOpenChange(false) }}
            onPointerCancel={() => { y0.current = null; setDragging(false); setDy(0) }}
          >
            <div className="h-1 w-9 rounded-full bg-border-emphasized" />
          </div>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  )
}
