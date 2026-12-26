import { MAP } from '../mapPalette'
import { COLOR_MODES, legendFor, useColorMode, type ColorMode } from '../telemetry'
import { useTheme } from '../theme'
import { cn } from '../ui/cn'
import { SegmentedControl, SegmentedControlItem } from '../ui'

// Pemilih mode warna-per-properti (Status / Utilisasi / Latensi / Jenis) + legenda ringkas.
// Dipakai bersama di panel kontrol 3D (Twin3dControls) dan panel Lapisan peta 2D (Insights).
export function TelemetryControls({
  compact = false,
  className,
}: {
  compact?: boolean
  className?: string
}) {
  const mode = useColorMode((s) => s.mode)
  const setMode = useColorMode((s) => s.setMode)
  const dark = useTheme((s) => s.dark)
  const pal = dark ? MAP.dark : MAP.light
  const legend = legendFor(mode, pal)

  return (
    <div className={cn('flex flex-col gap-1', className)} data-testid="telemetry-controls">
      <div className="flex flex-wrap items-center gap-1">
        {!compact && <span className="text-caption text-fg-muted">Warna</span>}
        <SegmentedControl size="sm" label="Mode warna telemetri" value={mode} onChange={(v) => setMode(v as ColorMode)}>
          {COLOR_MODES.map((m) => <SegmentedControlItem key={m.value} value={m.value} label={m.label} />)}
        </SegmentedControl>
      </div>
      <div
        className="text-caption flex flex-wrap items-center gap-x-2 gap-y-1 text-fg-muted"
        aria-label="Legenda warna telemetri"
      >
        {legend.gradient && (
          <span className="inline-flex items-center gap-1 tabular-nums">
            <span>{legend.gradient.minLabel}</span>
            <span aria-hidden="true" className="inline-flex items-center gap-1">
              {[legend.gradient.from, legend.gradient.mid, legend.gradient.to].map((color, i) => (
                <span key={i} className="inline-block h-2 w-4 rounded-badge" style={{ background: color }} />
              ))}
            </span>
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
