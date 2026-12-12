import { MAP } from '../mapPalette'
import { COLOR_MODES, legendFor, useColorMode, type ColorMode } from '../telemetry'
import { useTheme } from '../theme'
import { cx } from '../ui'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'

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
    <div className={cx('flex flex-col gap-1', className)} data-testid="telemetry-controls">
      <div className="flex flex-wrap items-center gap-1.5">
        {!compact && <span className="text-micro text-(--color-muted)">Warna</span>}
        <SegmentedControl size="sm" label="Mode warna telemetri" value={mode} onChange={(v) => setMode(v as ColorMode)}>
          {COLOR_MODES.map((m) => <SegmentedControlItem key={m.value} value={m.value} label={m.label} />)}
        </SegmentedControl>
      </div>
      <div
        className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-micro text-(--color-muted)"
        aria-label="Legenda warna telemetri"
      >
        {legend.gradient && (
          <span className="inline-flex items-center gap-1.5 tabular-nums">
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
              className="inline-block size-2.5 shrink-0 rounded-full"
              style={{ background: item.color }}
            />
            <span>{item.label}</span>
          </span>
        ))}
      </div>
    </div>
  )
}
