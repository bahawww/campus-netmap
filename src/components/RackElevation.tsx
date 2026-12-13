import { useMemo, useState } from 'react'
import { AlertTriangle, Server } from '../icons'
import { effStatus, useLiveDevices, type LiveState } from '../live'
import { portUsage } from '../ports'
import { DEFAULT_RACK_U, findRackGroup, rackFaceOf, type RackFace, type RackSlot } from '../rack'
import type { DeviceProps, Link } from '../types'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { t, fw, u } from '../styles/ui'
import { kit } from '../styles/kit'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import DeviceIcon from './DeviceIcon'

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
  gap2: { marginBlockEnd: { default: '0.5rem', ':nth-last-child(1)': 0 } },
  gap1: { marginBlockEnd: { default: '0.25rem', ':nth-last-child(1)': 0 } },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
  title: { display: 'flex', minWidth: 0, alignItems: 'center', gap: '0.375rem' },
  icon: { width: '1rem', height: '1rem', flexShrink: 0, color: c.muted },
  strong: { color: c.fg },
  muted: { color: c.muted },
  num: { fontVariantNumeric: 'tabular-nums' },
  alert: {
    borderRadius: r.ctl,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'color-mix(in oklab, var(--color-error) 40%, transparent)',
    backgroundColor: c.surfaceError,
    paddingInline: '0.625rem',
    paddingBlock: '0.5rem',
    color: c.error,
  },
  problem: { display: 'flex', alignItems: 'flex-start', gap: '0.375rem' },
  warnIcon: { marginTop: '0.125rem', width: '0.875rem', height: '0.875rem', flexShrink: 0 },
  frame: { maxHeight: '24rem', overflowY: 'auto', borderRadius: r.ctl, borderWidth: 1, borderStyle: 'solid', borderColor: c.border, backgroundColor: c.surface },
  body: { display: 'grid', gridTemplateColumns: '2.25rem 1fr' },
  rail: { borderRightWidth: 1, borderRightStyle: 'solid', borderColor: c.border, backgroundColor: 'color-mix(in oklab, var(--color-bg) 60%, transparent)', userSelect: 'none' },
  railCell: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', borderBottomWidth: 1, borderBottomStyle: 'solid', borderColor: 'color-mix(in oklab, var(--color-border) 50%, transparent)', paddingRight: '0.375rem', lineHeight: 1, fontVariantNumeric: 'tabular-nums', color: c.muted },
  railBad: { backgroundColor: c.surfaceError, color: c.error },
  slots: { position: 'relative' },
  lines: { pointerEvents: 'none', position: 'absolute', inset: 0 },
  line: { borderBottomWidth: 1, borderBottomStyle: 'solid', borderColor: 'color-mix(in oklab, var(--color-border) 40%, transparent)' },
  lineBad: { backgroundColor: 'color-mix(in oklab, var(--color-surface-error) 40%, transparent)' },
  dev: {
    position: 'absolute',
    display: 'flex',
    cursor: 'pointer',
    alignItems: 'center',
    gap: '0.375rem',
    overflow: 'hidden',
    borderRadius: r.chip,
    borderWidth: 1,
    borderStyle: 'solid',
    paddingInline: '0.375rem',
    textAlign: 'left',
    transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    zIndex: { default: null, ':focus-visible': 20 },
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  devBad: { borderColor: c.error, backgroundColor: c.surfaceError, color: c.error },
  devSel: { zIndex: 10, borderColor: c.accent, backgroundColor: c.surfaceAccent, color: c.fg, boxShadow: '0 0 0 1px var(--color-accent)' },
  devIdle: {
    borderColor: c.borderStrong,
    backgroundColor: { default: c.bg, ':hover': { default: null, [bp.hover]: c.surface2 } },
    color: c.fg,
  },
  led: { width: '0.375rem', height: '0.375rem', flexShrink: 0, borderRadius: '2147483647px' },
  ledUp: { backgroundColor: c.success },
  ledDown: { backgroundColor: c.error },
  ledNone: { backgroundColor: c.neutral },
  devIcon: { width: '0.75rem', height: '0.75rem' },
  devName: { minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', lineHeight: 1.25 },
  shrink: { flexShrink: 0 },
  over: { color: c.error },
  unplacedLabel: { color: c.muted },
  wrap: { display: 'flex', flexWrap: 'wrap', gap: '0.25rem' },
  chipBtn: {
    display: 'inline-flex',
    cursor: 'pointer',
    alignItems: 'center',
    gap: '0.375rem',
    borderRadius: r.ctl,
    borderWidth: 1,
    borderStyle: 'solid',
    paddingInline: '0.5rem',
    paddingBlock: '0.25rem',
    transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke',
    transitionDuration: motion.fast,
    transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  chipSel: { borderColor: c.accent, backgroundColor: c.surfaceAccent, color: c.fg },
  chipIdle: {
    borderColor: c.border,
    backgroundColor: { default: c.bg, ':hover': { default: null, [bp.hover]: c.surface } },
    color: c.fg,
  },
  chipName: { maxWidth: '9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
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
    <div {...stylex.props(t.caption)} aria-label={`Elevasi rak ${group.rack}`}>
      <div {...stylex.props(styles.head, styles.gap2)}>
        <div {...stylex.props(styles.title)}>
          <Server aria-hidden="true" {...stylex.props(styles.icon)} />
          <strong {...stylex.props(u.truncate, fw.title, styles.strong)}>Rak {group.rack}</strong>
        </div>
        <span {...stylex.props(t.micro, styles.muted, styles.num)}>
          {usedU.size}/{group.maxU}U · {group.devices.length} perangkat
        </span>
      </div>

      <SegmentedControl label="Sisi rak" size="sm" layout="fill" xstyle={styles.gap2} value={face} onChange={(v) => setFaceChoice({ key: faceKey, face: v as RackFace })}>
        <SegmentedControlItem value="front" label={`Depan (${frontCount})`} />
        <SegmentedControlItem value="rear" label={`Belakang (${rearCount})`} />
      </SegmentedControl>

      {hasProblems && (
        <div role="alert" {...stylex.props(styles.alert, t.micro, styles.gap2)}>
          {group.overlaps.map((ov) => (
            <div key={`${ov.face}-${ov.a.id}-${ov.b.id}`} {...stylex.props(styles.problem, styles.gap1)}>
              <AlertTriangle aria-hidden="true" {...stylex.props(styles.warnIcon)} />
              <span>
                Tumpang-tindih ({ov.face === 'rear' ? 'belakang' : 'depan'}) {ov.fromU === ov.toU ? `${ov.fromU}U` : `${ov.fromU}U–${ov.toU}U`}: {ov.a.name} &amp; {ov.b.name}
              </span>
            </div>
          ))}
          {group.overflows.map((hi) => (
            <div key={hi.dev.id} {...stylex.props(styles.problem, styles.gap1)}>
              <AlertTriangle aria-hidden="true" {...stylex.props(styles.warnIcon)} />
              <span>
                Melebihi {hi.maxU}U: {hi.dev.name} ({hi.uPos}U–{hi.uTop}U)
              </span>
            </div>
          ))}
        </div>
      )}

      <div {...stylex.props(styles.frame, styles.gap2)}>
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
          <div {...stylex.props(styles.slots)}>
            {/* Garis latar slot U */}
            <div {...stylex.props(styles.lines)} aria-hidden="true">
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
                  {...stylex.props(styles.dev, bad ? styles.devBad : selected ? styles.devSel : styles.devIdle)}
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
                    <span {...stylex.props(styles.shrink, t.micro, styles.num, pUse.over ? styles.over : styles.muted)}>
                      {portLabel}
                    </span>
                  )}
                  <span {...stylex.props(styles.shrink, t.micro, styles.muted, styles.num)}>
                    {uSpan}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {group.unplaced.length > 0 && (
        <div {...stylex.props(styles.gap2)}>
          <div {...stylex.props(t.micro, fw.title, styles.unplacedLabel, styles.gap1)}>
            Belum ditempatkan di U ({group.unplaced.length})
          </div>
          <div {...stylex.props(styles.wrap)}>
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
                  {...stylex.props(styles.chipBtn, t.micro, selected ? styles.chipSel : styles.chipIdle)}
                  onClick={() => onSelect(d)}
                >
                  <span data-led={st} aria-hidden="true" {...stylex.props(styles.led, LED_CLS[st])} />
                  <span {...stylex.props(styles.chipName, fw.title)}>{d.name}</span>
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
