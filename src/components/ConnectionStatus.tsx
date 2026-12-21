import { Badge } from '../ui'
import { cn } from '../ui/cn'
import { Loader2, WifiOff } from '../icons'
import { useSync } from '../collab'
import { useLive } from '../live'
import { pendingCount, usePending } from '../pending'
import { useOffline } from '../offlineEdits'
import { useMapStore } from '../store'

// Satu indikator koneksi global: sinkron kolaborasi (WebSocket) + status live (poll ping). Kosong saat semuanya sehat.
export function ConnectionStatus() {
  const sync = useSync((s) => s.status)
  const ok = useLive((s) => s.ok)
  const enabled = useLive((s) => s.enabled)
  const stale = useLive((s) => s.stale)
  const hasDetail = useMapStore((s) => s.inspecting && s.selectedId !== null)
  // Offline: aksi HTTP yang antre + edit Yjs lokal sejak putus = perubahan yang menunggu koneksi
  const waiting = usePending((s) => pendingCount(s)) + useOffline((s) => s.count)
  const msg = sync === 'offline' ? (waiting ? `${waiting} perubahan menunggu koneksi` : 'Offline: perubahan belum tersinkron')
    : sync === 'connecting' ? 'Menyambung ke server…'
      : !ok ? 'Status perangkat terputus'
        : enabled && stale ? 'Status perangkat tertunda' : ''
  const bad = sync === 'offline'
  return (
    // role=status tetap ada di DOM supaya pembaca layar mengumumkan perubahannya
    // Posisi: di bawah PhoneChips di ponsel; di bawah pil judul & di kiri DeviceDetail / rail kanan di desktop
    <div
      role="status"
      className={cn(
        'pointer-events-none absolute z-map-overlay phone:top-16 phone:right-4 wide:top-14',
        hasDetail ? 'wide:right-104' : 'wide:right-17',
      )}
    >
      {msg && (
        <Badge
          variant={bad ? 'error' : 'warning'}
          label={msg}
          icon={sync === 'connecting' ? <Loader2 size={16} className="shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <WifiOff size={16} aria-hidden="true" />}
        />
      )}
    </div>
  )
}
