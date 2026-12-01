// Komponen Formwork yang dipakai dashboard NetTwin.
// Primitif umum (Segmented, EmptyState, Badge) disatukan di src/components/ui/ dan diekspor ulang dari sini agar tidak ada implementasi ganda.
import { Line, LineChart, YAxis } from 'recharts'
import { useId, type CSSProperties, type ReactNode } from 'react'
import { TrendingDown, TrendingUp } from '../icons'
import { cx } from '../components/ui/cx'
import { Badge } from '../components/ui/Badge'
import { TONE_BG, type Tone } from './styles'

export { Segmented } from '../components/ui/Segmented'
export { EmptyState } from '../components/ui/EmptyState'

// ---- Kartu bento: kepala opsional (judul, subjudul, meta), isi, kaki opsional
// outline = bergaris (bawaan); plain = permukaan abu tanpa garis, dipisah ruang; float = melayang di atas konten (bayangan, tanpa garis).
const CARD_VARIANT = {
  outline: 'border border-(--color-border) bg-(--color-bg)',
  plain: 'bg-(--color-surface)',
  float: 'bg-(--color-bg) shadow-float',
} as const
export function Card({ title, subtitle, meta, children, footer, className, id, variant = 'outline' }: {
  title?: ReactNode; subtitle?: ReactNode; meta?: ReactNode; children: ReactNode; footer?: ReactNode; className?: string; id?: string; variant?: keyof typeof CARD_VARIANT
}) {
  const hid = useId()
  return (
    <section id={id} aria-labelledby={title ? hid : undefined} className={cx('flex min-w-0 flex-col gap-4 rounded-card p-5 sm:p-6', CARD_VARIANT[variant], className)}>
      {(title || subtitle || meta) && (
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          {(title || subtitle) && (
            <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
              {title && <h2 id={hid} className="truncate text-title font-title text-(--color-fg)">{title}</h2>}
              {subtitle && <p className="text-body text-(--color-muted)">{subtitle}</p>}
            </div>
          )}
          {meta && <div className="flex shrink-0 items-center gap-2 text-caption text-(--color-muted)">{meta}</div>}
        </div>
      )}
      {children}
      {footer && <div className="mt-auto flex items-center justify-between gap-3 border-t border-(--color-border) pt-3 text-caption text-(--color-muted)">{footer}</div>}
    </section>
  )
}

