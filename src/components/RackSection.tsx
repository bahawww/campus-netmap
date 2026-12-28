import { lazy, Suspense, useMemo, useState } from 'react'
import { AlertTriangle, ChevronRight } from '../icons'
import { useDataStore, type Data } from '../dataStore'
import { pointInRing, type Pt } from '../geo'
import {
  DEFAULT_RACK_U,
  findRackGroup,
  formatRackSummary,
  groupRacks,
  isServerRoom,
  MAX_RACK_NAME,
  MAX_U_HEIGHT,
  MAX_U_POS,
  MIN_U_HEIGHT,
  MIN_U_POS,
  rackFaceOf,
  rackName,
  rackNamesInBuilding,
  type RackFace,
} from '../rack'
import type { DeviceProps, Devices, RoomProps } from '../types'
import { useMapStore } from '../store'
import { EmptyState, SegmentedControl, SegmentedControlItem, TextInput } from '../ui'
import type { RackElevationProps } from './RackElevation'
import { EmptyFigure } from './EmptyFigure'

const RackElevation = lazy(() => import('./RackElevation'))

function selectAcrossFloors(onSelectDevice: (d: DeviceProps) => void) {
  return (d: DeviceProps) => {
    const store = useMapStore.getState()
    if (store.level !== d.level) store.setLevel(d.level)
    onSelectDevice(d)
  }
}

export function LazyRackElevation(props: RackElevationProps) {
  return (
    <Suspense fallback={<p className="text-caption leading-relaxed text-fg-muted">Memuat elevasi rak…</p>}>
      <RackElevation {...props} />
    </Suspense>
  )
}

function IntBoundField({
  label,
  name,
  value,
  min,
  max,
  placeholder,
  onCommit,
}: {
  label: string
  name: string
  value: number | undefined
  min: number
  max: number
  placeholder?: string
  onCommit: (v: number | undefined) => void
}) {
  const [txt, setTxt] = useState(value === undefined ? '' : String(value))
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    setTxt(value === undefined ? '' : String(value))
  }
  const trimmed = txt.trim()
  const parsed = trimmed === '' ? undefined : Number(trimmed)
  const valid = parsed === undefined || (Number.isInteger(parsed) && parsed >= min && parsed <= max)

  return (
    <TextInput
      size="sm"
      label={label}
      htmlName={name}
      inputMode="numeric"
      placeholder={placeholder}
      value={txt}
      status={valid ? undefined : { type: 'error', message: `Harus bilangan bulat ${min}–${max}` }}
      onChange={(next) => {
        setTxt(next)
        const t = next.trim()
        if (t === '') { onCommit(undefined); return }
        const n = Number(t)
        if (Number.isInteger(n) && n >= min && n <= max) onCommit(n)
      }}
    />
  )
}

