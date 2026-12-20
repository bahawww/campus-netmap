// Grafik garis/area bersama pakai Recharts: sumbu Y mulai dari 0 (lie factor 1), mendukung celah null,
// 5 seri dengan warna token + pola garis wajib untuk seri >= 2, seri utama bergaris 1.5px dengan gradien
// area halus (hanya seri pertama), grid tipis, tooltip hover dan navigasi keyboard (accessibilityLayer).
import { useId } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent'
import { cn } from '../ui/cn'

export type SeriesTone = 'accent' | 'chart-1' | 'chart-2' | 'chart-3' | 'chart-4' | 'chart-5' | 'neutral' | 'error'

export interface Series {
  name: string
  values: readonly (number | null)[]
  label?: string
  tone?: SeriesTone
}

const TONE_VAR: Record<SeriesTone, string> = {
  accent: 'var(--color-series-primary)',
  'chart-1': 'var(--color-series-primary)',
  'chart-2': 'var(--color-series-warn)',
  'chart-3': 'var(--color-series-secondary)',
  'chart-4': 'var(--color-series-ok)',
  'chart-5': 'var(--color-series-tertiary)',
  neutral: 'var(--color-surface-subtle)',
  error: 'var(--color-status-danger)',
}

const SERIES_VAR = [
  'var(--color-series-primary)',
  'var(--color-series-warn)',
  'var(--color-series-secondary)',
  'var(--color-series-ok)',
  'var(--color-series-tertiary)',
] as const

// Pola garis wajib untuk seri >= 2 agar tetap terbaca pada deuteranopia (PLAN.md §3.3)
const EXTRA_DASH = ['4 2', '1 2', '6 2 2 2', '2 4'] as const

const niceMax = (v: number) => {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 3 ? 3 : n <= 5 ? 5 : 10) * p
}

const seriesColor = (tone: SeriesTone | undefined, index: number) => (tone ? TONE_VAR[tone] : SERIES_VAR[index % SERIES_VAR.length])
const seriesDash = (index: number) => (index === 0 ? undefined : EXTRA_DASH[(index - 1) % EXTRA_DASH.length])
const isNum = (v: number | null | undefined): v is number => v !== null && v !== undefined && !Number.isNaN(v)
const lastNum = (values: readonly (number | null)[]) => [...values].reverse().find(isNum)
const tick = { fill: 'var(--color-fg-muted)', fontSize: 'var(--text-caption)' }
const activeDot = { r: 3, strokeWidth: 1.5, stroke: 'var(--color-canvas)' }

