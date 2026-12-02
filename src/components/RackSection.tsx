import { lazy, Suspense, useMemo, useState } from 'react'
import { AlertTriangle } from '../icons'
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
import { cx, err, grid2, hint, input, label as labelCls, summary } from '../ui'
import type { RackElevationProps } from './RackElevation'
import { Segmented } from './ui/Segmented'

const RackElevation = lazy(() => import('./RackElevation'))

export function LazyRackElevation(props: RackElevationProps) {
  return (
    <Suspense fallback={<p className={hint}>Memuat elevasi rak…</p>}>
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
    <div>
      <label className={labelCls}>
        {label}
        <input
          name={name}
          className={cx(input, !valid && 'border-(--color-error)')}
          type="number"
          min={min}
          max={max}
          step="1"
          placeholder={placeholder}
          value={txt}
          onChange={(e) => {
            const next = e.target.value
            setTxt(next)
            const t = next.trim()
            if (t === '') { onCommit(undefined); return }
            const n = Number(t)
            if (Number.isInteger(n) && n >= min && n <= max) onCommit(n)
          }}
        />
      </label>
      {!valid && <p className={err}>Harus bilangan bulat {min}–{max}</p>}
    </div>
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
      <summary className={summary}>
        <span>Rak{rName ? ` · ${formatRackSummary(p)}` : ''}</span>
        {hasErr && <AlertTriangle aria-hidden="true" className="ml-1 size-4 shrink-0 text-(--color-error)" />}
      </summary>
      <div className="space-y-2 pt-1">
        <label className={labelCls}>
          Nama rak
          <input
            name="rack"
            list={datalistId}
            maxLength={MAX_RACK_NAME}
            className={input}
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

        <div className={grid2}>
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

        <div>
          <div className={labelCls}>Sisi rak</div>
          <Segmented
            label="Sisi pemasangan rak"
            value={rackFaceOf(p)}
            onChange={(v: RackFace) => updateDevice(p.id, { rackFace: v === 'front' ? undefined : 'rear' })}
            size="sm"
            block
            className="mt-1"
            options={[
              { value: 'front' as const, label: 'Depan' },
              { value: 'rear' as const, label: 'Belakang' },
            ]}
          />
        </div>

        {rName && (
          <div className="border-t border-(--color-border) pt-2">
            <LazyRackElevation
              building={p.building}
              rack={rName}
              devices={allProps}
              links={data.links}
              selectedId={p.id}
              onSelect={onSelectDevice}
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
  const serverRoom = isServerRoom(room)
  const [chosen, setChosen] = useState<string>('')

  if (!serverRoom && roomRacks.length === 0) return null

  const activeRack = roomRacks.find((r) => r.key === chosen) ?? roomRacks[0] ?? null
  const hasErr = roomRacks.some((r) => r.overlaps.length > 0 || r.overflows.length > 0)

  return (
    <details className="group mt-2 text-caption" open>
      <summary className={summary}>
        <span>Rak{roomRacks.length > 0 ? ` · ${roomRacks.length} rak` : ''}</span>
        {hasErr && <AlertTriangle aria-hidden="true" className="ml-1 size-4 shrink-0 text-(--color-error)" />}
      </summary>
      <div className="space-y-2 pt-1">
        {roomRacks.length === 0 ? (
          <p className={hint}>Belum ada perangkat dengan nama rak di ruangan ini. Pilih perangkat lalu isi bagian Rak.</p>
        ) : (
          <>
            {roomRacks.length > 1 && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Pilih rak">
                {roomRacks.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    aria-pressed={activeRack?.key === r.key}
                    className={cx(
                      'cursor-pointer rounded-ctl border px-2 py-0.5 text-micro font-title transition-colors duration-(--motion-dur-fast)',
                      activeRack?.key === r.key
                        ? 'border-(--color-accent) bg-(--color-accent-fill) text-(--color-on-fill)'
                        : 'border-(--color-border) bg-(--color-bg) text-(--color-fg) hover:bg-(--color-surface)',
                    )}
                    onClick={() => setChosen(r.key)}
                  >
                    {r.rack}
                  </button>
                ))}
              </div>
            )}
            {activeRack && (
              <LazyRackElevation
                building={room.building}
                rack={activeRack.rack}
                devices={allProps}
                links={data.links}
                onSelect={onSelectDevice}
              />
            )}
          </>
        )}
      </div>
    </details>
  )
}
