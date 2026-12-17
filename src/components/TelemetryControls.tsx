import { MAP } from '../mapPalette'
import { COLOR_MODES, legendFor, useColorMode, type ColorMode } from '../telemetry'
import { useTheme } from '../theme'
import * as stylex from '@stylexjs/stylex'
import { withClass } from '../styles/ui'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'

const styles = stylex.create({
  // TODO(tw): call:arg:Identifier
  root: { display: 'flex', flexDirection: 'column', gap: '0.25rem' },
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
      <div className="flex flex-wrap items-center gap-1">
        {!compact && <span className="text-micro text-muted">Warna</span>}
        <SegmentedControl size="sm" label="Mode warna telemetri" value={mode} onChange={(v) => setMode(v as ColorMode)}>
          {COLOR_MODES.map((m) => <SegmentedControlItem key={m.value} value={m.value} label={m.label} />)}
        </SegmentedControl>
      </div>
      <div
        className="text-micro flex flex-wrap items-center gap-x-2 gap-y-1 text-muted"
        aria-label="Legenda warna telemetri"
      >
        {legend.gradient && (
          <span className="inline-flex items-center gap-1 tabular-nums">
            <span>{legend.gradient.minLabel}</span>
            <span
              aria-hidden="true"
              className="inline-block h-2 w-16 rounded-chip"
              style={{
                background: `linear-gradient(90deg, ${legend.gradient.from} 0%, ${legend.gradient.mid} 50%, ${legend.gradient.to} 100%)`,
              }}
            />
            <span>{legend.gradient.maxLabel}</span>
          </span>
        )}
        {legend.items.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1">
            <i
              aria-hidden="true"
              className="inline-block w-2 h-2 shrink-0 rounded-pill"
              style={{ background: item.color }}
            />
            <span>{item.label}</span>
          </span>
        ))}
      </div>
    </div>
  )
}
