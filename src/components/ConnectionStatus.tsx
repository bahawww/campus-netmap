import * as stylex from '@stylexjs/stylex'
import { bp } from '../styles/app.stylex'
import { Badge } from '@astryxdesign/core/Badge'
import { Loader2, WifiOff } from '../icons'
import { useSync } from '../collab'
import { useLive } from '../live'
import { pendingCount, usePending } from '../pending'
import { useOffline } from '../offlineEdits'

const kSpin = stylex.keyframes({ to: { transform: 'rotate(360deg)' } })

const styles = stylex.create({
  root: { pointerEvents: 'none', position: 'absolute', top: '0.75rem', right: '4rem', zIndex: 8 },
  spin: { flexShrink: 0, animationName: { default: kSpin, [bp.reduce]: 'none' }, animationDuration: '1s', animationTimingFunction: 'linear', animationIterationCount: 'infinite' },
})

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
    <div role="status" {...stylex.props(styles.root)}>
      {msg && (
        <Badge
          variant={bad ? 'error' : 'warning'}
          label={msg}
          icon={sync === 'connecting' ? <Loader2 size={16} {...stylex.props(styles.spin)} aria-hidden="true" /> : <WifiOff size={16} aria-hidden="true" />}
        />
      )}
    </div>
  )
}
