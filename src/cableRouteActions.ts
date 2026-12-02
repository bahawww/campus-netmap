// Aksi rute kabel (store + UI); algoritma murni ada di ./cableRoute agar dataStore bisa memakainya tanpa impor melingkar
import type { EditorAction } from './editorActions'
import { useDataStore } from './dataStore'
import { useEditor } from './editorStore'
import { useMapStore } from './store'
import { toast } from './components/ui/Toast'

export function runAutoRoute(ids: string[]) {
  if (!ids.length) return
  const { routed, skipped } = useDataStore.getState().autoRouteLinks(ids)
  if (routed > 0 && skipped > 0) {
    toast.info(`${routed} kabel dirutekan, ${skipped} dilewati (antar lantai/gedung)`)
  } else if (routed > 0) {
    toast.success(`${routed} kabel dirutekan`)
  } else if (skipped > 0) {
    toast.warning(`0 kabel dirutekan, ${skipped} dilewati (antar lantai/gedung)`)
  }
}

export function runAutoRouteFloor() {
  const data = useDataStore.getState().data
  if (!data) return
  const { buildingId, level } = useMapStore.getState()
  const bid = buildingId || data.buildings[0]?.id
  const devIds = new Set(
    data.devices.features.filter((f) => f.properties.building === bid && f.properties.level === level).map((f) => f.properties.id),
  )
  const ids = data.links.filter((l) => devIds.has(l.a) && devIds.has(l.b)).map((l) => l.id)
  if (!ids.length) {
    toast.info('Tidak ada kabel di lantai ini')
    return
  }
  runAutoRoute(ids)
}

export const cableRouteActions: EditorAction[] = [
  {
    id: 'link-autoroute',
    label: 'Rute kabel lewat koridor',
    group: 'Jaringan',
    keywords: 'kabel rute koridor otomatis autoroute',
    menu: true,
    enabled: () => {
      const data = useDataStore.getState().data
      const sel = useEditor.getState().selectedIds
      return !!data && sel.some((id) => data.links.some((l) => l.id === id))
    },
    run: () => {
      const data = useDataStore.getState().data
      if (!data) return
      const sel = new Set(useEditor.getState().selectedIds)
      const ids = data.links.filter((l) => sel.has(l.id)).map((l) => l.id)
      runAutoRoute(ids)
    },
  },
  {
    id: 'link-autoroute-floor',
    label: 'Rutekan semua kabel di lantai ini',
    group: 'Jaringan',
    keywords: 'kabel rute koridor semua lantai autoroute',
    enabled: () => {
      const data = useDataStore.getState().data
      if (!data) return false
      const { buildingId, level } = useMapStore.getState()
      const bid = buildingId || data.buildings[0]?.id
      const devIds = new Set(
        data.devices.features.filter((f) => f.properties.building === bid && f.properties.level === level).map((f) => f.properties.id),
      )
      return data.links.some((l) => devIds.has(l.a) && devIds.has(l.b))
    },
    run: runAutoRouteFloor,
  },
]
