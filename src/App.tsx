import { Suspense, lazy, useEffect } from 'react'
import { Activity, Server, Users } from 'lucide-react'
import { startLive } from './live'
import { useDataStore } from './dataStore'
import { startMetrics } from './metrics/client'
import { navigate, useRoute } from './router'
import Shell from './shell/Shell'
import { EmptyState } from './formwork/ui'
import { PanelSkeleton } from './components/ui/Skeleton'

const DigitalTwin = lazy(() => import('./pages/DigitalTwin'))
const Overview = lazy(() => import('./pages/Overview'))
const DeviceDetail = lazy(() => import('./pages/DeviceDetail'))

// Halaman yang belum dibangun: kerangka sama, isi EmptyState
const SOON = {
  '/perangkat': { label: 'Perangkat', icon: Server, text: 'Inventaris lengkap perangkat jaringan akan tampil di sini. Untuk sekarang, buka perangkat dari tabel di Ringkasan atau dari peta.' },
  '/anomali': { label: 'Anomali AI', icon: Activity, text: 'Riwayat dan penanganan anomali akan tampil di sini. Anomali aktif sudah terlihat di Ringkasan.' },
  '/akses': { label: 'Akses', icon: Users, text: 'Pengelolaan pengguna dan peran akan pindah ke sini. Sementara itu gunakan halaman admin yang lama.' },
} as const

export default function App() {
  const path = useRoute((s) => s.path)
  useEffect(() => { void useDataStore.getState().load(); startLive(); startMetrics() }, [])
  // Tautan lama /d/<id> (label QR yang sudah tercetak): buka perangkat itu di peta penuh
  const legacy = /^\/d\/([^/]+)$/.exec(path)
  useEffect(() => { if (legacy) navigate(`/digital-twin?node=${legacy[1]}`, { replace: true }) }, [legacy?.[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  if (legacy) return null

  const detail = /^\/perangkat\/([^/]+)$/.exec(path)
  const soon = SOON[path as keyof typeof SOON]
  const fallback = <Shell crumbs={[{ label: 'Jaringan kampus' }]}><PanelSkeleton /></Shell>
  return (
    <Suspense fallback={fallback}>
      {path === '/' ? <Overview />
        : path === '/digital-twin' ? <DigitalTwin />
        : detail ? <DeviceDetail id={decodeURIComponent(detail[1])} />
        : soon ? (
          <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: soon.label }]}>
            <div className="mx-auto max-w-[1280px]"><EmptyState icon={<soon.icon className="size-5" />} title={`${soon.label} belum tersedia`} description={soon.text} action={<a href="/" onClick={(e) => { e.preventDefault(); navigate('/') }} className="text-body text-(--color-accent) hover:underline">Kembali ke Ringkasan</a>} /></div>
          </Shell>
        ) : (
          <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Tidak ditemukan' }]}>
            <div className="mx-auto max-w-[1280px]"><EmptyState title="Halaman tidak ditemukan" description={`Tidak ada halaman di ${path}.`} action={<a href="/" onClick={(e) => { e.preventDefault(); navigate('/') }} className="text-body text-(--color-accent) hover:underline">Kembali ke Ringkasan</a>} /></div>
          </Shell>
        )}
    </Suspense>
  )
}
