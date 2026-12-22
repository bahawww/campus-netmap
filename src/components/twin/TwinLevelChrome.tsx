// Penghubung Digital twin 2 level ke halaman: breadcrumb, kartu status gedung (level Kampus), legenda, dan nada lantai.
// Data dari store peta, status live, dan telemetri; komponen tampilan ada di CampusBuildingCard/TwinBreadcrumb/TwinLegend.
import { useMemo } from 'react'
import type { Data } from '../../dataStore'
import { CAMPUS } from '../../labels'
import { useLiveDevices } from '../../live'
import { navigate } from '../../router'
import { useMapStore } from '../../store'
import { deviceClients, deviceTelemetryStatus, useTelemetry, type DeviceTelemetryStatus, type TelemetrySnapshot } from '../../telemetry'
import { TONE_WORD, breadcrumb, buildingCode, countStatus, floorWords, worstTone, type TwinLevel, type TwinTone } from '../../twinLevel'
import type { DeviceProps } from '../../types'
import { CampusBuildingCard } from './CampusBuildingCard'
import { TwinBreadcrumb } from './TwinBreadcrumb'
import { TwinHint, TwinLegend } from './TwinLegend'

type Live = ReturnType<typeof useLiveDevices>
interface DevSt { p: DeviceProps; st: DeviceTelemetryStatus }

const statusesOf = (data: Data, bid: string, live: Live, t: TelemetrySnapshot): DevSt[] =>
  data.devices.features.filter((f) => f.properties.building === bid).map((f) => ({ p: f.properties, st: deviceTelemetryStatus(f.properties, live, t) }))

/** Nada tiap lantai gedung (untuk titik status di tombol lantai). */
export function useFloorTones(data: Data | null | undefined, buildingId: string): Record<number, TwinTone> | undefined {
  const live = useLiveDevices()
  const telemetry = useTelemetry()
  return useMemo(() => {
    const building = buildingId && data ? data.buildings.find((b) => b.id === buildingId) : undefined
    if (!data || !building) return undefined
    const ds = statusesOf(data, building.id, live, telemetry)
    return Object.fromEntries(building.floors.map((f) => [f.level, worstTone(countStatus(ds.filter((d) => d.p.level === f.level).map((d) => d.st)))]))
  }, [data, buildingId, live, telemetry])
}

/** Breadcrumb "Kampus Polines > LTT > Lantai 1": Kampus = keluar gedung. */
export function TwinCrumbs({ data }: { data: Data }) {
  const buildingId = useMapStore((s) => s.buildingId), level = useMapStore((s) => s.level)
  const b = buildingId ? data.buildings.find((x) => x.id === buildingId) : undefined
  const floor = b?.floors.find((f) => f.level === level)
  const crumbs = breadcrumb(CAMPUS.short, b ? { code: buildingCode(b.name) } : null, floor ? floor.name.trim() : null)
  return (
    <span className="pointer-events-auto inline-flex min-w-0">
      <TwinBreadcrumb
        crumbs={crumbs}
        onNavigate={(t) => {
          const ms = useMapStore.getState()
          if (t === 'kampus') ms.setBuilding('')
          else if (t === 'gedung' && ms.selectedId) ms.select(null)
        }}
      />
    </span>
  )
}

/** Kartu status gedung yang dipilih satu klik di level Kampus. Kosong bila tidak ada pilihan atau sudah masuk gedung. */
export function CampusCardSlot({ data, variant }: { data: Data; variant: 'panel' | 'sheet' }) {
  const campusSel = useMapStore((s) => s.campusSel), buildingId = useMapStore((s) => s.buildingId)
  const live = useLiveDevices()
  const telemetry = useTelemetry()
  const b = !buildingId && campusSel ? data.buildings.find((x) => x.id === campusSel) : undefined
  const props = useMemo(() => {
    if (!b) return null
    const ds = statusesOf(data, b.id, live, telemetry)
    const floors = [...b.floors].sort((p, q) => q.level - p.level).map((f) => {
      const w = floorWords(ds.filter((d) => d.p.level === f.level).map((d) => ({ name: d.p.name, type: d.p.type, status: d.st })))
      return { level: f.level, name: f.name.trim(), text: w.text, tone: w.tone }
    })
    const c = countStatus(ds.map((d) => d.st))
    const worst = ds.find((d) => d.st === 'down') ?? ds.find((d) => d.st === 'warn')
    const headline = worst ? { tone: (worst.st === 'down' ? 'down' : 'warn') as TwinTone, word: TONE_WORD[worst.st === 'down' ? 'down' : 'warn'], text: worst.p.name } : null
    const aps = ds.filter((d) => d.p.type === 'ap')
    const apOff = aps.filter((d) => d.st === 'down' || d.st === 'none').length
    let clients = 0, hasClients = false
    for (const d of aps) { const cl = deviceClients(d.p.id, telemetry); if (cl?.clients != null) { clients += cl.clients; hasClients = true } }
    const stats = [
      { label: 'AP terputus', value: String(apOff) },
      ...(hasClients ? [{ label: 'Klien Wi-Fi', value: String(clients) }] : []),
      { label: 'Bermasalah', value: String(c.down + c.warn) },
    ]
    return { code: buildingCode(b.name), floors, devices: c.total, alarms: c.down + c.warn, headline, stats }
  }, [b, data, live, telemetry])
  if (!b || !props) return null
  const enter = (lv?: number) => { const ms = useMapStore.getState(); ms.setBuilding(b.id); if (lv !== undefined) useMapStore.getState().setLevel(lv) }
  return (
    <CampusBuildingCard
      {...props}
      variant={variant}
      onEnter={() => enter()}
      onOpenAlarm={() => navigate('/alarm')}
      onClose={() => useMapStore.getState().setCampusSel(null)}
      onFloor={(lv) => enter(lv)}
    />
  )
}

/** Legenda status + petunjuk interaksi di kiri bawah peta. */
export function TwinLegendDock({ data }: { data: Data }) {
  const buildingId = useMapStore((s) => s.buildingId), showLinks = useMapStore((s) => s.showLinks)
  const telemetry = useTelemetry()
  const level: TwinLevel = buildingId ? 'gedung' : 'kampus'
  const showClients = useMemo(() => !!buildingId && data.devices.features.some((f) => f.properties.building === buildingId && f.properties.type === 'ap' && deviceClients(f.properties.id, telemetry)?.clients != null), [buildingId, data, telemetry])
  return (
    <div className="pointer-events-none flex min-w-0 flex-col items-start gap-2">
      <TwinHint level={level} />
      <TwinLegend level={level} showClients={showClients} showLinks={showLinks} />
    </div>
  )
}
