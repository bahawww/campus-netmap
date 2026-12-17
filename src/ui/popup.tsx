import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cn } from './cn'

// Panel melayang untuk Selector hasSearch dan Typeahead (Radix Popover belum terpasang). Tetap di ruang dokumen tanpa pustaka posisi:
// fixed di bawah jangkar, dibalik ke atas bila bawahnya sempit; ikut jangkar saat gulir/ubah ukuran; tutup saat pointer di luar.
const GAP = 4
export function Popup({ anchor, onDismiss, children, className }: { anchor: RefObject<HTMLElement | null>; onDismiss: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number } | null>(null)
  const place = () => {
    const a = anchor.current?.getBoundingClientRect()
    if (!a) return
    const h = ref.current?.offsetHeight ?? 0
    const below = window.innerHeight - a.bottom - GAP
    const flip = h > below && a.top > below
    setPos({ left: a.left, width: a.width, ...(flip ? { bottom: window.innerHeight - a.top + GAP } : { top: a.bottom + GAP }) })
  }
  useLayoutEffect(place, [children]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node
      if (!ref.current?.contains(t) && !anchor.current?.contains(t)) onDismiss()
    }
    document.addEventListener('pointerdown', down, true)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { document.removeEventListener('pointerdown', down, true); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(
    <div ref={ref} style={pos ? { ...pos, minWidth: Math.max(pos.width, 260) } : { opacity: 0, left: 0, top: 0 }} className={cn('fixed z-40 overflow-hidden rounded-card border border-hairline bg-surface text-fg shadow-3', className)}>
      {children}
    </div>,
    document.body,
  )
}
