// Grafik garis/area, diadaptasi dari formwork-ui charts/AreaTrendSvg.tsx: sumbu Y mulai dari 0 (lie factor 1),
// garis rambut 1px, seri dibedakan warna + pola garis, label langsung di ujung kanan, titik bisa diperiksa dengan keyboard.
import { useEffect, useId, useRef, useState } from 'react'

export interface Series { name: string; values: readonly number[]; label?: string; tone?: 'accent' | 'chart-2' | 'neutral' | 'error' }
const STROKE = { accent: 'var(--color-chart-1)', 'chart-2': 'var(--color-chart-2)', neutral: 'var(--color-neutral)', error: 'var(--color-error)' }
const DASH = [undefined, '4 3', '2 3']

const niceMax = (v: number) => {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 3 ? 3 : n <= 5 ? 5 : 10) * p
}

export function AreaChart({ title, labels, series, height = 200, unit = '', marker, fmt = (v) => String(Math.round(v * 10) / 10) }: {
  title: string; labels: readonly string[]; series: readonly Series[]; height?: number; unit?: string
  marker?: { index: number; label: string } // garis vertikal (mis. "Terdeteksi 12:39")
  fmt?: (v: number) => string
}) {
  const tid = useId(), gid = useId()
  const [hover, setHover] = useState<number | null>(null)
  // viewBox selebar kontainer: teks sumbu tetap 11px di ponsel maupun desktop (tidak ikut diskalakan)
  const ref = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(680)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const padL = 30, padR = width < 480 ? 84 : 104, padT = 10, padB = 24
  const cw = width - padL - padR, ch = height - padT - padB
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)))
  const ticks = [0, 1, 2, 3].map((i) => (max * i) / 3)
  const x = (i: number) => padL + (labels.length <= 1 ? 0 : (i / (labels.length - 1)) * cw)
  const y = (v: number) => padT + ch - (v / max) * ch
  const stride = Math.max(1, Math.ceil(labels.length / Math.max(4, Math.floor(cw / 48))))
  const at = hover ?? labels.length - 1

  return (
    <figure className="m-0">
    {/* role="group" (bukan "img"): di dalamnya ada titik interaktif role="button" untuk inspeksi keyboard */}
    <svg ref={ref} viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="group" aria-labelledby={tid} className="block overflow-visible text-micro">
      <title id={tid}>{`${title}: ${series.map((s) => `${s.name} ${fmt(s.values[at] ?? 0)}${unit} pada ${labels[at]}`).join(', ')}`}</title>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--color-chart-1)" stopOpacity={0.16} />
          <stop offset="100%" stopColor="var(--color-chart-1)" stopOpacity={0.04} />
        </linearGradient>
      </defs>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke="var(--color-border)" strokeWidth="1" />
          <text x={padL - 8} y={y(t) + 4} textAnchor="end" fill="var(--color-subtle)" className="tabular-nums">{fmt(t)}</text>
        </g>
      ))}
      {marker && (
        <g>
          <line x1={x(marker.index)} x2={x(marker.index)} y1={padT} y2={padT + ch} stroke="var(--color-error)" strokeDasharray="2 2" strokeWidth="1" />
          <text x={x(marker.index) - 4} y={padT + 8} textAnchor="end" fill="var(--color-error)">{marker.label}</text>
        </g>
      )}
      {series.map((s, si) => {
        const color = STROKE[s.tone ?? (si === 0 ? 'accent' : 'chart-2')]
        const pts = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`)
        const last = s.values.length - 1
        return (
          <g key={s.name}>
            {si === 0 && pts.length > 1 && <path d={`M ${x(0)},${y(0)} L ${pts.join(' L ')} L ${x(last)},${y(0)} Z`} fill={`url(#${gid})`} />}
            <polyline fill="none" stroke={color} strokeWidth="1.5" strokeDasharray={DASH[si % DASH.length]} strokeLinejoin="round" strokeLinecap="round" points={pts.join(' ')} />
            <circle cx={x(last)} cy={y(s.values[last] ?? 0)} r="3" fill="var(--color-bg)" stroke={color} strokeWidth="1.2" />
            <text x={x(last) + 8} y={y(s.values[last] ?? 0) + 4 + (si && Math.abs(y(s.values[last] ?? 0) - y(series[0].values[last] ?? 0)) < 14 ? 14 : 0)} fill="var(--color-fg)" className="tabular-nums">{s.label ?? `${s.name} ${fmt(s.values[last] ?? 0)}${unit}`}</text>
            {hover !== null && <circle cx={x(hover)} cy={y(s.values[hover] ?? 0)} r="3" fill={color} />}
          </g>
        )
      })}
      {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ch} stroke="var(--color-border-strong)" strokeDasharray="3 3" />}
      {labels.map((l, i) => (
        <g key={i} tabIndex={0} role="button" aria-label={`Periksa ${l}`} className="cursor-crosshair outline-none"
          onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
          <rect x={x(i) - cw / Math.max(1, labels.length - 1) / 2} y={padT} width={cw / Math.max(1, labels.length - 1)} height={ch + padB} fill="transparent" />
          {(i % stride === 0 || i === labels.length - 1) && <text x={x(i)} y={height - 6} textAnchor="middle" fill={i === hover ? 'var(--color-fg)' : 'var(--color-muted)'} className="tabular-nums">{l}</text>}
        </g>
      ))}
    </svg>
    {/* Nilai titik yang diperiksa (hover/fokus), di luar grafik supaya tidak menimpa label */}
    <figcaption aria-live="polite" className="h-4 text-caption text-(--color-muted) tabular-nums">{hover !== null && `${labels[hover]}: ${series.map((s) => `${s.name} ${fmt(s.values[hover] ?? 0)}${unit}`).join(', ')}`}</figcaption>
    </figure>
  )
}
