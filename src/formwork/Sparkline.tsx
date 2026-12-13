// Sparkline memakai recharts. Sengaja di modul sendiri agar ui.tsx (ikut entry) tidak menarik recharts.
import * as stylex from '@stylexjs/stylex'
import { Line, LineChart, YAxis } from 'recharts'
import type { Tone } from './styles'

const styles = stylex.create({ root: { display: 'inline-block', flexShrink: 0 } })

export function Sparkline({ values, label, tone = 'neutral', width = 72, height = 28 }: { values: readonly number[]; label: string; tone?: Tone | 'chart-1'; width?: number; height?: number }) {
  if (values.length < 2) return null
  const stroke = tone === 'neutral' ? 'var(--color-fg)' : `var(--color-${tone})`
  return (
    <span role="img" aria-label={label} {...stylex.props(styles.root)} style={{ width, height }}>
      <LineChart accessibilityLayer={false} width={width} height={height} data={values.map((v) => ({ v }))} margin={{ top: 3, right: 3, bottom: 3, left: 3 }}>
        <YAxis hide domain={['dataMin', 'dataMax']} />
        <Line dataKey="v" type="linear" stroke={stroke} strokeOpacity={0.75} strokeWidth={1.5} dot={false} isAnimationActive={false} />
      </LineChart>
    </span>
  )
}
