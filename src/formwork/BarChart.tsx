// Batang bertumpuk sederhana (Formwork graphs: sumbu Y dari 0, garis rambut (hanya garis dasar tegas), label langsung). Dua seri: kritis dan peringatan.
import { useId } from 'react'

export function StackedBars({ title, labels, a, b, aName, bName, height = 180 }: { title: string; labels: string[]; a: number[]; b: number[]; aName: string; bName: string; height?: number }) {
  const tid = useId()
  const w = 560, padL = 26, padB = 22, padT = 8, ch = height - padT - padB, cw = w - padL - 8
  const max = Math.max(1, ...a.map((v, i) => v + b[i]))
  const top = Math.ceil(max / 2) * 2
  const y = (v: number) => padT + ch - (v / top) * ch
  const slot = cw / labels.length, bw = Math.min(36, slot * 0.55)
  return (
    <svg viewBox={`0 0 ${w} ${height}`} width="100%" role="img" aria-labelledby={tid} className="block text-micro">
      <title id={tid}>{`${title}: ${labels.map((l, i) => `${l} ${aName} ${a[i]}, ${bName} ${b[i]}`).join('; ')}`}</title>
      {[0, top / 2, top].map((t) => (
        <g key={t}>
          <line x1={padL} x2={w - 8} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--color-border)' : 'var(--color-surface-2)'} />
          <text x={padL - 6} y={y(t) + 4} textAnchor="end" fill="var(--color-subtle)" className="tabular-nums">{t}</text>
        </g>
      ))}
      {labels.map((l, i) => {
        const x = padL + slot * i + (slot - bw) / 2
        return (
          <g key={i}>
            {b[i] > 0 && <rect x={x} y={y(b[i])} width={bw} height={ch + padT - y(b[i])} rx="2" fill="var(--color-warning)" />}
            {a[i] > 0 && <rect x={x} y={y(a[i] + b[i])} width={bw} height={y(b[i]) - y(a[i] + b[i])} rx="2" fill="var(--color-error)" />}
            {a[i] + b[i] > 0 && <text x={x + bw / 2} y={y(a[i] + b[i]) - 4} textAnchor="middle" fill="var(--color-fg)" className="tabular-nums">{a[i] + b[i]}</text>}
            <text x={x + bw / 2} y={height - 6} textAnchor="middle" fill="var(--color-muted)">{l}</text>
          </g>
        )
      })}
    </svg>
  )
}
