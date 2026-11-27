// Komponen Formwork yang dipakai dashboard NetTwin. Diadaptasi dari github.com/bahawww/formwork-ui
// (src/components/ui: StatStrip, Badge, SegmentedControl, ProgressBar, EmptyState; charts/Sparkline) tanpa dependensi
// motion/cva/clsx: gerak memakai transisi CSS (transform/opacity/warna saja), kelas dirangkai dengan cx dari src/ui.ts.
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { TrendingDown, TrendingUp } from 'lucide-react'
import { cx } from '../ui'

// ---- Tombol (Figma Components 2:43: Button/Solid, Button/Icon)
const BTN = 'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-ctl text-body font-title whitespace-nowrap transition-[background-color,border-color,color,transform] duration-(--motion-dur-fast) active:scale-[0.98] disabled:cursor-default disabled:opacity-50 pointer-coarse:min-h-11'
export const solidBtn = cx(BTN, 'h-8 bg-(--color-fg) px-3 text-(--color-bg) hover:opacity-90')
export const outlineBtn = cx(BTN, 'h-8 border border-(--color-border) bg-(--color-bg) px-3 text-(--color-fg) hover:bg-(--color-surface)')
export const smallBtn = cx(BTN, 'h-6 border border-(--color-border) bg-(--color-bg) px-2 text-caption text-(--color-fg) hover:bg-(--color-surface)')
export const iconBtn = 'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-ctl border border-(--color-border) bg-(--color-bg) text-(--color-fg) transition-colors duration-(--motion-dur-fast) hover:bg-(--color-surface) pointer-coarse:size-11'
export const linkCls = 'inline-flex cursor-pointer items-center gap-1 text-caption text-(--color-accent) hover:underline'

// ---- Kartu bento: kepala (judul, subjudul, meta), isi, kaki opsional
export function Card({ title, subtitle, meta, children, footer, className, id }: {
  title: ReactNode; subtitle?: ReactNode; meta?: ReactNode; children: ReactNode; footer?: ReactNode; className?: string; id?: string
}) {
  const hid = useId()
  return (
    <section id={id} aria-labelledby={hid} className={cx('flex min-w-0 flex-col gap-3 rounded-card border border-(--color-border) bg-(--color-bg) p-5', className)}>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
          <h2 id={hid} className="truncate text-title font-title text-(--color-fg)">{title}</h2>
          {subtitle && <p className="text-body text-(--color-muted)">{subtitle}</p>}
        </div>
        {meta && <div className="flex shrink-0 items-center gap-2 text-caption text-(--color-muted)">{meta}</div>}
      </div>
      {children}
      {footer && <div className="mt-auto flex items-center justify-between gap-3 border-t border-(--color-border) pt-2.5 text-caption text-(--color-muted)">{footer}</div>}
    </section>
  )
}

// ---- Titik status + label (Badge/Dot)
export type Tone = 'success' | 'warning' | 'error' | 'neutral' | 'accent'
export const TONE_BG: Record<Tone, string> = { success: 'bg-(--color-success)', warning: 'bg-(--color-warning)', error: 'bg-(--color-error)', neutral: 'bg-(--color-neutral)', accent: 'bg-(--color-accent)' }
export const TONE_TEXT: Record<Tone, string> = { success: 'text-(--color-success)', warning: 'text-(--color-warning)', error: 'text-(--color-error)', neutral: 'text-(--color-muted)', accent: 'text-(--color-accent)' }
const TONE_SURFACE: Record<Tone, string> = { success: 'bg-(--color-surface-success)', warning: 'bg-(--color-surface-warning)', error: 'bg-(--color-surface-error)', neutral: 'bg-(--color-surface-2)', accent: 'bg-(--color-surface-accent)' }
export const Dot = ({ tone, square }: { tone: Tone; square?: boolean }) => <span aria-hidden="true" className={cx('inline-block size-2 shrink-0', square ? 'rounded-[2px]' : 'rounded-full', TONE_BG[tone])} />
export function BadgeDot({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1.5 rounded-chip px-2 py-0.5 text-caption', TONE_SURFACE[tone], TONE_TEXT[tone], className)}><Dot tone={tone} />{children}</span>
}

// ---- Sparkline (charts/Sparkline.tsx)
export function Sparkline({ values, label, tone = 'neutral', width = 72, height = 28 }: { values: readonly number[]; label: string; tone?: Tone; width?: number; height?: number }) {
  const tid = useId()
  if (values.length < 2) return null
  const pad = 3, min = Math.min(...values), span = Math.max(1e-6, Math.max(...values) - min)
  const pts = values.map((v, i) => [pad + (i / (values.length - 1)) * (width - pad * 2), pad + (1 - (v - min) / span) * (height - pad * 2)] as const)
  const stroke = tone === 'neutral' ? 'var(--color-fg)' : `var(--color-${tone})`
  const last = pts[pts.length - 1]
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-labelledby={tid} className="shrink-0 overflow-visible">
      <title id={tid}>{label}</title>
      <polyline fill="none" stroke={stroke} strokeOpacity={0.7} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" points={pts.map((p) => p.join(',')).join(' ')} />
      <circle cx={last[0]} cy={last[1]} r="2" fill={stroke} />
    </svg>
  )
}

