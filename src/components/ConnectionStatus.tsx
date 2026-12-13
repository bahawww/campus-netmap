import { Badge } from '@astryxdesign/core/Badge'
import { Loader2, WifiOff } from '../icons'
import { useSync } from '../collab'
import { useLive } from '../live'
import { pendingCount, usePending } from '../pending'
import { useOffline } from '../offlineEdits'

// Satu indikator koneksi global: sinkron kolaborasi (WebSocket) + status live (poll ping). Kosong saat semuanya sehat.
export function ConnectionStatus() {
  const sync = useSync((s) => s.status)
  const ok = useLive((s) => s.ok)
  const enabled = useLive((s) => s.enabled)
  const stale = useLive((s) => s.stale)
  // Offline: aksi HTTP yang antre + edit Yjs lokal sejak putus = perubahan yang menunggu koneksi
  const waiting = usePending((s) => pendingCount(s)) + useOffline((s) => s.count)
  const msg = sync === 'offline' ? (waiting ? `${waiting} perubahan menunggu koneksi` : 'Offline: perubahan belum tersinkron')
    : sync === 'connecting' ? 'Menyambung ke server…'
      : !ok ? 'Status perangkat terputus'
        : enabled && stale ? 'Status perangkat tertunda' : ''
  const bad = sync === 'offline'
  return (
    // role=status tetap ada di DOM supaya pembaca layar mengumumkan perubahannya
    <div role="status" className="pointer-events-none absolute top-3 right-16 z-8">
      {msg && (
        <Badge
          variant={bad ? 'error' : 'warning'}
          label={msg}
          icon={sync === 'connecting' ? <Loader2 className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <WifiOff className="size-4" aria-hidden="true" />}
        />
      )}
    </div>
  )
}
