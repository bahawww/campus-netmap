import { useMemo, useState } from 'react'
import { AlertTriangle, Server } from '../icons'
import { effStatus, useLiveDevices, type LiveState } from '../live'
import { portUsage } from '../ports'
import { DEFAULT_RACK_U, findRackGroup, rackFaceOf, type RackFace, type RackSlot } from '../rack'
import type { DeviceProps, Link } from '../types'
import * as stylex from '@stylexjs/stylex'
import { c, r } from '../styles/app.stylex'
import { t, fw } from '../styles/ui'
import { kit } from '../styles/kit'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import DeviceIcon from './DeviceIcon'
import { cn } from '../ui/cn'

export interface RackElevationProps {
  building: string
  rack: string
  devices: DeviceProps[]
  links: Link[]
  selectedId?: string | null
  onSelect: (dev: DeviceProps) => void
  maxU?: number
  live?: Record<string, LiveState>
}

interface PlacedLane {
  slot: RackSlot
  lane: number
  lanes: number
}

// Bagi slot yang tumpang-tindih ke lajur sejajar supaya semua perangkat tetap terlihat dan bisa diklik
function assignLanes(slots: RackSlot[]): PlacedLane[] {
  const sorted = [...slots].sort((a, b) => a.uPos - b.uPos || b.uHeight - a.uHeight || a.dev.id.localeCompare(b.dev.id))
  const ends: number[] = []
  const placed: { slot: RackSlot; lane: number }[] = []
  for (const slot of sorted) {
    let lane = ends.findIndex((end) => end < slot.uPos)
    if (lane === -1) { lane = ends.length; ends.push(slot.uTop) }
    else ends[lane] = slot.uTop
    placed.push({ slot, lane })
  }
  const total = Math.max(1, ends.length)
  return placed.map((p) => {
    const collides = placed.some((q) => q !== p && Math.max(q.slot.uPos, p.slot.uPos) <= Math.min(q.slot.uTop, p.slot.uTop))
    return { slot: p.slot, lane: collides ? p.lane : 0, lanes: collides ? total : 1 }
  })
}

