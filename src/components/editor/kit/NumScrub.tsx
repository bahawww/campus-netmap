import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { num } from '../../../format'
import { cx } from '../../../ui'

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
// "1.234,5" (id) atau "1234.5" → angka; NaN bila bukan angka
const parse = (s: string) => Number((s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s).trim() || NaN)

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
    if (e.key === 'Enter') { e.preventDefault(); const d = draftRef.current; setD(null); if (d !== null) commit(parse(d)) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setD(null); e.currentTarget.blur() }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const base = draftRef.current !== null && Number.isFinite(parse(draftRef.current)) ? parse(draftRef.current) : value
      setD(null)
      commit(base + (e.key === 'ArrowUp' ? 1 : -1) * step * mult(e))
    }
  }
  const blur = () => { const d = draftRef.current; setD(null); if (d !== null) commit(parse(d)) }

  return (
    <div className={cx('flex h-[30px] min-w-0 items-center rounded-ctl border border-transparent bg-(--color-surface) tabular-nums transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none hover:border-(--color-border) focus-within:border-(--color-accent) focus-within:bg-(--color-bg) focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-(--color-accent) pointer-coarse:h-11', disabled && 'opacity-50')}>
      {label ? (
        <label htmlFor={id} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setLive(null) }} className={cx('min-w-[26px] shrink-0 touch-none pointer-coarse:touch-auto pointer-coarse:min-w-11 px-1.5 text-center text-caption font-title text-(--color-muted) select-none', !disabled && 'cursor-ew-resize')}>{label}</label>
      ) : <span aria-hidden className="w-2 shrink-0" />}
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
        className="h-full min-w-0 flex-1 bg-transparent text-body text-(--color-fg) outline-none"
      />
      {unit && <span aria-hidden className="pr-2 text-caption text-(--color-muted)">{unit}</span>}
    </div>
  )
}
