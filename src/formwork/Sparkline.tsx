// Komponen Formwork yang memakai Recharts. Dipisah dari ui.tsx supaya halaman tanpa grafik tidak ikut memuat chunk charts.
import { Line, LineChart, YAxis } from 'recharts'
import { cx } from '../components/ui/cx'
import { Delta, type DeltaTone } from './ui'
import type { Tone } from './styles'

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

// ---- StatStrip: KPI tanpa kartu, dipisah garis tipis (ui/StatStrip.tsx)
export interface Stat { id: string; label: string; value: string; delta?: string; tone?: DeltaTone; note?: string; spark?: readonly number[] }
export function StatStrip({ items, label }: { items: readonly Stat[]; label: string }) {
  return (
    <section aria-label={label} className="grid grid-cols-2 border-y border-(--color-border) bg-(--color-bg) lg:grid-cols-4">
      {items.map((s, i) => {
        return (
          <div key={s.id} className={cx('flex min-w-0 items-start justify-between gap-3 border-(--color-border) p-4', i % 2 === 0 && 'border-r', i < 2 && 'max-lg:border-b', i === 1 && 'lg:border-r', i === 3 && 'lg:border-r-0')}>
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
