import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { num } from '../../../format'
import { cn } from '../../../ui/cn'

export interface NumScrubProps {
  /** label pendek di kiri (mis. "L", "X", "Sudut"); seret ke kiri/kanan untuk mengubah nilai. Kosong = tanpa label (baris PropRow sudah berlabel), tetap bisa diubah lewat ketik/panah */
  label: string
  /** nama lengkap untuk pembaca layar; bawaan = label */
  ariaLabel?: string
  value: number
  /** satu panggilan per perubahan nilai: Enter, blur, lepas seret, tiap tekan panah */
  onCommit: (v: number) => void
  /** dipanggil berkali-kali selama seret (tanpa commit) */
  onPreview?: (v: number) => void
  /** per piksel seret dan per tekan panah; Shift ×10, Alt ×0,1 */
  step?: number
  min?: number
  max?: number
  /** jumlah desimal tampilan (koma Indonesia) */
  digits?: number
  /** sufiks redup, mis. "m" atau "°" */
  unit?: string
  disabled?: boolean
}

const mult = (e: { shiftKey: boolean; altKey: boolean }) => (e.shiftKey ? 10 : e.altKey ? 0.1 : 1)
// "1.234,5" (id), "2.000" (ribuan id), atau "1234.5" → angka; NaN bila bukan angka
export const parseNumScrub = (s: string) => {
  const t = s.trim()
  if (!t) return NaN
  return Number((t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/\.(?=\d{3}(?:\D|$))/g, '')) || NaN)
}

export function NumScrub({ label, ariaLabel, value, onCommit, onPreview, step = 1, min = -Infinity, max = Infinity, digits = 0, unit, disabled }: NumScrubProps) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const [live, setLive] = useState<number | null>(null)
  const draftRef = useRef<string | null>(null)
  const drag = useRef<{ x: number; v0: number; moved: boolean } | null>(null)
  const clamp = (v: number) => Number(Math.min(max, Math.max(min, v)).toFixed(6))
  const setD = (d: string | null) => { draftRef.current = d; setDraft(d) }
  const commit = (v: number) => { if (Number.isFinite(v) && v !== value) onCommit(clamp(v)) }

  const down = (e: PointerEvent<HTMLLabelElement>) => {
    if (disabled || e.button !== 0 || e.pointerType === 'touch') return
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    drag.current = { x: e.clientX, v0: value, moved: false }
  }
  const move = (e: PointerEvent<HTMLLabelElement>) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    if (!d.moved && Math.abs(dx) < 2) return
    d.moved = true
    const v = clamp(d.v0 + dx * step * mult(e))
    setLive(v)
    onPreview?.(v)
  }
  const up = (e: PointerEvent<HTMLLabelElement>) => {
    const d = drag.current
    drag.current = null
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    if (!d?.moved) { document.getElementById(id)?.focus(); return }
    const v = clamp(d.v0 + (e.clientX - d.x) * step * mult(e))
    setLive(null)
    commit(v)
  }

  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); const d = draftRef.current; setD(null); if (d !== null) commit(parseNumScrub(d)) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setD(null); e.currentTarget.blur() }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const base = draftRef.current !== null && Number.isFinite(parseNumScrub(draftRef.current)) ? parseNumScrub(draftRef.current) : value
      setD(null)
      commit(base + (e.key === 'ArrowUp' ? 1 : -1) * step * mult(e))
    }
  }
  const blur = () => { const d = draftRef.current; setD(null); if (d !== null) commit(parseNumScrub(d)) }

  return (
    <div className={cn('flex h-8 coarse:h-11 min-w-0 items-center rounded-pill border border-line-strong bg-surface tabular-nums slashed-zero transition-colors duration-fast ease-out motion-reduce:transition-none hover:border-line-input focus-within:border-interactive focus-within:shadow-focus', disabled && 'border-transparent bg-surface-subtle text-fg-disabled')}>
      {label ? (
        <label htmlFor={id} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setLive(null) }} className={cn('min-w-7 coarse:min-w-11 shrink-0 touch-none coarse:touch-auto pr-1 pl-3 text-center text-fg-subtle select-none text-caption', !disabled && 'cursor-ew-resize')}>{label}</label>
      ) : <span aria-hidden className="w-3 shrink-0" />}
      <input
        id={id}
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel ?? label}
        disabled={disabled}
        value={draft ?? num(live ?? value, digits)}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setD(e.target.value)}
        onKeyDown={key}
        onBlur={blur}
        className="h-full min-w-0 flex-1 bg-transparent text-fg outline-none text-caption disabled:text-fg-disabled"
      />
      {unit && <span aria-hidden className="pr-3 text-fg-subtle text-caption">{unit}</span>}
    </div>
  )
}
