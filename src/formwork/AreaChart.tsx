// Grafik garis/area bersama pakai Recharts: sumbu Y mulai dari 0 (lie factor 1), mendukung celah null,
// 5 seri dengan warna token + pola garis wajib untuk seri >= 2, seri utama bergaris 1.5px dengan gradien
// area halus (hanya seri pertama), grid tipis, tooltip hover dan navigasi keyboard (accessibilityLayer).
import { useId } from 'react'
import * as stylex from '@stylexjs/stylex'
import { c, r } from '../styles/app.stylex'
import { fw, t, u } from '../styles/ui'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent'

const styles = stylex.create({
  tip: { borderRadius: r.card, borderWidth: 1, borderStyle: 'solid', borderColor: c.border, backgroundColor: c.bg, paddingInline: '0.75rem', paddingBlock: '0.5rem', color: c.fg, boxShadow: r.float },
  tipTitle: { marginBottom: '0.25rem', fontVariantNumeric: 'tabular-nums' },
  tipRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', color: c.muted },
  keyItem: { display: 'inline-flex', alignItems: 'center', gap: '0.25rem' },
  swatch: { height: '0.125rem', width: '0.75rem', borderRadius: r.pill },
  tipVal: { fontVariantNumeric: 'tabular-nums', color: c.fg },
  fig: { margin: 0, display: 'flex', flexDirection: 'column', gap: '0.25rem' },
  legend: { display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', columnGap: '1rem', rowGap: '0.25rem', color: c.muted },
  legendItem: { display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontVariantNumeric: 'tabular-nums' },
  noShrink: { flexShrink: 0 },
  plot: { position: 'relative' },
  // fill: grafik mengisi sisa tinggi kartu yang diregangkan grid (tinggi = minimum); lapisan absolut supaya ukurannya tidak ikut mendorong kartu
  figFill: { flexGrow: 1 },
  plotFill: { flexGrow: 1 },
  abs: { position: 'absolute', inset: 0 },
  empty: { pointerEvents: 'none', position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: c.muted },
})

export type SeriesTone = 'accent' | 'chart-1' | 'chart-2' | 'chart-3' | 'chart-4' | 'chart-5' | 'neutral' | 'error'

export interface Series {
  name: string
  values: readonly (number | null)[]
  label?: string
  tone?: SeriesTone
}

const TONE_VAR: Record<SeriesTone, string> = {
  accent: 'var(--color-chart-1)',
  'chart-1': 'var(--color-chart-1)',
  'chart-2': 'var(--color-chart-2)',
  'chart-3': 'var(--color-chart-3)',
  'chart-4': 'var(--color-chart-4)',
  'chart-5': 'var(--color-chart-5)',
  neutral: 'var(--color-neutral)',
  error: 'var(--color-error)',
}

const SERIES_VAR = [
  'var(--color-chart-1)',
  'var(--color-chart-2)',
  'var(--color-chart-3)',
  'var(--color-chart-4)',
  'var(--color-chart-5)',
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
const tick = { fill: 'var(--color-muted)', fontSize: 'var(--text-micro)' }
const activeDot = { r: 3, strokeWidth: 1.5, stroke: 'var(--color-bg)' }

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
      <div {...stylex.props(styles.tip, t.caption)}>
        <div {...stylex.props(styles.tipTitle, fw.title)}>{label}</div>
        {series.map((s, si) => {
          const v = payload.find((p) => p.dataKey === `s${si}`)?.value
          return (
            <div key={s.name} {...stylex.props(styles.tipRow)}>
              <span {...stylex.props(styles.keyItem)}>
                <span aria-hidden="true" {...stylex.props(styles.swatch)} style={{ background: seriesColor(s.tone, si) }} />
                {s.name}
              </span>
              <b {...stylex.props(fw.title, styles.tipVal)}>{typeof v === 'number' ? `${fmt(v)}${unit}` : 'tanpa data'}</b>
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <figure {...stylex.props(styles.fig, fill && styles.figFill)} aria-label={title}>
      {/* Label ujung lama diganti legenda bernilai: identitas tidak hanya dari warna, nilai terakhir tetap terbaca. */}
      {hasData && (
        <div {...stylex.props(t.caption, styles.legend)}>
          {series.map((s, si) => {
            const v = lastNum(s.values)
            return (
              <span key={s.name} {...stylex.props(styles.legendItem)}>
                <svg aria-hidden="true" width="14" height="4" {...stylex.props(styles.noShrink)}>
                  <line x1="1" x2="13" y1="2" y2="2" stroke={seriesColor(s.tone, si)} strokeWidth="1.5" strokeDasharray={seriesDash(si)} strokeLinecap="round" />
                </svg>
                {s.label ?? (v === undefined ? s.name : `${s.name} ${fmt(v)}${unit}`)}
              </span>
            )
          })}
        </div>
      )}
      <div {...stylex.props(styles.plot, fill && styles.plotFill)} style={fill ? { minHeight: height } : undefined}>
        <div {...stylex.props(fill && styles.abs)}>
        <ResponsiveContainer width="100%" height={fill ? '100%' : height}>
          <ComposedChart data={data} margin={{ top: 12, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
            <defs>
              <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={seriesColor(series[0]?.tone, 0)} stopOpacity={0.14} />
                <stop offset="1" stopColor={seriesColor(series[0]?.tone, 0)} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--color-border)" strokeOpacity={0.45} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={tick} tickMargin={6} minTickGap={32} />
            <YAxis tickLine={false} axisLine={false} tick={tick} tickMargin={4} domain={yDomain} ticks={ticks} tickFormatter={(v: number) => (wholeTicks ? v.toLocaleString('id-ID', { maximumFractionDigits: 0 }) : fmt(v))} width={44} allowDataOverflow />
            {hasData && <Tooltip content={Tip} cursor={{ stroke: 'var(--color-border-strong)', strokeWidth: 1, strokeOpacity: 0.6 }} />}
            {marker && marker.index >= 0 && marker.index < labels.length && (
              <ReferenceLine x={labels[marker.index]} stroke="var(--color-error)" strokeDasharray="2 2" label={{ value: marker.label, position: 'insideTopRight', fill: 'var(--color-error)', fontSize: 'var(--text-micro)' }} />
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
          <p {...stylex.props(styles.empty, t.caption)}>{emptyText}</p>
        )}
      </div>
      <figcaption {...stylex.props(u.srOnly)}>{hasData ? readout(labels.length - 1) : emptyText}</figcaption>
    </figure>
  )
}
