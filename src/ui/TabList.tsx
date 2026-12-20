import { createContext, useContext, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from './cn'
import { FOCUS } from './control'

// TabList/Tab token B, tiga rupa dari mockup:
// - pill (bawaan, tab detail perangkat): kapsul 32 tanpa garis, padding 12, teks 14/20 sekunder; terpilih = isi nav (memudar), teks utama medium.
// - contained (tab Akses): wadah abu kapsul p-4 tinggi 40; terpilih = isi permukaan + garis tegas 1 px (segmen tenang forms.html §seg.quiet).
// - underline (panel notifikasi): teks 13/20, garis bawah tinta 2 px di tab terpilih, jarak antar tab 20.
// Hitungan (`count`) 400 tersier. Aktivasi manual (panah/Home/End hanya menggeser fokus, Enter/Spasi memilih),
// tabindex bergulir mengikuti fokus (tab terpilih saat fokus di luar daftar).
export type TabListVariant = 'pill' | 'contained' | 'underline'
type Ctx = { value: string; onChange: (v: string) => void; focused: string | null; variant: TabListVariant }
const TabCtx = createContext<Ctx | null>(null)

const LIST: Record<TabListVariant, string> = {
  pill: '-m-1 gap-1 p-1',
  contained: 'h-10 gap-0 rounded-pill bg-surface-subtle p-1 coarse:h-13',
  underline: 'gap-5',
}
const TAB: Record<TabListVariant, string> = {
  pill: 'h-8 rounded-pill px-3 text-body coarse:h-11',
  contained: 'h-8 rounded-pill px-4 text-body coarse:h-11',
  underline: 'h-10 px-0 text-caption coarse:h-11',
}
// Isi terpilih (lapisan di belakang label, memudar): pill = nav, contained = permukaan bergaris, underline = garis bawah tinta 2 px.
const FILL: Record<TabListVariant, string> = {
  pill: 'inset-0 rounded-pill bg-surface-active',
  contained: 'inset-0 rounded-pill bg-surface ring-1 ring-inset ring-line-strong',
  underline: 'inset-x-0 bottom-0 h-0.5 rounded-pill bg-action',
}

export function TabList({ value, onChange, variant = 'pill', role = 'tablist', 'aria-label': ariaLabel, className, children }: {
  value: string
  onChange: (value: string) => void
  /** Rupa daftar tab; bawaan pill. */
  variant?: TabListVariant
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
    <TabCtx.Provider value={{ value, onChange, focused, variant }}>
      <div className={cn('relative flex items-center', variant === 'contained' && 'max-w-full', className)}>
        <div role={role} aria-label={ariaLabel} onKeyDown={onKeyDown}
          data-variant={variant}
          onFocus={(e) => setFocused((e.target as HTMLElement).closest('button')?.dataset.tabValue ?? null)}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null) }}
          className={cn('flex items-center overflow-x-auto no-scrollbar', LIST[variant], variant === 'contained' && 'w-full')}>
          {children}
        </div>
      </div>
    </TabCtx.Provider>
  )
}

export function Tab({ value, label, endContent, count, icon, panelId, className }: {
  value: string
  label: string
  /** Isi kanan bebas (mis. Badge). Untuk angka biasa pakai `count`. */
  endContent?: ReactNode
  /** Hitungan 400 tersier di kanan label (mockup "Pengguna 7", "Port 26"). */
  count?: number | string
  /** Ikon 16 di kiri label. */
  icon?: ReactNode
  panelId?: string
  className?: string
}) {
  const c = useContext(TabCtx)
  if (!c) throw new Error('Tab harus berada di dalam TabList')
  const selected = c.value === value
  const v = c.variant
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
        'relative isolate flex shrink-0 cursor-pointer items-center justify-center gap-2 bg-transparent whitespace-nowrap select-none',
        'font-body text-fg-muted ctl-motion hover:not-disabled:text-fg active:not-disabled:bg-surface-active disabled:cursor-not-allowed disabled:opacity-40 data-selected:font-emphasis data-selected:text-fg',
        v === 'pill' && 'hover:not-disabled:not-data-selected:bg-surface-hover',
        TAB[v],
        v === 'underline' ? 'rounded-badge' : 'rounded-pill',
        FOCUS,
        className,
      )}
    >
      <span aria-hidden="true" className={cn('pointer-events-none absolute -z-10 opacity-0 transition-opacity motion-reduce:transition-none', FILL[v], selected && 'opacity-100')} />
      {icon && <span aria-hidden="true" className="inline-flex size-4 shrink-0 items-center justify-center">{icon}</span>}
      {/* Label kembar tak terlihat bercetak tebal: lebar tab tidak berubah saat dipilih */}
      <span className="grid text-center">
        <span className="col-start-1 row-start-1">{label}</span>
        <span aria-hidden="true" className="invisible col-start-1 row-start-1 font-emphasis">{label}</span>
      </span>
      {count !== undefined && <span className="font-body text-fg-subtle tabular-nums slashed-zero">{count}</span>}
      {endContent && <span className="flex items-center font-body text-fg-subtle tabular-nums slashed-zero">{endContent}</span>}
    </button>
  )
}
