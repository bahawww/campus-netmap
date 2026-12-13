import { MAP } from '../mapPalette'
import { COLOR_MODES, legendFor, useColorMode, type ColorMode } from '../telemetry'
import { useTheme } from '../theme'
import * as stylex from '@stylexjs/stylex'
import { c, r } from '../styles/app.stylex'
import { t, withClass } from '../styles/ui'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'

const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: '0.25rem' },
  modeRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.375rem' },
  muted: { color: c.muted },
  legend: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: '0.625rem', rowGap: '0.25rem', color: c.muted },
  grad: { display: 'inline-flex', alignItems: 'center', gap: '0.375rem', fontVariantNumeric: 'tabular-nums' },
  bar: { display: 'inline-block', height: '0.5rem', width: '4rem', borderRadius: r.chip },
  item: { display: 'inline-flex', alignItems: 'center', gap: '0.25rem' },
  dot: { display: 'inline-block', width: '0.625rem', height: '0.625rem', flexShrink: 0, borderRadius: r.pill },
})

// Pemilih mode warna-per-properti (Status / Utilisasi / Latensi / Jenis) + legenda ringkas.
// Dipakai bersama di panel kontrol 3D (Twin3dControls) dan panel Lapisan peta 2D (Insights).
export function TelemetryControls({
  compact = false,
  className,
  xstyle,
}: {
  compact?: boolean
  className?: string
  xstyle?: stylex.StyleXStyles
}) {
  const mode = useColorMode((s) => s.mode)
  const setMode = useColorMode((s) => s.setMode)
  const dark = useTheme((s) => s.dark)
  const pal = dark ? MAP.dark : MAP.light
  const legend = legendFor(mode, pal)

  return (
    <div {...withClass(className, stylex.props(styles.root, xstyle))} data-testid="telemetry-controls">
      <div {...stylex.props(styles.modeRow)}>
        {!compact && <span {...stylex.props(t.micro, styles.muted)}>Warna</span>}
        <SegmentedControl size="sm" label="Mode warna telemetri" value={mode} onChange={(v) => setMode(v as ColorMode)}>
          {COLOR_MODES.map((m) => <SegmentedControlItem key={m.value} value={m.value} label={m.label} />)}
        </SegmentedControl>
      </div>
      <div
        {...stylex.props(t.micro, styles.legend)}
        aria-label="Legenda warna telemetri"
      >
        {legend.gradient && (
          <span {...stylex.props(styles.grad)}>
            <span>{legend.gradient.minLabel}</span>
            <span
              aria-hidden="true"
              {...stylex.props(styles.bar)}
              style={{
                background: `linear-gradient(90deg, ${legend.gradient.from} 0%, ${legend.gradient.mid} 50%, ${legend.gradient.to} 100%)`,
              }}
            />
            <span>{legend.gradient.maxLabel}</span>
          </span>
        )}
        {legend.items.map((item) => (
          <span key={item.label} {...stylex.props(styles.item)}>
            <i
              aria-hidden="true"
              {...stylex.props(styles.dot)}
              style={{ background: item.color }}
            />
            <span>{item.label}</span>
          </span>
        ))}
      </div>
    </div>
  )
}
