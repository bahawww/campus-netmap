import { createContext, useContext, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from './cn'
import { FOCUS } from './control'

// TabList/Tab: pil filter token B (layout.html §filter): tinggi 32, padding 12, garis hairline, teks 13/20 sekunder;
// terpilih = isi nav (indikator memudar), garis nav, teks utama medium; hitungan tersier. Aktivasi manual (panah/Home/End hanya menggeser fokus, Enter/Spasi memilih),
// tabindex bergulir mengikuti fokus (tab terpilih saat fokus di luar daftar).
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
      <div className={cn('relative flex items-center', className)}>
        <div role={role} aria-label={ariaLabel} onKeyDown={onKeyDown}
          onFocus={(e) => setFocused((e.target as HTMLElement).closest('button')?.dataset.tabValue ?? null)}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null) }}
          className="-m-1 flex items-center gap-2 overflow-x-auto p-1 no-scrollbar">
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
        'relative isolate flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-pill border border-hairline bg-transparent px-3 text-caption whitespace-nowrap select-none hover:text-fg coarse:h-11',
        'font-body text-muted transition-colors motion-reduce:transition-none data-selected:border-nav-ind data-selected:font-title data-selected:text-fg',
        FOCUS,
        className,
      )}
    >
      <span aria-hidden="true" className={cn('pointer-events-none absolute inset-0 -z-10 rounded-pill bg-tab-fill opacity-0 transition-opacity motion-reduce:transition-none', selected && 'opacity-100')} />
      {/* Label kembar tak terlihat bercetak tebal: lebar tab tidak berubah saat dipilih */}
      <span className="grid text-center">
        <span className="col-start-1 row-start-1">{label}</span>
        <span aria-hidden="true" className="invisible col-start-1 row-start-1 font-title">{label}</span>
      </span>
      {endContent && <span className="flex items-center font-body text-text-tertiary tabular-nums slashed-zero">{endContent}</span>}
    </button>
  )
}
