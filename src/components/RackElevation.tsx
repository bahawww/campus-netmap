import { useMemo, useState } from 'react'
import { AlertTriangle, Server } from '../icons'
import { effStatus, useLiveDevices, type LiveState } from '../live'
import { portUsage } from '../ports'
import { DEFAULT_RACK_U, findRackGroup, rackFaceOf, type RackFace, type RackSlot } from '../rack'
import type { DeviceProps, Link } from '../types'
import { SegmentedControl, SegmentedControlItem } from '../ui'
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

const LED_CLS = {
  up: 'bg-status-ok',
  down: 'bg-status-danger',
  none: 'bg-line-strong',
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
          <Server aria-hidden="true" className="w-4 h-4 shrink-0 text-fg-muted" />
          <strong className="truncate font-emphasis text-fg">Rak {group.rack}</strong>
        </div>
        <span className="text-caption text-fg-muted tabular-nums">
          {usedU.size}/{group.maxU}U, {group.devices.length} perangkat
        </span>
      </div>

      <SegmentedControl label="Sisi rak" size="sm" layout="fill" className="mb-2 last:mb-0" value={face} onChange={(v) => setFaceChoice({ key: faceKey, face: v as RackFace })}>
        <SegmentedControlItem value="front" label={`Depan (${frontCount})`} />
        <SegmentedControlItem value="rear" label={`Belakang (${rearCount})`} />
      </SegmentedControl>

      {hasProblems && (
        <div role="alert" className="rounded-card border border-line bg-surface-subtle px-3 py-2 text-fg text-caption mb-2 last:mb-0">
          {group.overlaps.map((ov) => (
            <div key={`${ov.face}-${ov.a.id}-${ov.b.id}`} className="flex items-start gap-2 mb-1 last:mb-0">
              <AlertTriangle aria-hidden="true" size={14} className="shrink-0 text-status-danger" style={{ marginTop: '0.125rem' }} />
              <span>
                Tumpang-tindih ({ov.face === 'rear' ? 'belakang' : 'depan'}) {ov.fromU === ov.toU ? `${ov.fromU}U` : `${ov.fromU}U–${ov.toU}U`}: {ov.a.name} &amp; {ov.b.name}
              </span>
            </div>
          ))}
          {group.overflows.map((hi) => (
            <div key={hi.dev.id} className="flex items-start gap-2 mb-1 last:mb-0">
              <AlertTriangle aria-hidden="true" size={14} className="shrink-0 text-status-danger" style={{ marginTop: '0.125rem' }} />
              <span>
                Melebihi {hi.maxU}U: {hi.dev.name} ({hi.uPos}U–{hi.uTop}U)
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="max-h-96 overflow-y-auto rounded-control border border-line bg-surface mb-2 last:mb-0">
        <div className="grid" style={{ gridTemplateColumns: '2.25rem 1fr', height: `${displayMaxU * ROW_PX}px` }}>
          {/* Rel nomor U (atas = displayMaxU, bawah = 1U) */}
          <div className="border-r border-line bg-canvas/60 select-none" aria-hidden="true">
            {uList.map((u) => (
              <div
                key={u}
                style={{ height: `${ROW_PX}px` }}
                className={cn('flex items-center justify-end border-b border-line/50 pr-2 text-caption leading-none tabular-nums', u > group.maxU ? 'bg-status-danger-surface text-status-danger' : 'text-fg-muted')}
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
                  className={cn('border-b border-line/40', u > group.maxU && 'bg-status-danger-surface/40')}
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
                  title={`${slot.dev.name}, ${uSpan} (${slot.uHeight}U), ${LED_LABEL[st]}${portLabel ? `, Port ${portLabel}` : ''}`}
                  style={{
                    top: `${topPx + 1}px`,
                    height: `${Math.max(ROW_PX - 2, heightPx - 2)}px`,
                    left: `calc(${leftPct}% + 2px)`,
                    width: `calc(${widthPct}% - 4px)`,
                  }}
                  className={cn('absolute flex cursor-pointer items-center gap-2 overflow-hidden rounded-badge border px-2 text-left transition-colors duration-fast ease-out focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-interactive', bad && 'border-status-danger bg-status-danger-surface text-status-danger', !bad && selected && 'z-10 border-interactive bg-surface-selected text-fg ring-1 ring-interactive', !bad && !selected && 'border-line-strong bg-canvas text-fg hover:bg-surface-subtle')}
                  onClick={() => onSelect(slot.dev)}
                >
                  <span
                    data-led={st}
                    aria-hidden="true"
                    className={cn('h-2 w-2 shrink-0 rounded-pill', LED_CLS[st])}
                  />
                  <DeviceIcon type={slot.dev.type} label={false} className="w-3 h-3" />
                  <span className="min-w-0 flex-1 truncate text-caption font-emphasis" style={{ lineHeight: 1.25 }}>
                    {slot.dev.name}
                  </span>
                  {portLabel && (
                    <span className={cn('shrink-0 text-caption tabular-nums', pUse.over ? 'text-status-danger' : 'text-fg-muted')}>
                      {portLabel}
                    </span>
                  )}
                  <span className="shrink-0 text-caption text-fg-muted tabular-nums">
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
          <div className="text-caption font-emphasis text-fg-muted mb-1 last:mb-0">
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
                  className={cn('inline-flex cursor-pointer items-center gap-2 rounded-pill border px-2 py-1 transition-colors duration-fast focus-visible:outline-2 focus-visible:outline-interactive text-caption', selected ? 'border-interactive bg-surface-selected text-fg' : 'border-line bg-canvas text-fg hover:bg-surface')}
                  onClick={() => onSelect(d)}
                >
                  <span data-led={st} aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-pill', LED_CLS[st])} />
                  <span className="max-w-36 overflow-hidden text-ellipsis whitespace-nowrap font-emphasis">{d.name}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {faceSlots.length === 0 && group.unplaced.length === 0 && (
        <p className="mb-2 text-caption leading-relaxed text-fg-muted last:mb-0">Belum ada perangkat di sisi {face === 'rear' ? 'belakang' : 'depan'}.</p>
      )}
    </div>
  )
}