const styles = stylex.create({
  // TODO(tw): xstyle
  gap2: { marginBlockEnd: { default: '0.5rem', ':nth-last-child(1)': 0 } },
  // TODO(tw): off-grid:marginTop:0.125rem
  warnIcon: { marginTop: '0.125rem', width: '0.875rem', height: '0.875rem', flexShrink: 0 },
  // TODO(tw): value:gridTemplateColumns:2.25rem 1fr
  body: { display: 'grid', gridTemplateColumns: '2.25rem 1fr' },
  // TODO(tw): property:borderRightStyle
  rail: { borderRightWidth: 1, borderRightStyle: 'solid', borderColor: c.border, backgroundColor: 'color-mix(in oklab, var(--color-bg) 60%, transparent)', userSelect: 'none' },
  // TODO(tw): property:borderBottomStyle
  railCell: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', borderBottomWidth: 1, borderBottomStyle: 'solid', borderColor: 'color-mix(in oklab, var(--color-border) 50%, transparent)', paddingRight: '0.5rem', lineHeight: 1, fontVariantNumeric: 'tabular-nums', color: c.muted },
  // TODO(tw): call:entry:property:borderBottomStyle
  railBad: { backgroundColor: c.surfaceError, color: c.error },
  // TODO(tw): property:borderBottomStyle
  line: { borderBottomWidth: 1, borderBottomStyle: 'solid', borderColor: 'color-mix(in oklab, var(--color-border) 40%, transparent)' },
  // TODO(tw): call:entry:property:borderBottomStyle
  lineBad: { backgroundColor: 'color-mix(in oklab, var(--color-surface-error) 40%, transparent)' },
  // TODO(tw): call:arg:computed
  led: { width: '0.5rem', height: '0.5rem', flexShrink: 0, borderRadius: r.pill },
  // TODO(tw): used-outside-props
  ledUp: { backgroundColor: c.success },
  // TODO(tw): used-outside-props
  ledDown: { backgroundColor: c.error },
  // TODO(tw): used-outside-props
  ledNone: { backgroundColor: c.neutral },
  // TODO(tw): xstyle
  devIcon: { width: '0.75rem', height: '0.75rem' },
  // TODO(tw): value:lineHeight:1.25
  devName: { minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', lineHeight: 1.25 },
})

const LED_CLS = {
  up: styles.ledUp,
  down: styles.ledDown,
  none: styles.ledNone,
} as const

const LED_LABEL = {
  up: 'Normal',
  down: 'Mati',
  none: 'Tidak dipantau',
} as const

export default function RackElevation({ building, rack, devices, links, selectedId, onSelect, maxU = DEFAULT_RACK_U, live: liveProp }: RackElevationProps) {
  const storeLive = useLiveDevices()
  const live = liveProp ?? storeLive

  const group = useMemo(() => findRackGroup(devices, building, rack, maxU), [devices, building, rack, maxU])
  const selectedDev = useMemo(() => group?.devices.find((d) => d.id === selectedId), [group, selectedId])
  const defaultFace: RackFace = selectedDev ? rackFaceOf(selectedDev) : 'front'
  const [faceChoice, setFaceChoice] = useState<{ key: string; face: RackFace } | null>(null)
  const faceKey = `${building}|${rack.trim().toLowerCase()}|${selectedId ?? ''}`
  const face: RackFace = faceChoice?.key === faceKey ? faceChoice.face : defaultFace

  const faceSlots = useMemo(() => (group ? group.placed.filter((s) => s.face === face) : []), [group, face])
  const laned = useMemo(() => assignLanes(faceSlots), [faceSlots])
  const frontCount = useMemo(() => (group ? group.placed.filter((s) => s.face === 'front').length : 0), [group])
  const rearCount = useMemo(() => (group ? group.placed.filter((s) => s.face === 'rear').length : 0), [group])

  if (!group) return null

  const usedU = new Set<number>()
  for (const s of faceSlots) {
    for (let u = s.uPos; u <= s.uTop; u++) usedU.add(u)
  }
  const highestPlaced = faceSlots.reduce((m, s) => Math.max(m, s.uTop), 0)
  const displayMaxU = Math.max(group.maxU, highestPlaced)
  const uList = Array.from({ length: displayMaxU }, (_, i) => displayMaxU - i)
  const hasProblems = group.overlaps.length > 0 || group.overflows.length > 0
  const ROW_PX = 20

  return (
    <div className="text-caption" aria-label={`Elevasi rak ${group.rack}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 last:mb-0">
        <div className="flex min-w-0 items-center gap-2">
          <Server aria-hidden="true" className="w-4 h-4 shrink-0 text-muted" />
          <strong className="truncate font-title text-fg">Rak {group.rack}</strong>
        </div>
        <span className="text-micro text-muted tabular-nums">
          {usedU.size}/{group.maxU}U · {group.devices.length} perangkat
        </span>
      </div>

      <SegmentedControl label="Sisi rak" size="sm" layout="fill" xstyle={styles.gap2} value={face} onChange={(v) => setFaceChoice({ key: faceKey, face: v as RackFace })}>
        <SegmentedControlItem value="front" label={`Depan (${frontCount})`} />
        <SegmentedControlItem value="rear" label={`Belakang (${rearCount})`} />
      </SegmentedControl>

      {hasProblems && (
        <div role="alert" className="rounded-card border border-error/40 bg-surface-error px-3 py-2 text-error text-micro mb-2 last:mb-0">
          {group.overlaps.map((ov) => (
            <div key={`${ov.face}-${ov.a.id}-${ov.b.id}`} className="flex items-start gap-2 mb-1 last:mb-0">
              <AlertTriangle aria-hidden="true" {...stylex.props(styles.warnIcon)} />
              <span>
                Tumpang-tindih ({ov.face === 'rear' ? 'belakang' : 'depan'}) {ov.fromU === ov.toU ? `${ov.fromU}U` : `${ov.fromU}U–${ov.toU}U`}: {ov.a.name} &amp; {ov.b.name}
              </span>
            </div>
          ))}
          {group.overflows.map((hi) => (
            <div key={hi.dev.id} className="flex items-start gap-2 mb-1 last:mb-0">
              <AlertTriangle aria-hidden="true" {...stylex.props(styles.warnIcon)} />
              <span>
                Melebihi {hi.maxU}U: {hi.dev.name} ({hi.uPos}U–{hi.uTop}U)
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="max-h-96 overflow-y-auto rounded-ctl border border-border bg-surface mb-2 last:mb-0">
        <div {...stylex.props(styles.body)} style={{ height: `${displayMaxU * ROW_PX}px` }}>
          {/* Rel nomor U (atas = displayMaxU, bawah = 1U) */}
          <div {...stylex.props(styles.rail)} aria-hidden="true">
            {uList.map((u) => (
              <div
                key={u}
                style={{ height: `${ROW_PX}px` }}
                {...stylex.props(t.micro, styles.railCell, u > group.maxU && styles.railBad)}
              >
                {u}U
              </div>
            ))}
          </div>

          {/* Ruang slot 1U–42U */}
          <div className="relative">
            {/* Garis latar slot U */}
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              {uList.map((u) => (
                <div
                  key={u}
                  style={{ height: `${ROW_PX}px` }}
                  {...stylex.props(styles.line, u > group.maxU && styles.lineBad)}
                />
              ))}
            </div>

            {/* Blok perangkat */}
            {laned.map(({ slot, lane, lanes }) => {
              const st = effStatus(slot.dev, live)
              const pUse = portUsage(slot.dev, links)
              const selected = selectedId === slot.dev.id
              const bad = slot.overlap || slot.overflow
              const topPx = (displayMaxU - slot.uTop) * ROW_PX
              const heightPx = slot.uHeight * ROW_PX
              const widthPct = 100 / lanes
              const leftPct = lane * widthPct
              const portLabel = pUse.total !== null ? `${pUse.used}/${pUse.total}p` : pUse.used > 0 ? `${pUse.used}p` : ''
              const uSpan = slot.uHeight > 1 ? `${slot.uPos}–${slot.uTop}U` : `${slot.uPos}U`

              return (
                <button
                  key={slot.dev.id}
                  type="button"
                  // native: blok perangkat di rak (tile)
                  data-rack-device={slot.dev.id}
                  aria-current={selected ? 'true' : undefined}
                  aria-label={`${slot.dev.name}, ${uSpan}, status ${LED_LABEL[st]}${bad ? ', bermasalah' : ''}`}
                  title={`${slot.dev.name} · ${uSpan} (${slot.uHeight}U) · ${LED_LABEL[st]}${portLabel ? ` · Port ${portLabel}` : ''}`}
                  style={{
                    top: `${topPx + 1}px`,
                    height: `${Math.max(ROW_PX - 2, heightPx - 2)}px`,
                    left: `calc(${leftPct}% + 2px)`,
                    width: `calc(${widthPct}% - 4px)`,
                  }}
                  className={cn('absolute flex cursor-pointer items-center gap-2 overflow-hidden rounded-chip border px-2 text-left transition-colors duration-fast ease-out focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-accent', bad && 'border-error bg-surface-error text-error', !bad && selected && 'z-10 border-accent bg-surface-accent text-fg ring-1 ring-accent', !bad && !selected && 'border-border-strong bg-bg text-fg hover:bg-surface-2')}
                  onClick={() => onSelect(slot.dev)}
                >
                  <span
                    data-led={st}
                    aria-hidden="true"
                    {...stylex.props(styles.led, LED_CLS[st])}
                  />
                  <DeviceIcon type={slot.dev.type} label={false} xstyle={styles.devIcon} />
                  <span {...stylex.props(t.micro, styles.devName, fw.title)}>
                    {slot.dev.name}
                  </span>
                  {portLabel && (
                    <span className={cn('shrink-0 text-micro tabular-nums', pUse.over ? 'text-error' : 'text-muted')}>
                      {portLabel}
                    </span>
                  )}
                  <span className="shrink-0 text-micro text-muted tabular-nums">
                    {uSpan}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {group.unplaced.length > 0 && (
        <div className="mb-2 last:mb-0">
          <div className="text-micro font-title text-muted mb-1 last:mb-0">
            Belum ditempatkan di U ({group.unplaced.length})
          </div>
          <div className="flex flex-wrap gap-1">
            {group.unplaced.map((d) => {
              const st = effStatus(d, live)
              const selected = selectedId === d.id
              return (
                <button
                  key={d.id}
                  type="button"
                  // native: chip perangkat (tile)
                  data-rack-device={d.id}
                  aria-current={selected ? 'true' : undefined}
                  className={cn('inline-flex cursor-pointer items-center gap-2 rounded-pill border px-2 py-1 transition-colors duration-fast focus-visible:outline-2 focus-visible:outline-accent text-micro', selected ? 'border-accent bg-surface-accent text-fg' : 'border-border bg-bg text-fg hover:bg-surface')}
                  onClick={() => onSelect(d)}
                >
                  <span data-led={st} aria-hidden="true" {...stylex.props(styles.led, LED_CLS[st])} />
                  <span className="max-w-36 overflow-hidden text-ellipsis whitespace-nowrap font-title">{d.name}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {faceSlots.length === 0 && group.unplaced.length === 0 && (
        <p {...stylex.props(kit.hint, styles.gap2)}>Belum ada perangkat di sisi {face === 'rear' ? 'belakang' : 'depan'}.</p>
      )}
    </div>
  )
}
