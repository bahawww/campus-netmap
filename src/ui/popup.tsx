import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cn } from './cn'
import { PANEL } from './Popover'

// Panel melayang untuk Selector hasSearch dan Typeahead (tanpa pustaka posisi). Tetap di ruang dokumen:
// fixed di bawah jangkar (jarak 8), dibalik ke atas bila bawahnya sempit, rata kanan bila kanannya sempit; ikut jangkar saat gulir/ubah ukuran; tutup saat pointer di luar.
// Panel token B: permukaan, garis, radius 16, padding 4, bayangan 2; selebar jangkar, minimal 240.
const GAP = 8
const MIN_W = 240
const EDGE = 8
export function Popup({ anchor, onDismiss, children, className }: { anchor: RefObject<HTMLElement | null>; onDismiss: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number } | null>(null)
  const place = () => {
    const a = anchor.current?.getBoundingClientRect()
    if (!a) return
    const h = ref.current?.offsetHeight ?? 0
    const below = window.innerHeight - a.bottom - GAP
    const flip = h > below && a.top > below
    // Lebih lebar dari ruang di kanan jangkar: rata kanan dengan jangkar, tidak keluar layar
    const w = Math.max(ref.current?.offsetWidth ?? 0, a.width, MIN_W)
    const left = a.left + w > window.innerWidth - EDGE ? Math.max(EDGE, a.right - w) : a.left
    setPos({ left, width: a.width, ...(flip ? { bottom: window.innerHeight - a.top + GAP } : { top: a.bottom + GAP }) })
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
    <div ref={ref} style={pos ? { ...pos, minWidth: Math.max(pos.width, MIN_W) } : { opacity: 0, left: 0, top: 0 }} className={cn('fixed z-popover overflow-hidden', PANEL, className)}>
      {children}
    </div>,
    document.body,
  )
}
