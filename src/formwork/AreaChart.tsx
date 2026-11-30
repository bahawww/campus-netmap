// Grafik garis/area bersama: sumbu Y mulai dari 0 (lie factor 1), mendukung celah null,
// 5 seri dengan warna token + pola garis wajib untuk seri >= 2, seri utama bergaris 2px dengan gradien
// area halus (hanya seri pertama), grid tipis, serta inspeksi keyboard, sentuh, dan pembaca layar.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { cx } from '../components/ui/cx'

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

const seriesColor = (tone: SeriesTone | undefined, index: number) =>
  tone ? TONE_VAR[tone] : SERIES_VAR[index % SERIES_VAR.length]

const seriesDash = (index: number) =>
  index === 0 ? undefined : EXTRA_DASH[(index - 1) % EXTRA_DASH.length]

function splitSegments(values: readonly (number | null)[]): Array<Array<{ i: number; v: number }>> {
  const segs: Array<Array<{ i: number; v: number }>> = []
  let cur: Array<{ i: number; v: number }> = []
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (v === null || Number.isNaN(v)) {
      if (cur.length) {
        segs.push(cur)
        cur = []
      }
    } else {
      cur.push({ i, v })
    }
  }
  if (cur.length) segs.push(cur)
  return segs
}

function lastNonNullIndex(values: readonly (number | null)[]): number {
  for (let i = values.length - 1; i >= 0; i--) {
    if (values[i] !== null && !Number.isNaN(values[i])) return i
  }
  return -1
}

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
}) {
  const tid = useId()
  const gradId = `fw-area-${tid.replace(/\W/g, '')}`
  const [hover, setHover] = useState<number | null>(null)
  const [focused, setFocused] = useState<number | null>(null)
  const pointRefs = useRef<(SVGGElement | null)[]>([])
  const svgRef = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(680)

  useEffect(() => {
    const el = svgRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(280, Math.round(entry.contentRect.width)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const nonNullVals = useMemo(
    () => series.flatMap((s) => s.values.filter((v): v is number => v !== null && !Number.isNaN(v))),
    [series],
  )
  const hasData = labels.length > 0 && nonNullVals.length > 0

  const [minY, maxY] = useMemo(() => {
    if (domain) return [domain[0], Math.max(domain[0] + 1e-6, domain[1])] as const
    const top = nonNullVals.length ? niceMax(Math.max(0, ...nonNullVals)) : 1
    return [0, top] as const
  }, [domain, nonNullVals])

  const ticks = useMemo(() => {
    if (minY === 0 && maxY === 100) return [0, 25, 50, 75, 100]
    return [0, 1, 2, 3].map((i) => minY + ((maxY - minY) * i) / 3)
  }, [minY, maxY])

  const compactLabels = width < 520

  const endEntries = useMemo(() => {
    return series
      .map((s, si) => {
        const idx = lastNonNullIndex(s.values)
        if (idx < 0) return null
        const v = s.values[idx]!
        const text = s.label ?? `${s.name} ${fmt(v)}${unit}`
        return { si, idx, v, text }
      })
      .filter((e): e is { si: number; idx: number; v: number; text: string } => e !== null)
  }, [series, fmt, unit])

  const maxTickChars = Math.max(2, ...ticks.map((t) => fmt(t).length))
  const padL = Math.max(36, maxTickChars * 7 + 12)
  const maxEndChars = endEntries.length ? Math.max(...endEntries.map((e) => e.text.length)) : 0
  const padR = compactLabels ? 12 : Math.min(144, Math.max(84, maxEndChars * 6.5 + 18))
  const padT = 12
  const padB = 24
  const cw = Math.max(80, width - padL - padR)
  const ch = Math.max(60, height - padT - padB)

  const x = (i: number) => padL + (labels.length <= 1 ? cw / 2 : (i / (labels.length - 1)) * cw)
  const y = (v: number) => {
    const ratio = (v - minY) / Math.max(1e-6, maxY - minY)
    return padT + ch - Math.max(0, Math.min(1, ratio)) * ch
  }
  const stride = Math.max(1, Math.ceil(labels.length / Math.max(4, Math.floor(cw / 52))))

  // Hindari tabrakan label ujung kanan untuk seluruh N seri (PLAN.md §3.3 / §5)
  const endYMap = useMemo(() => {
    const spanY = Math.max(1e-6, maxY - minY)
    const sorted = [...endEntries]
      .map((e) => {
        const ratio = (e.v - minY) / spanY
        const rawY = padT + ch - Math.max(0, Math.min(1, ratio)) * ch + 4
        return { si: e.si, rawY }
      })
      .sort((a, b) => a.rawY - b.rawY)
    const out = new Map<number, number>()
    let prev = padT + 6
    for (const item of sorted) {
      const placed = Math.max(prev, Math.min(padT + ch, item.rawY))
      out.set(item.si, placed)
      prev = placed + 14
    }
    return out
  }, [endEntries, ch, minY, maxY])

  const activeIndex = focused ?? hover
  const fallbackIndex = Math.max(0, labels.length - 1)
  const summaryAt = activeIndex ?? fallbackIndex

  const formatReadout = (idx: number) => {
    if (!labels.length) return emptyText
    const parts = series.map((s) => {
      const v = s.values[idx]
      return v === null || v === undefined || Number.isNaN(v) ? `${s.name} tanpa data` : `${s.name} ${fmt(v)}${unit}`
    })
    return `${labels[idx]}: ${parts.join(', ')}`
  }

  const onSvgPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!labels.length) return
    const rect = e.currentTarget.getBoundingClientRect()
    if (!rect.width) return
    const svgX = ((e.clientX - rect.left) / rect.width) * width
    if (svgX < padL || svgX > padL + cw) {
      setHover(null)
      return
    }
    const idx = labels.length <= 1 ? 0 : Math.round(((svgX - padL) / cw) * (labels.length - 1))
    setHover(Math.max(0, Math.min(labels.length - 1, idx)))
  }

  const onPointKeyDown = (e: KeyboardEvent<SVGGElement>, i: number) => {
    let next = -1
    if (e.key === 'ArrowRight') next = Math.min(labels.length - 1, i + 1)
    else if (e.key === 'ArrowLeft') next = Math.max(0, i - 1)
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = labels.length - 1
    if (next < 0) return
    e.preventDefault()
    setFocused(next)
    pointRefs.current[next]?.focus()
  }

  const slotW = labels.length <= 1 ? cw : cw / (labels.length - 1)
  const markerInBounds = marker && marker.index >= 0 && marker.index < labels.length
  const markerLeftSide = markerInBounds ? x(marker.index) < padL + 96 : false

  return (
    <figure className="m-0 flex flex-col gap-1.5">
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          height={height}
          role="group"
          aria-labelledby={tid}
          className="block touch-pan-y overflow-visible text-micro select-none"
          onPointerMove={onSvgPointerMove}
          onPointerLeave={() => setHover(null)}
        >
          <title id={tid}>{`${title}. ${formatReadout(summaryAt)}`}</title>
          {/* Satu gradien sebidang plot (userSpaceOnUse) agar tiap segmen bercelah memudar sama, bukan penuh per segmen. */}
          <defs>
            <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={padT} y2={padT + ch}>
              <stop offset="0" stopColor={seriesColor(series[0]?.tone, 0)} stopOpacity={0.22} />
              <stop offset="1" stopColor={seriesColor(series[0]?.tone, 0)} stopOpacity={0} />
            </linearGradient>
          </defs>

          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke={i === 0 ? 'var(--color-border)' : 'var(--color-surface-2)'} strokeWidth="1" />
              <text x={padL - 8} y={y(t) + 4} textAnchor="end" fill="var(--color-subtle)" className="tabular-nums">
                {fmt(t)}
              </text>
            </g>
          ))}

          {markerInBounds && marker && (
            <g>
              <line
                x1={x(marker.index)}
                x2={x(marker.index)}
                y1={padT}
                y2={padT + ch}
                stroke="var(--color-error)"
                strokeDasharray="2 2"
                strokeWidth="1"
              />
              <text
                x={markerLeftSide ? x(marker.index) + 4 : x(marker.index) - 4}
                y={padT + 9}
                textAnchor={markerLeftSide ? 'start' : 'end'}
                fill="var(--color-error)"
              >
                {marker.label}
              </text>
            </g>
          )}

          {series.map((s, si) => {
            const color = seriesColor(s.tone, si)
            const dash = seriesDash(si)
            const segs = splitSegments(s.values)
            const lastIdx = lastNonNullIndex(s.values)
            const endText = s.label ?? (lastIdx >= 0 ? `${s.name} ${fmt(s.values[lastIdx]!)}${unit}` : '')
            const endY = endYMap.get(si)
            const inspectVal = activeIndex !== null ? s.values[activeIndex] : null

            return (
              <g key={s.name}>
                {segs.map((seg, k) => {
                  const pts = seg.map((p) => `${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`)
                  if (seg.length === 1) {
                    return <circle key={k} cx={x(seg[0].i)} cy={y(seg[0].v)} r="2.2" fill={color} />
                  }
                  const baseLineY = y(minY)
                  return (
                    <g key={k}>
                      {si === 0 && (
                        <path
                          d={`M ${x(seg[0].i).toFixed(1)},${baseLineY.toFixed(1)} L ${pts.join(' L ')} L ${x(seg[seg.length - 1].i).toFixed(1)},${baseLineY.toFixed(1)} Z`}
                          fill={`url(#${gradId})`}
                        />
                      )}
                      <polyline
                        fill="none"
                        stroke={color}
                        strokeWidth={si === 0 ? 2 : 1.5}
                        strokeDasharray={dash}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        points={pts.join(' ')}
                      />
                    </g>
                  )
                })}

                {lastIdx >= 0 && (
                  <>
                    <circle
                      cx={x(lastIdx)}
                      cy={y(s.values[lastIdx]!)}
                      r="3"
                      fill="var(--color-bg)"
                      stroke={color}
                      strokeWidth="1.5"
                    />
                    {!compactLabels && endY !== undefined && endText && (
                      <text x={x(lastIdx) + 8} y={endY} fill="var(--color-fg)" className="tabular-nums">
                        {endText}
                      </text>
                    )}
                  </>
                )}

                {activeIndex !== null && inspectVal !== null && inspectVal !== undefined && !Number.isNaN(inspectVal) && (
                  <g>
                    {focused === activeIndex && (
                      <circle
                        cx={x(activeIndex)}
                        cy={y(inspectVal)}
                        r="5.5"
                        fill="none"
                        stroke="var(--color-accent)"
                        strokeWidth="1.5"
                      />
                    )}
                    <circle cx={x(activeIndex)} cy={y(inspectVal)} r="3.2" fill={color} />
                  </g>
                )}
              </g>
            )
          })}

          {activeIndex !== null && (
            <line
              x1={x(activeIndex)}
              x2={x(activeIndex)}
              y1={padT}
              y2={padT + ch}
              stroke="var(--color-border-strong)"
              strokeDasharray="3 3"
            />
          )}

          {labels.map((l, i) => (
            <g
              key={i}
              ref={(el) => { pointRefs.current[i] = el }}
              tabIndex={i === (focused ?? 0) ? 0 : -1}
              role="button"
              aria-label={`Periksa ${formatReadout(i)}`}
              className="cursor-crosshair focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setFocused(i)}
              onBlur={() => setFocused(null)}
              onKeyDown={(e) => onPointKeyDown(e, i)}
            >
              <rect
                x={i === 0 ? padL : x(i) - slotW / 2}
                y={padT}
                width={labels.length > 1 && (i === 0 || i === labels.length - 1) ? slotW / 2 : slotW}
                height={ch + padB}
                fill="transparent"
              />
              {(i % stride === 0 || i === labels.length - 1) && (
                <text
                  x={x(i)}
                  y={height - 6}
                  textAnchor="middle"
                  fill={i === activeIndex ? 'var(--color-fg)' : 'var(--color-muted)'}
                  className="tabular-nums"
                >
                  {l}
                </text>
              )}
            </g>
          ))}
        </svg>

        {!hasData && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-caption text-(--color-subtle)">
            {emptyText}
          </p>
        )}
      </div>

      <figcaption
        aria-live="polite"
        className={cx(
          'min-h-4 text-caption text-(--color-muted) tabular-nums transition-opacity duration-(--motion-dur-fast) motion-reduce:transition-none',
          activeIndex === null && !compactLabels && 'opacity-0',
        )}
      >
        {activeIndex !== null
          ? formatReadout(activeIndex)
          : hasData
            ? formatReadout(fallbackIndex)
            : emptyText}
      </figcaption>
    </figure>
  )
}
