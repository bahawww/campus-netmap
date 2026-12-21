import { useEffect, useId, useRef } from 'react'
import { prefersReducedMotion } from '../formwork/motionTokens'
import { cn } from './cn'
import type { ControlSize } from './control'

export type SwitchProps = {
  label: string
  value: boolean
  onChange: (value: boolean) => void
  size?: ControlSize
  isLabelHidden?: boolean
  isDisabled?: boolean
  htmlName?: string
  /** Kelas tambahan pemanggil (target 44 px sudah bawaan di coarse). */
  className?: string
}

// Jalur kapsul sm 28x16 / md 32x20 (lg = md), kenop 12 / 16 berjarak 2 dari tepi, geser 12. Mati: jalur garis tegas, kenop token knob.
// Nyala: jalur tinta, kenop on-ink. role="switch". Target sentuh: input menutupi jalur dan melebar 12 ke atas/bawah di coarse.
const TRACK: Record<ControlSize, string> = { sm: 'h-4 w-7', md: 'h-5 w-8', lg: 'h-5 w-8' }
const KNOB: Record<ControlSize, string> = { sm: 'size-3', md: 'size-4', lg: 'size-4' }
const LABEL: Record<ControlSize, string> = { sm: 'text-caption', md: 'text-body', lg: 'text-body' }

export function Switch({ label, value, onChange, size = 'md', isLabelHidden, isDisabled, htmlName, className }: SwitchProps) {
  const id = useId()
  const knobRef = useRef<HTMLDivElement>(null)
  const prevRef = useRef(value)
  const animRef = useRef<Animation | null>(null)

  useEffect(() => {
    if (prevRef.current === value) return
    prevRef.current = value
    const knob = knobRef.current
    if (!knob || prefersReducedMotion() || typeof knob.animate !== 'function') return
    animRef.current?.cancel()
    animRef.current = knob.animate(
      { scale: ['1 1', '1.18 0.92', '0.97 1.03', '1 1'], offset: [0, 0.35, 0.72, 1] },
      { duration: 400, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
    return () => { animRef.current?.cancel() }
  }, [value])

  return (
    <div className={cn('flex items-center gap-3', isDisabled && 'opacity-40', className)}>
      <div className="relative flex shrink-0 items-center">
        <input
          id={id}
          role="switch"
          type="checkbox"
          name={htmlName}
          checked={value}
          disabled={isDisabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 z-1 coarse:-inset-y-3 m-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
        <div data-switch-track="" aria-hidden="true" className={cn('pointer-events-none flex items-center rounded-pill p-0.5 ui-switch-track peer-focus-visible:ring-2 peer-focus-visible:ring-interactive peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-canvas', TRACK[size], value ? 'bg-action peer-hover:peer-enabled:bg-action-hover' : 'bg-line-strong peer-hover:peer-enabled:bg-fg-subtle')}>
          <div ref={knobRef} data-switch-knob="" data-state={value ? 'on' : 'off'} className={cn('rounded-full ui-switch-knob', KNOB[size], value ? 'translate-x-3 bg-on-action' : 'bg-control-knob')} />
        </div>
      </div>
      <label htmlFor={id} className={cn('flex cursor-pointer items-center gap-1 font-body text-fg', LABEL[size], isLabelHidden && 'sr-only', isDisabled && 'cursor-not-allowed')}>{label}</label>
    </div>
  )
}
