import { Suspense, lazy, useEffect } from 'react'
import { startAlarms } from './alarms'
import { startLive } from './live'
import { useDataStore } from './dataStore'
import { startMetrics } from './metrics/client'
import { navigate, useRoute } from './router'
import Shell from './shell/Shell'
import { EmptyState } from './components/ui/EmptyState' // bukan formwork/ui: itu menyeret recharts ke bundel awal
import { PanelSkeleton } from './components/ui/Skeleton'
import { Toaster } from './components/ui/Toast'

const DigitalTwin = lazy(() => import('./pages/DigitalTwin'))
const Overview = lazy(() => import('./pages/Overview'))
const DeviceDetail = lazy(() => import('./pages/DeviceDetail'))
const Devices = lazy(() => import('./pages/Devices'))
const Anomalies = lazy(() => import('./pages/Anomalies'))
const Access = lazy(() => import('./pages/Access'))
const Account = lazy(() => import('./pages/Account'))
const Monitoring = lazy(() => import('./pages/Monitoring'))
const Alarms = lazy(() => import('./pages/Alarms'))
const Laporan = lazy(() => import('./pages/Laporan'))
const Kiosk = lazy(() => import('./pages/Kiosk'))

export default function App() {
  const path = useRoute((s) => s.path)
  useEffect(() => { void useDataStore.getState().load(); startLive(); startMetrics(); startAlarms() }, [])
  // Tautan lama /d/<id> (label QR yang sudah tercetak): buka perangkat itu di peta penuh
  const legacy = /^\/d\/([^/]+)$/.exec(path)
  useEffect(() => { if (legacy) navigate(`/digital-twin?node=${legacy[1]}`, { replace: true }) }, [legacy?.[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  if (legacy) return null

  const detail = /^\/perangkat\/([^/]+)$/.exec(path)
  // Layar dinding tanpa Shell, termasuk saat chunk-nya dimuat
  const fallback = path === '/dinding' ? null : <Shell crumbs={[{ label: 'Jaringan kampus' }]}><PanelSkeleton /></Shell>
  // Toast sekali untuk semua halaman, di luar Suspense supaya tetap ada saat chunk dimuat
  return (
    <>
    <Suspense fallback={fallback}>
      {path === '/' ? <Overview />
        : path === '/digital-twin' ? <DigitalTwin />
        : detail ? <DeviceDetail id={decodeURIComponent(detail[1])} />
        : path === '/perangkat' ? <Devices />
        : path === '/anomali' ? <Anomalies />
        : path === '/akses' ? <Access />
        : path === '/akun' ? <Account />
        : path === '/pemantauan' ? <Monitoring />
        : path === '/alarm' ? <Alarms />
        : path === '/laporan' ? <Laporan />
        : path === '/dinding' ? <Kiosk />
        : (
          <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Tidak ditemukan' }]}>
            <div className="mx-auto max-w-[1280px]"><EmptyState title="Halaman tidak ditemukan" description={`Tidak ada halaman di ${path}.`} action={<a href="/" onClick={(e) => { e.preventDefault(); navigate('/') }} className="text-body text-(--color-accent) hover:underline">Kembali ke Ringkasan</a>} /></div>
          </Shell>
        )}
    </Suspense>
    <Toaster />
    </>
  )
}
