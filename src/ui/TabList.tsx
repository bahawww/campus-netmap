import { createContext, useContext, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from './cn'
import { FOCUS } from './control'

// Pengganti TabList/Tab Astryx: tab kapsul, indikator aksen memudar per tab, aktivasi manual (panah/Home/End hanya menggeser fokus, Enter/Spasi memilih),
// tabindex bergulir mengikuti fokus (tab terpilih saat fokus di luar daftar). (xstyle '--spacing-3': 4px di Access dan Alarm tidak berpengaruh pada Tab Astryx, jadi tidak ada padanannya.)
type Ctx = { value: string; onChange: (v: string) => void; focused: string | null }
const TabCtx = createContext<Ctx | null>(null)

export function TabList({ value, onChange, role = 'tablist', 'aria-label': ariaLabel, className, children }: {
  value: string
  onChange: (value: string) => void
  role?: 'tablist'
  'aria-label'?: string
  className?: string
  children: ReactNode
}) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
    if (!keys.includes(e.key)) return
    const tabs = [...e.currentTarget.querySelectorAll('button')].filter((t) => !t.disabled)
    const at = tabs.findIndex((t) => t === document.activeElement)
    if (at < 0) return
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (at + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    e.preventDefault()
    tabs[next]!.focus()
  }
  const [focused, setFocused] = useState<string | null>(null)
  return (
    <TabCtx.Provider value={{ value, onChange, focused }}>
      <div className={cn('relative flex items-stretch gap-0.5', className)}>
        <div role={role} aria-label={ariaLabel} onKeyDown={onKeyDown}
          onFocus={(e) => setFocused((e.target as HTMLElement).closest('button')?.dataset.tabValue ?? null)}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null) }}
          className="-mb-px flex items-stretch gap-0.5 overflow-x-auto pb-px no-scrollbar">
          {children}
        </div>
      </div>
    </TabCtx.Provider>
  )
}

export function Tab({ value, label, endContent, panelId, className }: {
  value: string
  label: string
  endContent?: ReactNode
  panelId?: string
  className?: string
}) {
  const c = useContext(TabCtx)
  if (!c) throw new Error('Tab harus berada di dalam TabList')
  const selected = c.value === value
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      aria-controls={panelId}
      tabIndex={(c.focused ?? c.value) === value ? 0 : -1}
      data-tab-value={value}
      data-selected={selected ? '' : undefined}
      onClick={() => c.onChange(value)}
      className={cn(
        'relative isolate flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-pill bg-transparent type-body whitespace-nowrap select-none coarse:min-h-11',
        'font-ctl text-muted transition-colors motion-reduce:transition-none data-selected:font-title data-selected:text-cta',
        'px-tab',
        FOCUS,
        className,
      )}
    >
      <span aria-hidden="true" className={cn('pointer-events-none absolute inset-x-0 inset-y-1 -z-10 rounded-pill bg-tab-fill opacity-0 transition-opacity motion-reduce:transition-none', selected && 'opacity-100')} />
      {/* Label kembar tak terlihat bercetak tebal: lebar tab tidak berubah saat dipilih */}
      <span className="grid text-center">
        <span className="col-start-1 row-start-1">{label}</span>
        <span aria-hidden="true" className="invisible col-start-1 row-start-1 font-title">{label}</span>
      </span>
      {endContent && <span className="flex items-center">{endContent}</span>}
    </button>
  )
}