// ---- Titik status + lencana (BadgeDot memakai primitif Badge)
export const Dot = ({ tone, square }: { tone: Tone; square?: boolean }) => <span aria-hidden="true" className={cx('inline-block size-2 shrink-0', square ? 'rounded-[2px]' : 'rounded-full', TONE_BG[tone])} />
export function BadgeDot({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return <Badge tone={tone} dot className={className}>{children}</Badge>
}

// ---- Sparkline (charts/Sparkline.tsx)
export function Sparkline({ values, label, tone = 'neutral', width = 72, height = 28 }: { values: readonly number[]; label: string; tone?: Tone | 'chart-1'; width?: number; height?: number }) {
  if (values.length < 2) return null
  const stroke = tone === 'neutral' ? 'var(--color-fg)' : `var(--color-${tone})`
  const last = values.length - 1
  return (
    <span role="img" aria-label={label} className="inline-block shrink-0" style={{ width, height }}>
      <LineChart width={width} height={height} data={values.map((v) => ({ v }))} margin={{ top: 3, right: 3, bottom: 3, left: 3 }}>
        <YAxis hide domain={['dataMin', 'dataMax']} />
        <Line dataKey="v" type="linear" stroke={stroke} strokeOpacity={0.7} strokeWidth={1.2} isAnimationActive={false}
          dot={(p: { index?: number; cx?: number; cy?: number }) => <circle key={p.index} cx={p.cx} cy={p.cy} r={p.index === last ? 2 : 0} fill={stroke} />} />
      </LineChart>
    </span>
  )
}

// ---- Delta KPI: panah + teks bernada (positif hijau, negatif merah)
type DeltaTone = 'positive' | 'negative' | 'neutral'
function Delta({ tone = 'neutral', children }: { tone?: DeltaTone; children: ReactNode }) {
  return (
    <div className={cx('inline-flex items-center gap-1 text-caption tabular-nums', tone === 'positive' ? 'text-(--color-success)' : tone === 'negative' ? 'text-(--color-error)' : 'text-(--color-muted)')}>
      {tone === 'positive' ? <TrendingUp aria-hidden className="size-3" /> : tone === 'negative' ? <TrendingDown aria-hidden className="size-3" /> : null}
      {children}
    </div>
  )
}

// ---- KpiTile: label kecil + angka Geist Mono; hero = angka dinding (--text-wall), bawaan = --text-value
// spark = garis tren dekoratif di bawah angka (aria-hidden: angkanya sudah ada sebagai teks)
export function KpiTile({ label, value, variant = 'default', delta, deltaTone, sub, spark, className, style }: {
  label: ReactNode; value: ReactNode; variant?: 'default' | 'hero'; delta?: ReactNode; deltaTone?: DeltaTone; sub?: ReactNode; spark?: ReactNode; className?: string; style?: CSSProperties
}) {
  const hero = variant === 'hero'
  return (
    <div style={style} className={cx('flex min-w-0 flex-col gap-1 rounded-frame bg-(--color-surface)', hero ? 'p-6' : 'p-5', className)}>
      <div className="truncate text-caption text-(--color-muted)">{label}</div>
      <div className={cx('font-mono font-figure text-(--color-fg) tabular-nums', hero ? 'text-wall' : 'text-value')}>{value}</div>
      {spark && <div aria-hidden="true">{spark}</div>}
      {delta && <Delta tone={deltaTone}>{delta}</Delta>}
      {sub && <div className="truncate text-caption text-(--color-subtle)">{sub}</div>}
    </div>
  )
}

// ---- StatStrip: KPI tanpa kartu, dipisah garis tipis (ui/StatStrip.tsx)
export interface Stat { id: string; label: string; value: string; delta?: string; tone?: DeltaTone; note?: string; spark?: readonly number[] }
export function StatStrip({ items, label }: { items: readonly Stat[]; label: string }) {
  return (
    <section aria-label={label} className="grid grid-cols-2 border-y border-(--color-border) bg-(--color-bg) lg:grid-cols-4">
      {items.map((s, i) => {
        return (
          <div key={s.id} className={cx('flex min-w-0 items-start justify-between gap-3 border-(--color-border) p-5', i % 2 === 0 && 'border-r', i < 2 && 'max-lg:border-b', i === 1 && 'lg:border-r', i === 3 && 'lg:border-r-0')}>
            <div className="flex min-w-0 flex-col gap-1">
              <div className="truncate text-caption text-(--color-muted)">{s.label}</div>
              <div className="font-mono text-value font-figure text-(--color-fg) tabular-nums">{s.value}</div>
              {s.delta && <Delta tone={s.tone}>{s.delta}</Delta>}
              {s.note && <div className="truncate text-caption text-(--color-subtle)">{s.note}</div>}
            </div>
            {s.spark && <span className="self-end max-sm:hidden"><Sparkline values={s.spark} label={`Tren ${s.label}`} /></span>}
          </div>
        )
      })}
    </section>
  )
}

// ---- ProgressBar (ui/ProgressBar.tsx): skala selalu dari 0; isi digeser dengan transform, bukan width
export function Meter({ value, tone = 'neutral', label }: { value: number; tone?: Tone; label: string }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} className="h-1.5 w-full overflow-hidden rounded-full bg-(--color-surface-2)">
      <div className={cx('h-full w-full origin-left rounded-full transition-transform duration-(--motion-dur-base) ease-(--motion-ease-out)', tone === 'neutral' ? 'bg-(--color-neutral)' : TONE_BG[tone])} style={{ transform: `scaleX(${v / 100})` }} />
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
