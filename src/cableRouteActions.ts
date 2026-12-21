// Aksi rute kabel (store + UI); algoritma murni ada di ./cableRoute agar dataStore bisa memakainya tanpa impor melingkar
import type { EditorAction } from './editorActions'
import { useDataStore } from './dataStore'
import { useEditor } from './editorStore'
import { useMapStore } from './store'
import { toast } from './toast'

export function runAutoRoute(ids: string[]) {
  if (!ids.length) return
  const links = new Map((useDataStore.getState().data?.links ?? []).map((l) => [l.id, l]))
  const wired = ids.filter((id) => links.get(id)?.kind !== 'wireless')
  if (!wired.length) return
  const { routed, crossFloor, failed } = useDataStore.getState().autoRouteLinks(wired)
  const why = [crossFloor && `${crossFloor} antar lantai/gedung`, failed && `${failed} tak menemukan jalur`].filter(Boolean).join(', ')
  if (!why) toast.success(`${routed} kabel dirutekan`)
  else if (routed) toast.info(`${routed} kabel dirutekan; dilewati: ${why}`)
  else toast.warning(`Tidak ada kabel yang dirutekan (${why})`)
}

// Kabel dalam satu lantai (bukan antar lantai/gedung) di antara ids; hanya ini yang bisa dirutekan
function intraFloorLinks(linkIds?: Set<string>) {
  const data = useDataStore.getState().data
  if (!data) return []
  const dev = new Map(data.devices.features.map((f) => [f.properties.id, f.properties]))
  return data.links.filter((l) => {
    const a = dev.get(l.a), b = dev.get(l.b)
    return l.kind !== 'wireless' && (!linkIds || linkIds.has(l.id)) && !!a && !!b && a.building === b.building && a.level === b.level
  })
}

// Kabel satu lantai di lantai yang sedang dibuka
function floorLinkIds() {
  const data = useDataStore.getState().data
  if (!data) return []
  const { buildingId, level } = useMapStore.getState()
  const bid = buildingId || data.buildings[0]?.id
  const here = new Set(data.devices.features.filter((f) => f.properties.building === bid && f.properties.level === level).map((f) => f.properties.id))
  return intraFloorLinks().filter((l) => here.has(l.a)).map((l) => l.id)
}

export function runAutoRouteFloor() {
  const ids = floorLinkIds()
  if (!ids.length) return toast.info('Tidak ada kabel di lantai ini')
  runAutoRoute(ids)
}

const selectedRoutable = () => intraFloorLinks(new Set(useEditor.getState().selectedIds)).map((l) => l.id)

export const cableRouteActions: EditorAction[] = [
  {
    id: 'link-autoroute',
    label: 'Rute lewat koridor',
    group: 'Jaringan',
    keywords: 'kabel rute koridor otomatis autoroute',
    surfaces: ['menu', 'palette'],
    enabled: () => selectedRoutable().length > 0, // kabel antar lantai/gedung saja: tidak ada yang bisa dirutekan
    run: () => runAutoRoute(selectedRoutable()),
  },
  {
    id: 'link-autoroute-floor',
    surfaces: ['palette'],
    label: 'Rutekan semua kabel di lantai ini',
    group: 'Jaringan',
    keywords: 'kabel rute koridor semua lantai autoroute',
    enabled: () => floorLinkIds().length > 0,
    run: runAutoRouteFloor,
  },
]
