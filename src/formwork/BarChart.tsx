// Batang bertumpuk dua seri (kritis di dasar, peringatan di atas) pakai Recharts. Sumbu Y dari 0, total di atas batang, tooltip saat hover.
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent'

type Row = { label: string; a: number; b: number; total: number }
const tick = { fill: 'var(--color-muted)', fontSize: 12 }

export function StackedBars({ title, labels, a, b, aName, bName, height = 180 }: { title: string; labels: string[]; a: number[]; b: number[]; aName: string; bName: string; height?: number }) {
  const data: Row[] = labels.map((label, i) => ({ label, a: a[i], b: b[i], total: a[i] + b[i] }))
  const Tip = ({ active, payload }: TooltipContentProps<ValueType, NameType>) => {
    const r = payload?.[0]?.payload as Row | undefined
    if (!active || !r) return null
    return (
      <div className="rounded-ctl border border-(--color-border) bg-(--color-bg) px-3 py-2 text-caption text-(--color-fg) shadow-sm">
        <div className="mb-1 font-title">{r.label}</div>
        {[[aName, r.a, 'critical'], [bName, r.b, 'warning']].map(([n, v, c]) => (
          <div key={n} className="flex items-center justify-between gap-4 text-(--color-muted)">
            <span className="inline-flex items-center gap-1.5 capitalize">
              <span aria-hidden="true" className="size-2 rounded-[2px]" style={{ background: `var(--color-chart-${c})` }} />
              {n}
            </span>
            <b className="font-title tabular-nums text-(--color-fg)">{v}</b>
          </div>
        ))}
      </div>
    )
  }
  return (
    <figure className="m-0" aria-label={`${title}: ${data.map((r) => `${r.label} ${aName} ${r.a}, ${bName} ${r.b}`).join('; ')}`}>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 18, right: 4, left: -24, bottom: 0 }} barCategoryGap="38%" accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="2 4" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={tick} />
          <YAxis tickLine={false} axisLine={false} tick={tick} allowDecimals={false} tickCount={4} width={40} />
          <Tooltip content={Tip} cursor={{ fill: 'var(--color-border)', opacity: 0.35 }} />
          {/* stroke warna permukaan = celah 2px antar segmen */}
          <Bar dataKey="a" stackId="s" fill="var(--color-chart-critical)" stroke="var(--color-surface)" strokeWidth={2} radius={[0, 0, 4, 4]} isAnimationActive={false} />
          <Bar dataKey="b" stackId="s" fill="var(--color-chart-warning)" stroke="var(--color-surface)" strokeWidth={2} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            <LabelList dataKey="total" position="top" fill="var(--color-muted)" fontSize={12} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </figure>
  )
}
