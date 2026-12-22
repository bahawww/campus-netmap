import { createContext, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import { Toggle } from '@base-ui/react/toggle'
import { cn } from './cn'
import { FOCUS, HEIGHT, type ControlSize } from './control'

type Ctx = { size: ControlSize; fill: boolean; groupDisabled: boolean; value: string }
const SegCtx = createContext<Ctx>({ size: 'sm', fill: false, groupDisabled: false, value: '' })

// Wadah abu padding 4, segmen = tinggi wadah - 8: sm 32/24, md 40/32, lg 48/40. Layar sentuh: wadah 44, segmen 36.
const ITEM: Record<ControlSize, string> = {
  sm: 'h-6 coarse:h-9 px-3 text-caption',
  md: 'h-8 coarse:h-9 px-4 text-body',
  lg: 'h-10 px-5 text-body',
}

export function SegmentedControl({ label, size, value, onChange, layout = 'hug', isDisabled, className, children }: {
  /** aria-label grup. */
  label: string
  size: ControlSize
  value: string
  onChange: (value: string) => void
  layout?: 'hug' | 'fill'
  isDisabled?: boolean
  className?: string
  children: ReactNode
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const rafRef = useRef(0)
  const placeRef = useRef<(instant?: boolean) => void>(() => {})

  placeRef.current = (instant = false) => {
    const root = rootRef.current
    const pill = pillRef.current
    if (!root || !pill) return
    const sel = Array.from(root.children).find(
      (el): el is HTMLElement => el instanceof HTMLElement && el.getAttribute('role') === 'radio' && el.getAttribute('aria-checked') === 'true',
    )
    const layerRect = pill.getBoundingClientRect()
    const selRect = sel?.getBoundingClientRect()
    if (!sel || !selRect || !layerRect.width || !selRect.width) {
      pill.style.opacity = '0'
      delete root.dataset.segReady
      delete pill.dataset.glideAnim
      return
    }
    if (instant) delete pill.dataset.glideAnim
    const left = Math.max(0, selRect.left - layerRect.left)
    const right = Math.max(0, layerRect.right - selRect.right)
    pill.style.clipPath = `inset(0px ${right}px 0px ${left}px round var(--radius-pill))`
    pill.style.opacity = '1'
    if (root.dataset.segReady === undefined || instant) {
      root.dataset.segReady = ''
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0
        pill.dataset.glideAnim = ''
      })
    }
  }

  useLayoutEffect(() => {
    placeRef.current(false)
  }, [value, size, layout])

  useEffect(() => {
    const root = rootRef.current
    if (!root || typeof ResizeObserver !== 'function') return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current) }
    let lastW = root.getBoundingClientRect().width
    let lastH = root.getBoundingClientRect().height
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      const w = r ? r.width : root.getBoundingClientRect().width
      const h = r ? r.height : root.getBoundingClientRect().height
      if (Math.abs(w - lastW) < 0.5 && Math.abs(h - lastH) < 0.5) return
      lastW = w
      lastH = h
      placeRef.current(true)
    })
    ro.observe(root)
    return () => {
      ro.disconnect()
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  return (
    <SegCtx.Provider value={{ size, fill: layout === 'fill', groupDisabled: !!isDisabled, value }}>
      <ToggleGroup
        ref={rootRef}
        role="radiogroup"
        aria-label={label}
        value={[value]}
        // Base UI mengirim [] saat segmen aktif diklik lagi; segmen selalu punya satu pilihan.
        onValueChange={(v) => { if (v[0]) onChange(v[0]) }}
        disabled={isDisabled}
        data-size={size}
        className={cn('relative isolate items-center rounded-pill bg-surface-subtle p-1', HEIGHT[size], layout === 'fill' ? 'flex w-full' : 'inline-flex', isDisabled && 'opacity-40', className)}
      >
        <span aria-hidden="true" data-seg-pill="" ref={pillRef} className="ui-glide-pill pointer-events-none absolute inset-1 -z-10 rounded-pill bg-action opacity-0" />
        {children}
      </ToggleGroup>
    </SegCtx.Provider>
  )
}

export function SegmentedControlItem({ value, label, icon, count, isLabelHidden, isDisabled, ...aria }: {
  value: string
  label: string
  icon?: ReactNode
  /** Hitungan 400 di kanan label (mockup Alarm "Aktif 5 · Riwayat 31"): tersier, di segmen terpilih on-ink 60%. */
  count?: number | string
  isLabelHidden?: boolean
  isDisabled?: boolean
  'aria-label'?: string
}) {
  const { size, fill, groupDisabled, value: current } = useContext(SegCtx)
  const checked = current === value
  return (
    <Toggle
      value={value}
      role="radio"
      aria-checked={checked}
      aria-pressed={undefined}
      disabled={isDisabled}
      aria-label={aria['aria-label'] ?? (isLabelHidden ? label : undefined)}
      className={cn(
        'group inline-flex min-w-0 cursor-pointer items-center justify-center gap-2 rounded-pill font-emphasis whitespace-nowrap text-fg-muted select-none',
        'ctl-motion hover:not-disabled:bg-surface-hover hover:not-disabled:text-fg active:not-disabled:bg-surface-active aria-checked:bg-action aria-checked:text-on-action hover:not-disabled:aria-checked:bg-action-hover hover:not-disabled:aria-checked:text-on-action active:not-disabled:aria-checked:bg-action/85 disabled:cursor-not-allowed',
        ITEM[size],
        fill && 'grow',
        // Grup nonaktif sudah pudar 40% di wadah; segmen nonaktif sendiri pudar 40%.
        !groupDisabled && 'disabled:opacity-40',
        FOCUS,
      )}
    >
      {icon && <span className="inline-flex size-4 shrink-0 items-center justify-center">{icon}</span>}
      {!isLabelHidden && <span className="truncate py-1">{label}</span>}
      {count !== undefined && !isLabelHidden && <span className="shrink-0 font-body text-fg-subtle tabular-nums slashed-zero group-aria-checked:text-on-action/60">{count}</span>}
    </Toggle>
  )
}
