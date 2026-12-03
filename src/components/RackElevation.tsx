import { useMemo, useState } from 'react'
import { AlertTriangle, Server } from '../icons'
import { effStatus, useLiveDevices, type LiveState } from '../live'
import { portUsage } from '../ports'
import { DEFAULT_RACK_U, findRackGroup, rackFaceOf, type RackFace, type RackSlot } from '../rack'
import type { DeviceProps, Link } from '../types'
import { cx, hint } from '../ui'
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

const LED_CLS = {
  up: 'bg-(--color-success)',
  down: 'bg-(--color-error)',
  none: 'bg-(--color-neutral)',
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
    <div className="space-y-2 text-caption" aria-label={`Elevasi rak ${group.rack}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Server aria-hidden="true" className="size-4 shrink-0 text-(--color-muted)" />
          <strong className="truncate font-title text-(--color-fg)">Rak {group.rack}</strong>
        </div>
        <span className="text-micro text-(--color-muted) tabular-nums">
          {usedU.size}/{group.maxU}U · {group.devices.length} perangkat
        </span>
      </div>

      <SegmentedControl label="Sisi rak" size="sm" layout="fill" value={face} onChange={(v) => setFaceChoice({ key: faceKey, face: v as RackFace })}>
        <SegmentedControlItem value="front" label={`Depan (${frontCount})`} />
        <SegmentedControlItem value="rear" label={`Belakang (${rearCount})`} />
      </SegmentedControl>

      {hasProblems && (
        <div role="alert" className="space-y-1 rounded-ctl border border-(--color-error)/40 bg-(--color-surface-error) px-2.5 py-2 text-micro text-(--color-error)">
          {group.overlaps.map((ov) => (
            <div key={`${ov.face}-${ov.a.id}-${ov.b.id}`} className="flex items-start gap-1.5">
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Tumpang-tindih ({ov.face === 'rear' ? 'belakang' : 'depan'}) {ov.fromU === ov.toU ? `${ov.fromU}U` : `${ov.fromU}U–${ov.toU}U`}: {ov.a.name} &amp; {ov.b.name}
              </span>
            </div>
          ))}
          {group.overflows.map((hi) => (
            <div key={hi.dev.id} className="flex items-start gap-1.5">
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Melebihi {hi.maxU}U: {hi.dev.name} ({hi.uPos}U–{hi.uTop}U)
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="max-h-96 overflow-y-auto rounded-ctl border border-(--color-border) bg-(--color-surface)">
        <div className="grid grid-cols-[2.25rem_1fr]" style={{ height: `${displayMaxU * ROW_PX}px` }}>
          {/* Rel nomor U (atas = displayMaxU, bawah = 1U) */}
          <div className="border-r border-(--color-border) bg-(--color-bg)/60 select-none" aria-hidden="true">
            {uList.map((u) => (
              <div
                key={u}
                style={{ height: `${ROW_PX}px` }}
                className={cx(
                  'flex items-center justify-end border-b border-(--color-border)/50 pr-1.5 text-micro leading-none tabular-nums',
                  u > group.maxU ? 'bg-(--color-surface-error) text-(--color-error)' : 'text-(--color-muted)',
                )}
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
                  className={cx(
                    'border-b border-(--color-border)/40',
                    u > group.maxU && 'bg-(--color-surface-error)/40',
                  )}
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
                  className={cx(
                    'absolute flex cursor-pointer items-center gap-1.5 overflow-hidden rounded-chip border px-1.5 text-left transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-(--color-accent)',
                    bad
                      ? 'border-(--color-error) bg-(--color-surface-error) text-(--color-error)'
                      : selected
                        ? 'z-10 border-(--color-accent) bg-(--color-surface-accent) text-(--color-fg) ring-1 ring-(--color-accent)'
                        : 'border-(--color-border-strong) bg-(--color-bg) text-(--color-fg) hover:bg-(--color-surface-2)',
                  )}
                  onClick={() => onSelect(slot.dev)}
                >
                  <span
                    data-led={st}
                    aria-hidden="true"
                    className={cx('size-1.5 shrink-0 rounded-full', LED_CLS[st])}
                  />
                  <DeviceIcon type={slot.dev.type} label={false} className="size-3 shrink-0" />
                  <span className="min-w-0 flex-1 truncate text-micro leading-tight font-title">
                    {slot.dev.name}
                  </span>
                  {portLabel && (
                    <span className={cx('shrink-0 text-micro tabular-nums', pUse.over ? 'text-(--color-error)' : 'text-(--color-muted)')}>
                      {portLabel}
                    </span>
                  )}
                  <span className="shrink-0 text-micro text-(--color-muted) tabular-nums">
                    {uSpan}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {group.unplaced.length > 0 && (
        <div className="space-y-1">
          <div className="text-micro font-title text-(--color-muted)">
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
                  data-rack-device={d.id}
                  aria-current={selected ? 'true' : undefined}
                  className={cx(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-ctl border px-2 py-1 text-micro transition-colors duration-(--motion-dur-fast) focus-visible:outline-2 focus-visible:outline-(--color-accent)',
                    selected
                      ? 'border-(--color-accent) bg-(--color-surface-accent) text-(--color-fg)'
                      : 'border-(--color-border) bg-(--color-bg) text-(--color-fg) hover:bg-(--color-surface)',
                  )}
                  onClick={() => onSelect(d)}
                >
                  <span data-led={st} aria-hidden="true" className={cx('size-1.5 shrink-0 rounded-full', LED_CLS[st])} />
                  <span className="max-w-36 truncate font-title">{d.name}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {faceSlots.length === 0 && group.unplaced.length === 0 && (
        <p className={hint}>Belum ada perangkat di sisi {face === 'rear' ? 'belakang' : 'depan'}.</p>
      )}
    </div>
  )
}
