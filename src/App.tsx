import { Suspense, lazy, useEffect } from 'react'
import { startAlarms } from './alarms'
import { startLive } from './live'
import { useDataStore } from './dataStore'
import { startMetrics } from './metrics/client'
import { navigate, useRoute } from './router'
import Shell from './shell/Shell'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { PanelSkeleton } from './components/Skeletons'
import { useTabGlide } from './components/Glide'
import { MAX_VISIBLE, Toaster } from './toast'
import { Theme } from '@astryxdesign/core/theme'
import { InternationalizationProvider } from '@astryxdesign/core/i18n'
import { idID } from './astryx-id'
import { LayerProvider } from '@astryxdesign/core/Layer'
import { themes, defaultThemeSlug } from './astryx-themes'
import { useTheme } from './theme'

const DigitalTwin = lazy(() => import('./pages/DigitalTwin'))
const Overview = lazy(() => import('./pages/Overview'))
// Halaman cek fondasi Astryx: hanya dev, jadi di-tree-shake dari build produksi
const AstryxSmoke = import.meta.env.DEV ? lazy(() => import('./pages/AstryxSmoke')) : null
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
  const mode = useTheme((s) => s.mode) // light | dark | system, sama dengan kelas .dark di src/theme.ts
  useEffect(() => { void useDataStore.getState().load(); startLive(); startMetrics(); startAlarms() }, [])
  useTabGlide() // M3: garis bawah tab meluncur di semua halaman
  // Tautan lama /d/<id> (label QR yang sudah tercetak): buka perangkat itu di peta penuh
  const legacy = /^\/d\/([^/]+)$/.exec(path)
  useEffect(() => { if (legacy) navigate(`/digital-twin?node=${legacy[1]}`, { replace: true }) }, [legacy?.[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  if (legacy) return null

  // Perangkat, Alarm, Laporan, Akses: panel terbelah, /perangkat/:id, /alarm/:id, /laporan/:gedung, /akses/:pengguna membuka halaman yang sama dengan item terpilih
  const detail = /^\/perangkat\/([^/]+)$/.exec(path)
  const alarmDetail = /^\/alarm\/([^/]+)$/.exec(path)
  const reportDetail = /^\/laporan\/([^/]+)$/.exec(path)
  const userDetail = /^\/akses\/([^/]+)$/.exec(path)
  // Layar dinding tanpa Shell, termasuk saat chunk-nya dimuat
  const fallback = path === '/dinding' ? null : <Shell crumbs={[{ label: 'Jaringan kampus' }]}><PanelSkeleton /></Shell>
  // Toast sekali untuk semua halaman, di luar Suspense supaya tetap ada saat chunk dimuat
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={mode}>
    {/* Katalog id-ID menerjemahkan string bawaan Astryx (Wajib, tanggal, dialog) */}
    <InternationalizationProvider locale="id-ID" messages={{ 'id-ID': idID }}>
    <Suspense fallback={fallback}>
      {AstryxSmoke && path === '/__astryx' ? <AstryxSmoke />
        : path === '/' ? <Overview />
        : path === '/digital-twin' ? <DigitalTwin />
        : path === '/perangkat' || detail ? <Devices id={detail ? decodeURIComponent(detail[1]) : undefined} />
        : path === '/anomali' ? <Anomalies />
        : path === '/akses' || userDetail ? <Access user={userDetail ? decodeURIComponent(userDetail[1]) : undefined} />
        : path === '/akun' ? <Account />
        : path === '/pemantauan' ? <Monitoring />
        : path === '/alarm' || alarmDetail ? <Alarms id={alarmDetail ? decodeURIComponent(alarmDetail[1]) : undefined} />
        : path === '/laporan' || reportDetail ? <Laporan building={reportDetail ? decodeURIComponent(reportDetail[1]) : undefined} />
        : path === '/dinding' ? <Kiosk />
        : (
          <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Tidak ditemukan' }]}>
            <div className="mx-auto max-w-[1280px]"><EmptyState title="Halaman tidak ditemukan" description={`Tidak ada halaman di ${path}.`} actions={<a href="/" onClick={(e) => { e.preventDefault(); navigate('/') }} className="text-body text-(--color-accent) hover:underline">Kembali ke Ringkasan</a>} /></div>
          </Shell>
        )}
    </Suspense>
    <LayerProvider toast={{ maxVisible: MAX_VISIBLE }}>
      <Toaster />
    </LayerProvider>
    </InternationalizationProvider>
    </Theme>
  )
}
