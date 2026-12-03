import * as Y from 'yjs'
import { logArr, maps, useMe, useSync, type LogEntry } from './collab'
import { useMapStore } from './store'
import { toast } from './components/ui/Toast'

// Penolakan edit Yjs dari server: toast ke pengirimnya saja, lalu kedip merah di peta

// Terbang = pindah ke gedung/lantai entitas (nilai sudah direvert, jadi lokasi yang benar)
function flyTo([kind, key]: [string, string]) {
  const v = (maps as Record<string, Y.Map<unknown>>)[kind]?.get(key) as { properties?: { building: string; level: number } } | undefined
  const p = v?.properties
  if (p) useMapStore.getState().select(kind === 'devices' ? key : null, p.level, p.building)
}

// Entri baru saja, bukan riwayat saat sambung (sebelum sinkron pertama, riwayat ikut masuk)
logArr.observe((ev) => {
  if (!useSync.getState().synced) return
  const me = useMe.getState().username
  if (!me) return
  for (const d of ev.changes.delta) for (const e of (d.insert ?? []) as LogEntry[]) {
    if (e?.u !== 'server' || e.by !== me || !e.k?.length) continue
    const first = e.k[0]
    toast.error(e.x, { action: { label: 'Lihat', onClick: () => flyTo(first) } })
    useMapStore.getState().flashRejected(e.k.map(([, key]) => key))
  }
})