// ---- StatStrip: KPI tanpa kartu, dipisah garis tipis (ui/StatStrip.tsx)
export interface Stat { id: string; label: string; value: string; delta?: string; tone?: 'positive' | 'negative' | 'neutral'; note?: string; spark?: readonly number[] }
export function StatStrip({ items, label }: { items: readonly Stat[]; label: string }) {
  return (
    <section aria-label={label} className="grid grid-cols-2 border-y border-(--color-border) bg-(--color-bg) lg:grid-cols-4">
      {items.map((s, i) => {
        const tone = s.tone ?? 'neutral'
        return (
          <div key={s.id} className={cx('flex min-w-0 items-end justify-between gap-3 border-(--color-border) p-4', i % 2 === 0 && 'border-r', i < 2 && 'max-lg:border-b', i === 1 && 'lg:border-r', i === 3 && 'lg:border-r-0')}>
            <div className="flex min-w-0 flex-col gap-1">
              <div className="truncate text-caption text-(--color-muted)">{s.label}</div>
              <div className="text-value font-figure text-(--color-fg) tabular-nums">{s.value}</div>
              {s.delta && (
                <div className={cx('inline-flex items-center gap-1 text-caption tabular-nums', tone === 'positive' ? 'text-(--color-success)' : tone === 'negative' ? 'text-(--color-error)' : 'text-(--color-muted)')}>
                  {tone === 'positive' ? <TrendingUp aria-hidden className="size-3" /> : tone === 'negative' ? <TrendingDown aria-hidden className="size-3" /> : null}
                  {s.delta}
                </div>
              )}
              {s.note && <div className="truncate text-caption text-(--color-subtle)">{s.note}</div>}
            </div>
            {s.spark && <span className="max-sm:hidden"><Sparkline values={s.spark} label={`Tren ${s.label}`} /></span>}
          </div>
        )
      })}
    </section>
  )
}

// ---- Segmented (ui/SegmentedControl.tsx): radiogroup, panah kiri/kanan berpindah
export function Segmented<T extends string>({ value, options, onChange, label, size = 'md' }: { value: T; options: readonly { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string; size?: 'sm' | 'md' }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKey = (e: KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const n = (i + d + options.length) % options.length
    onChange(options[n].value)
    refs.current[n]?.focus()
  }
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 gap-0.5 rounded-ctl bg-(--color-surface-2) p-0.5">
      {options.map((o, i) => {
        const on = o.value === value
        return (
          <button
            key={o.value} ref={(el) => { refs.current[i] = el }} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)} onKeyDown={(e) => onKey(e, i)}
            className={cx('flex min-w-10 cursor-pointer items-center justify-center rounded-chip border px-3 text-caption whitespace-nowrap transition-colors duration-(--motion-dur-fast) pointer-coarse:min-h-11', size === 'sm' ? 'h-7' : 'h-6.5', on ? 'border-(--color-border) bg-(--color-bg) text-(--color-fg)' : 'border-transparent text-(--color-muted) hover:text-(--color-fg)')}
          >{o.label}</button>
        )
      })}
    </div>
  )
}

// ---- ProgressBar (ui/ProgressBar.tsx): skala selalu dari 0; isi digeser dengan transform, bukan width
export function Meter({ value, tone = 'neutral', label }: { value: number; tone?: Tone; label: string }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} className="h-1.5 w-full overflow-hidden rounded-full bg-(--color-surface-2)">
      <div className={cx('h-full w-full origin-left rounded-full transition-transform duration-(--motion-dur-base)', tone === 'neutral' ? 'bg-(--color-neutral)' : TONE_BG[tone])} style={{ transform: `scaleX(${v / 100})` }} />
    </div>
  )
}

// ---- EmptyState (ui/EmptyState.tsx)
export function EmptyState({ title, description, icon, action }: { title: string; description: string; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div role="status" className="flex flex-col items-start gap-2.5 rounded-card border border-(--color-border) bg-(--color-surface) p-5">
      {icon && <span aria-hidden="true" className="inline-flex text-(--color-muted)">{icon}</span>}
      <div className="text-title font-title text-(--color-fg)">{title}</div>
      <p className="max-w-[56ch] text-body text-(--color-muted)">{description}</p>
      {action}
    </div>
  )
}

// ---- Baris info kunci/nilai (Info perangkat)
export const InfoRow = ({ k, v, mono }: { k: string; v: ReactNode; mono?: boolean }) => (
  <div className="flex items-center justify-between gap-3 border-b border-(--color-border) py-2 last:border-b-0">
    <dt className="text-body text-(--color-muted)">{k}</dt>
    <dd className={cx('min-w-0 truncate text-right text-(--color-fg)', mono ? 'font-mono text-caption' : 'text-body')}>{v}</dd>
  </div>
)
