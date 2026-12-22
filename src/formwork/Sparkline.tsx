// Sparkline sebagai SVG polos: tanpa recharts (~100 KB gzip), jadi halaman yang hanya butuh garis kecil tidak mengunduhnya.
import type { Tone } from './styles'

export function Sparkline({ values, label, tone = 'neutral', width = 72, height = 28 }: { values: readonly number[]; label: string; tone?: Tone | 'chart-1'; width?: number; height?: number }) {
  if (values.length < 2) return null
  const stroke = tone === 'neutral' ? 'var(--color-fg)' : `var(--color-${tone})`
  const min = Math.min(...values), span = Math.max(...values) - min
  const x = (i: number) => 3 + (i * (width - 6)) / (values.length - 1)
  const y = (v: number) => (span ? height - 3 - ((v - min) / span) * (height - 6) : height / 2)
  return (
    <span role="img" aria-label={label} className="inline-block shrink-0" style={{ width, height }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke={stroke} strokeOpacity={0.75} strokeWidth={1.5} strokeLinejoin="round" />
      </svg>
    </span>
  )
}
