import { Loader2, WifiOff } from 'lucide-react'
import { useSync } from '../../collab'
import { useLive } from '../../live'

// Satu indikator koneksi global: sinkron kolaborasi (WebSocket) + status live (poll ping). Kosong saat semuanya sehat.
export function ConnectionStatus() {
  const sync = useSync((s) => s.status)
  const ok = useLive((s) => s.ok)
  const enabled = useLive((s) => s.enabled)
  const stale = useLive((s) => s.stale)
  const msg = sync === 'offline' ? 'Offline: perubahan belum tersinkron'
    : sync === 'connecting' ? 'Menyambung ke server…'
      : !ok ? 'Status live terputus'
        : enabled && stale ? 'Status live basi' : ''
  const bad = sync === 'offline'
  return (
    // role=status tetap ada di DOM supaya pembaca layar mengumumkan perubahannya
    <div role="status" className="pointer-events-none absolute top-3 right-16 z-8">
      {msg && (
        <span
          style={bad ? { backgroundColor: 'var(--status-down-bg)', color: 'var(--status-down-fg)', borderColor: 'var(--status-down-border)' } : { backgroundColor: 'var(--status-warn-bg)', color: 'var(--status-warn-fg)', borderColor: 'var(--status-warn-border)' }}
          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold shadow-md"
        >
          {sync === 'connecting' ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <WifiOff className="size-3.5" aria-hidden="true" />}
          {msg}
        </span>
      )}
    </div>
  )
}