export function DeviceRackEditor({
  dev,
  data,
  onSelectDevice,
}: {
  dev: Devices['features'][number]
  data: Data
  onSelectDevice: (d: DeviceProps) => void
}) {
  const updateDevice = useDataStore((s) => s.updateDevice)
  const p = dev.properties
  const allProps = useMemo(() => data.devices.features.map((f) => f.properties), [data.devices])
  const existingRacks = useMemo(() => rackNamesInBuilding(allProps, p.building), [allProps, p.building])
  const rName = rackName(p)
  const group = useMemo(() => (rName ? findRackGroup(allProps, p.building, rName, DEFAULT_RACK_U) : null), [allProps, p.building, rName])
  const hasErr = Boolean(group && (group.overlaps.length > 0 || group.overflows.length > 0))
  const datalistId = `racks-${p.building}`

  return (
    <details className="group mt-2 text-caption" open={Boolean(rName)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-body font-emphasis text-fg-muted transition-colors duration-fast ease-out select-none hover:text-fg">
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-fg-subtle transition-transform duration-fast ease-out group-open:rotate-90" />
        <span>Rak{rName ? `, ${formatRackSummary(p)}` : ''}</span>
        {hasErr && <AlertTriangle aria-hidden="true" className="ml-1 w-4 h-4 shrink-0 text-status-danger" />}
      </summary>
      <div className="pt-1">
        <label className="text-caption mt-2 block text-fg-muted mb-2 last:mb-0">
          Nama rak
          <input
            // native: isian editor per ketikan (kit.field)
            name="rack"
            list={datalistId}
            maxLength={MAX_RACK_NAME}
            className="min-w-0 w-full rounded-pill border border-line-strong bg-canvas text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-interactive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive disabled:border-line disabled:bg-surface disabled:text-fg-muted disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-status-danger aria-invalid:bg-status-danger-surface/30 placeholder:text-fg-muted motion-reduce:transition-none aria-invalid:focus-visible:outline-status-danger coarse:min-h-11 text-body h-ctl px-3 mt-1"
            value={p.rack ?? ''}
            placeholder="mis. MDF-A"
            onChange={(e) => {
              const v = e.target.value.slice(0, MAX_RACK_NAME)
              updateDevice(p.id, { rack: v.trim() ? v : undefined })
            }}
          />
        </label>
        <datalist id={datalistId}>
          {existingRacks.map((r) => <option key={r} value={r} />)}
        </datalist>

        <div className="grid grid-cols-2 gap-x-2 mb-2 last:mb-0">
          <IntBoundField
            key={`upos-${p.id}`}
            label={`Posisi U (${MIN_U_POS}–${MAX_U_POS})`}
            name="uPos"
            value={p.uPos}
            min={MIN_U_POS}
            max={MAX_U_POS}
            placeholder="mis. 12"
            onCommit={(v) => updateDevice(p.id, { uPos: v })}
          />
          <IntBoundField
            key={`uh-${p.id}`}
            label={`Tinggi U (${MIN_U_HEIGHT}–${MAX_U_HEIGHT})`}
            name="uHeight"
            value={p.uHeight}
            min={MIN_U_HEIGHT}
            max={MAX_U_HEIGHT}
            placeholder="1"
            onCommit={(v) => updateDevice(p.id, { uHeight: v })}
          />
        </div>

        <div className="mb-2 last:mb-0">
          <div className="text-caption mt-2 block text-fg-muted">Sisi rak</div>
          <SegmentedControl
            label="Sisi pemasangan rak"
            value={rackFaceOf(p)}
            onChange={(v) => updateDevice(p.id, { rackFace: (v as RackFace) === 'front' ? undefined : 'rear' })}
            size="sm"
            layout="fill"
          >
            <SegmentedControlItem value="front" label="Depan" />
            <SegmentedControlItem value="rear" label="Belakang" />
          </SegmentedControl>
        </div>

        {rName && (
          <div className="border-t border-line pt-2">
            <LazyRackElevation
              building={p.building}
              rack={rName}
              devices={allProps}
              links={data.links}
              selectedId={p.id}
              onSelect={selectAcrossFloors(onSelectDevice)}
            />
          </div>
        )}
      </div>
    </details>
  )
}

export function RoomRackSection({
  room,
  pts,
  data,
  onSelectDevice,
}: {
  room: RoomProps
  pts: Pt[]
  data: Data
  onSelectDevice: (d: DeviceProps) => void
}) {
  const allProps = useMemo(() => data.devices.features.map((f) => f.properties), [data.devices])
  const roomDevs = useMemo(
    () =>
      data.devices.features
        .filter((f) => f.properties.building === room.building && f.properties.level === room.level && pointInRing(f.geometry.coordinates as Pt, pts))
        .map((f) => f.properties),
    [data.devices, room.building, room.level, pts],
  )
  const roomRacks = useMemo(() => groupRacks(roomDevs), [roomDevs])
  const buildingRacks = useMemo(
    () => roomRacks.map((r) => findRackGroup(allProps, room.building, r.rack, DEFAULT_RACK_U)).filter((g): g is NonNullable<typeof g> => g !== null),
    [allProps, room.building, roomRacks],
  )
  const serverRoom = isServerRoom(room)
  const [chosen, setChosen] = useState<string>('')

  if (!serverRoom && roomRacks.length === 0) return null

  const activeRack = roomRacks.find((r) => r.key === chosen) ?? roomRacks[0] ?? null
  const hasErr = buildingRacks.some((r) => r.overlaps.length > 0 || r.overflows.length > 0)

  return (
    <details className="group mt-2 text-caption" open>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-body font-emphasis text-fg-muted transition-colors duration-fast ease-out select-none hover:text-fg">
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-fg-subtle transition-transform duration-fast ease-out group-open:rotate-90" />
        <span>Rak{roomRacks.length > 0 ? `, ${roomRacks.length} rak` : ''}</span>
        {hasErr && <AlertTriangle aria-hidden="true" className="ml-1 w-4 h-4 shrink-0 text-status-danger" />}
      </summary>
      <div className="pt-1">
        {roomRacks.length === 0 ? (
          <EmptyState isCompact icon={<EmptyFigure name="Cabinet" label="Cabinet: rak kosong" />} title="Belum ada rak" description="Isi nama rak dan posisi U pada perangkat di ruangan ini untuk melihat elevasi rak dan deteksi tumpang tindih." />
        ) : (
          <>
            {roomRacks.length > 1 && (
              <SegmentedControl label="Pilih rak" size="sm" className="mb-2 last:mb-0" value={activeRack?.key ?? ''} onChange={setChosen}>
                {roomRacks.map((r) => <SegmentedControlItem key={r.key} value={r.key} label={r.rack} />)}
              </SegmentedControl>
            )}
            {activeRack && (
              <LazyRackElevation
                building={room.building}
                rack={activeRack.rack}
                devices={allProps}
                links={data.links}
                onSelect={selectAcrossFloors(onSelectDevice)}
              />
            )}
          </>
        )}
      </div>
    </details>
  )
}