export function AreaChart({
  title,
  labels,
  series,
  height = 200,
  unit = '',
  domain,
  marker,
  emptyText = 'Belum ada data.',
  fmt = (v) => String(Math.round(v * 10) / 10),
  fill = false,
}: {
  title: string
  labels: readonly string[]
  series: readonly Series[]
  height?: number
  unit?: string
  domain?: readonly [number, number]
  marker?: { index: number; label: string }
  emptyText?: string
  fmt?: (v: number) => string
  fill?: boolean // tinggi tumbuh mengikuti wadah flex kolom (minimal `height`)
}) {
  const gradId = `fw-area-${useId().replace(/\W/g, '')}`
  const data = labels.map((label, i) => Object.fromEntries([['label', label], ...series.map((s, si) => [`s${si}`, isNum(s.values[i]) ? s.values[i] : null])]))
  const all = series.flatMap((s) => s.values.filter(isNum))
  const hasData = labels.length > 0 && all.length > 0
  const yDomain: [number, number] = domain ? [domain[0], Math.max(domain[0] + 1e-6, domain[1])] : [0, niceMax(Math.max(0, ...all))]
  const ticks = yDomain[0] === 0 && yDomain[1] === 100 ? [0, 50, 100] : [0, 1, 2].map((i) => yDomain[0] + ((yDomain[1] - yDomain[0]) * i) / 2)
  // Langkah sumbu bulat: tanpa desimal ('20', bukan '20,0'), sama dengan sumbu ketersediaan
  const wholeTicks = ticks.every((v) => Number.isInteger(v))
  const readout = (i: number) => `${labels[i]}: ${series.map((s) => (isNum(s.values[i]) ? `${s.name} ${fmt(s.values[i]!)}${unit}` : `${s.name} tanpa data`)).join(', ')}`

  const Tip = ({ active, label, payload }: TooltipContentProps<ValueType, NameType>) => {
    if (!active || !payload?.length) return null
    return (
      <div className="rounded-card border border-line bg-canvas px-3 py-2 text-fg shadow-popover text-caption">
        <div className="mb-1 tabular-nums font-emphasis">{label}</div>
        {series.map((s, si) => {
          const v = payload.find((p) => p.dataKey === `s${si}`)?.value
          return (
            <div key={s.name} className="flex items-center justify-between gap-4 text-fg-muted">
              <span className="inline-flex items-center gap-1">
                {/* Tinggi 2 px di luar kisi kelas: gaya sebaris (kebutuhan token: h-0.5) */}
                <span aria-hidden="true" className="w-3 rounded-pill" style={{ height: 2, background: seriesColor(s.tone, si) }} />
                {s.name}
              </span>
              <b className="font-emphasis tabular-nums text-fg">{typeof v === 'number' ? `${fmt(v)}${unit}` : 'tanpa data'}</b>
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <figure className={cn('m-0 flex flex-col gap-1', fill && 'grow')} aria-label={title}>
      {/* Label ujung lama diganti legenda bernilai: identitas tidak hanya dari warna, nilai terakhir tetap terbaca. */}
      {hasData && (
        <div className="text-caption flex flex-wrap justify-end gap-x-4 gap-y-1 text-fg-muted">
          {series.map((s, si) => {
            const v = lastNum(s.values)
            return (
              <span key={s.name} className="inline-flex items-center gap-1 tabular-nums">
                <svg aria-hidden="true" width="14" height="4" className="shrink-0">
                  <line x1="1" x2="13" y1="2" y2="2" stroke={seriesColor(s.tone, si)} strokeWidth="1.5" strokeDasharray={seriesDash(si)} strokeLinecap="round" />
                </svg>
                {s.label ?? (v === undefined ? s.name : `${s.name} ${fmt(v)}${unit}`)}
              </span>
            )
          })}
        </div>
      )}
      <div className={cn('relative', fill && 'grow')} style={fill ? { minHeight: height } : undefined}>
        <div className={cn(fill && 'absolute inset-0')}>
        <ResponsiveContainer width="100%" height={fill ? '100%' : height}>
          <ComposedChart data={data} margin={{ top: 12, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
            <defs>
              <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={seriesColor(series[0]?.tone, 0)} stopOpacity={0.14} />
                <stop offset="1" stopColor={seriesColor(series[0]?.tone, 0)} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--color-line)" strokeOpacity={0.45} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={tick} tickMargin={6} minTickGap={32} />
            <YAxis tickLine={false} axisLine={false} tick={tick} tickMargin={4} domain={yDomain} ticks={ticks} tickFormatter={(v: number) => (wholeTicks ? v.toLocaleString('id-ID', { maximumFractionDigits: 0 }) : fmt(v))} width={44} allowDataOverflow />
            {hasData && <Tooltip content={Tip} cursor={{ stroke: 'var(--color-line-strong)', strokeWidth: 1, strokeOpacity: 0.6 }} />}
            {marker && marker.index >= 0 && marker.index < labels.length && (
              <ReferenceLine x={labels[marker.index]} stroke="var(--color-status-danger)" strokeDasharray="2 2" label={{ value: marker.label, position: 'insideTopRight', fill: 'var(--color-status-danger)', fontSize: 'var(--text-caption)' }} />
            )}
            {series.map((s, si) =>
              si === 0 ? (
                <Area key={s.name} dataKey="s0" name={s.name} type="linear" stroke={seriesColor(s.tone, 0)} strokeWidth={1.5} fill={`url(#${gradId})`} dot={false} activeDot={activeDot} isAnimationActive={false} />
              ) : (
                <Line key={s.name} dataKey={`s${si}`} name={s.name} type="linear" stroke={seriesColor(s.tone, si)} strokeWidth={1.5} strokeDasharray={seriesDash(si)} dot={false} activeDot={activeDot} isAnimationActive={false} />
              ),
            )}
          </ComposedChart>
        </ResponsiveContainer>
        </div>
        {!hasData && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-fg-muted text-caption">{emptyText}</p>
        )}
      </div>
      <figcaption className="sr-only">{hasData ? readout(labels.length - 1) : emptyText}</figcaption>
    </figure>
  )
}
