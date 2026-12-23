// Grafik garis/area bersama pakai Recharts: sumbu Y mulai dari 0 (lie factor 1), mendukung celah null,
// 5 seri dengan warna token + pola garis wajib untuk seri >= 2, seri utama bergaris 1.5px dengan gradien
// area halus (hanya seri pertama), grid tipis, tooltip hover dan navigasi keyboard (accessibilityLayer).
import { useId, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type MouseHandlerDataParam, type TooltipContentProps } from 'recharts'
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent'
import { ChevronLeft, ChevronRight, Minus, Plus, UndoLeftRound } from '../icons'
import { IconButton } from '../ui'
import { cn } from '../ui/cn'
import { clampWindow, MIN_POINTS, stepWindow, type ZoomWindow } from './chartZoom'
import { pointLabel, timeTicks } from './chartTime'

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
  times,
  labels: textLabels = [],
  series,
  height = 200,
  unit = '',
  domain,
  marker,
  emptyText = 'Belum ada data.',
  fmt = (v) => String(Math.round(v * 10) / 10),
  fill = false,
  zoomable = false,
}: {
  title: string
  times?: readonly number[] // awal tiap titik (ms); label sumbu dan tooltip diturunkan dari sini
  labels?: readonly string[] // label siap pakai bila waktu tiap titik tidak diketahui
  series: readonly Series[]
  height?: number
  unit?: string
  domain?: readonly [number, number]
  marker?: { index: number; label: string }
  emptyText?: string
  fmt?: (v: number) => string
  fill?: boolean // tinggi tumbuh mengikuti wadah flex kolom (minimal `height`)
  zoomable?: boolean // seret mendatar di grafik untuk memperbesar rentang itu, plus tombol zoom, geser, dan atur ulang
}) {
  const gradId = `fw-area-${useId().replace(/\W/g, '')}`
  const labels = times ? times.map((t) => pointLabel(t, times)) : textLabels
  const count = labels.length
  const [zoom, setZoom] = useState<ZoomWindow | null>(null)
  const [drag, setDrag] = useState<ZoomWindow | null>(null)
  const win = clampWindow(zoom ?? [0, count - 1], count)
  const [from, to] = win
  const zoomed = to - from + 1 < count
  // Sumbu X memakai indeks titik, bukan teks jam: jam yang sama bisa muncul dua kali dalam jendela 24 jam
  const data = labels.slice(from, to + 1).map((_, k) => Object.fromEntries([['i', from + k], ...series.map((s, si) => [`s${si}`, isNum(s.values[from + k]) ? s.values[from + k] : null])]))
  // Label penanda di sisi garis yang lebih lapang, dan di seberang (atas/bawah) garis data pada sepertiga lebar yang ditempatinya
  const markerPos = (i: number) => {
    const right = i - from < (to - from) / 2, w = Math.ceil((to - from) / 3)
    const near = (series[0]?.values.slice(right ? i : Math.max(from, i - w), right ? i + w : i + 1) ?? []).filter(isNum)
    const low = near.length > 0 && near.reduce((s, v) => s + v, 0) / near.length > (yDomain[0] + yDomain[1]) / 2
    return `inside${low ? 'Bottom' : 'Top'}${right ? 'Left' : 'Right'}` as const
  }
  const xTicks = times ? timeTicks(times, from, to) : labels.slice(from, to + 1).map((label, k) => ({ at: from + k, label }))
  const all = series.flatMap((s) => s.values.slice(from, to + 1).filter(isNum))
  const hasData = count > 0 && series.some((s) => s.values.some(isNum))
  const yDomain: [number, number] = domain ? [domain[0], Math.max(domain[0] + 1e-6, domain[1])] : [0, niceMax(Math.max(0, ...all))]
  const ticks = yDomain[0] === 0 && yDomain[1] === 100 ? [0, 50, 100] : [0, 1, 2].map((i) => yDomain[0] + ((yDomain[1] - yDomain[0]) * i) / 2)
  // Langkah sumbu bulat: tanpa desimal ('20', bukan '20,0'), sama dengan sumbu ketersediaan
  const wholeTicks = ticks.every((v) => Number.isInteger(v))
  const readout = (i: number) => `${labels[i]}: ${series.map((s) => (isNum(s.values[i]) ? `${s.name} ${fmt(s.values[i]!)}${unit}` : `${s.name} tanpa data`)).join(', ')}`

  const indexOf = (e: MouseHandlerDataParam) => {
    const k = e.activeTooltipIndex === undefined || e.activeTooltipIndex === null ? NaN : Number(e.activeTooltipIndex)
    return Number.isInteger(k) ? from + k : null
  }
  const endDrag = () => {
    if (drag && drag[0] !== drag[1]) setZoom(clampWindow([Math.min(...drag), Math.max(...drag)], count))
    setDrag(null)
  }
  const canZoom = zoomable && hasData && count > MIN_POINTS
  const dragProps = canZoom ? {
    onMouseDown: (e: MouseHandlerDataParam) => { const i = indexOf(e); if (i !== null) setDrag([i, i]) },
    onMouseMove: (e: MouseHandlerDataParam) => { const i = indexOf(e); if (drag && i !== null && i !== drag[1]) setDrag([drag[0], i]) },
    onMouseUp: endDrag,
    onMouseLeave: endDrag,
  } : undefined
  const step = (s: 'in' | 'out' | 'left' | 'right') => setZoom(stepWindow(win, count, s))
  const tools = [
    { label: 'Geser ke kiri', Icon: ChevronLeft, off: from === 0, run: () => step('left') },
    { label: 'Geser ke kanan', Icon: ChevronRight, off: to >= count - 1, run: () => step('right') },
    { label: 'Perkecil', Icon: Minus, off: !zoomed, run: () => step('out') },
    { label: 'Perbesar', Icon: Plus, off: to - from + 1 <= MIN_POINTS, run: () => step('in') },
    { label: 'Atur ulang zoom', Icon: UndoLeftRound, off: !zoomed, run: () => setZoom(null) },
  ]

  const Tip = ({ active, label, payload }: TooltipContentProps<ValueType, NameType>) => {
    if (!active || !payload?.length) return null
    return (
      <div className="rounded-card border border-line bg-canvas px-3 py-2 text-fg shadow-popover text-caption">
        <div className="mb-1 tabular-nums font-emphasis">{labels[Number(label)]}</div>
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
      {(hasData || zoomable) && (
        <div className={cn('text-caption flex flex-wrap items-center gap-x-4 gap-y-1 text-fg-muted', !zoomable && 'justify-end')}>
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
          {zoomable && (
            <span role="group" aria-label={`Zoom ${title}`} className="-mr-2 ml-auto inline-flex max-sm:w-full max-sm:justify-end">
              {tools.map(({ label, Icon, off, run }) => (
                <IconButton key={label} label={label} variant="ghost" size="sm" isDisabled={!canZoom || off} icon={<Icon aria-hidden="true" size={16} className="shrink-0" />} onClick={run} />
              ))}
            </span>
          )}
        </div>
      )}
      <div className={cn('relative', canZoom && 'cursor-crosshair select-none', fill && 'grow')} style={fill ? { minHeight: height } : undefined}>
        <div className={cn(fill && 'absolute inset-0')}>
        <ResponsiveContainer width="100%" height={fill ? '100%' : height}>
          {/* key: pasang ulang saat jendela zoom berubah, supaya tooltip dan titik hover tidak tertinggal di posisi lama */}
          <ComposedChart key={`${from}-${to}`} data={data} margin={{ top: 12, right: 8, left: 0, bottom: 0 }} accessibilityLayer {...dragProps}>
            <defs>
              <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={seriesColor(series[0]?.tone, 0)} stopOpacity={0.14} />
                <stop offset="1" stopColor={seriesColor(series[0]?.tone, 0)} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--color-line)" strokeOpacity={0.45} />
            <XAxis dataKey="i" ticks={xTicks.map((x) => x.at)} interval="equidistantPreserveStart" tickFormatter={(i: number) => xTicks.find((x) => x.at === i)?.label ?? ''} tickLine={false} axisLine={false} tick={tick} tickMargin={6} minTickGap={12} />
            <YAxis tickLine={false} axisLine={false} tick={tick} tickMargin={4} domain={yDomain} ticks={ticks} tickFormatter={(v: number) => (wholeTicks ? v.toLocaleString('id-ID', { maximumFractionDigits: 0 }) : fmt(v))} width={44} allowDataOverflow />
            {hasData && <Tooltip content={Tip} cursor={{ stroke: 'var(--color-line-strong)', strokeWidth: 1, strokeOpacity: 0.6 }} />}
            {drag && drag[0] !== drag[1] && <ReferenceArea x1={Math.min(...drag)} x2={Math.max(...drag)} fill="var(--color-fg)" fillOpacity={0.12} />}
            {marker && marker.index >= from && marker.index <= to && (
              <ReferenceLine x={marker.index} stroke="var(--color-status-danger)" strokeDasharray="2 2" label={{ value: marker.label, position: markerPos(marker.index), fill: 'var(--color-status-danger)', fontSize: 'var(--text-caption)' }} />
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
      <figcaption className="sr-only">{hasData ? readout(count - 1) : emptyText}</figcaption>
      {canZoom && <span className="sr-only" aria-live="polite">{zoomed ? `Menampilkan ${labels[from]} sampai ${labels[to]}` : ''}</span>}
    </figure>
  )
}
