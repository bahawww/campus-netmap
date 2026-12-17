import { Suspense, lazy, useEffect, useState, type ComponentType } from 'react'
import * as stylex from '@stylexjs/stylex'
import { startAlarms } from './alarms'
import { startLive } from './live'
import { useDataStore } from './dataStore'
import { startMetrics } from './metrics/client'
import { navigate, useRoute } from './router'
import Shell, { ShellFrame } from './shell/Shell'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { PanelSkeleton } from './components/Skeletons'
import { useTabGlide } from './components/Glide'
import { MAX_VISIBLE, Toaster } from './toast'
import { Theme } from '@astryxdesign/core/theme'
import { InternationalizationProvider } from '@astryxdesign/core/i18n'
import { idID } from './astryx-id'
import { LayerProvider } from '@astryxdesign/core/Layer'
import { usePhone } from './shell/phone'
import { themes, defaultThemeSlug } from './astryx-themes'
import { useTheme } from './theme'
import { bp, c } from './styles/app.stylex'
import { t } from './styles/ui'
import { EmptyFigure } from './components/EmptyFigure'

// Halaman dimuat malas lalu di-prefetch saat idle. Halaman yang chunk-nya sudah ada dirender langsung, bukan lewat React.lazy:
// lazy tetap suspend sekali pada render pertamanya, dan fallback (Shell + skeleton) ditahan React ~300 ms, jadi tiap halaman yang
// pertama dibuka berkedip skeleton di tengah transisi walau chunk-nya sudah terunduh.
function page<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  let Ready: ComponentType<P> | undefined
  const preload = () => load().then((m) => { Ready = m.default; return m })
  const Lazy = lazy(preload)
  // Dipilih sekali per mount: berganti tipe di tengah jalan akan me-remount halaman dan membuang state-nya
  function Page(props: P) {
    const [C] = useState<ComponentType<P>>(() => Ready ?? Lazy)
    return <C {...props} />
  }
  return Object.assign(Page, { preload })
}
const DigitalTwin = page(() => import('./screens/DigitalTwin'))
const Overview = page(() => import('./screens/Overview'))
// Halaman cek fondasi Astryx: hanya dev, jadi di-tree-shake dari build produksi
const AstryxSmoke = import.meta.env.DEV ? lazy(() => import('./screens/AstryxSmoke')) : null
const Devices = page(() => import('./screens/Devices'))
const Access = page(() => import('./screens/Access'))
const Account = page(() => import('./screens/Account'))
const Monitoring = page(() => import('./screens/Monitoring'))
const Alarms = page(() => import('./screens/Alarms'))
const Laporan = page(() => import('./screens/Laporan'))
const PAGES = [Overview, Devices, Monitoring, Laporan, DigitalTwin, Alarms, Access, Account] // urutan prefetch: yang paling sering dibuka dulu

export default function App() {
  const path = useRoute((s) => s.path)
  const mode = useTheme((s) => s.mode) // light | dark | system, sama dengan kelas .dark di src/theme.ts
  const phone = usePhone()
  useEffect(() => { void useDataStore.getState().load(); startLive(); startMetrics(); startAlarms() }, [])
  useEffect(() => {
    // Satu chunk per jeda idle agar tidak berebut dengan render halaman pertama
    const queue = PAGES.map((p) => p.preload)
    let id = 0
    const next = () => { const load = queue.shift(); if (load) void load().then(schedule, schedule) }
    const schedule = () => { id = typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(next, { timeout: 4000 }) : window.setTimeout(next, 300) }
    schedule()
    return () => { queue.length = 0; if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(id); else window.clearTimeout(id) }
  }, [])
  useTabGlide() // M3: garis bawah tab meluncur di semua halaman
  // Tautan lama /d/<id> (label QR yang sudah tercetak): buka perangkat itu di peta penuh
  const legacy = /^\/d\/([^/]+)$/.exec(path)
  useEffect(() => { if (legacy) navigate(`/digital-twin?node=${legacy[1]}`, { replace: true }) }, [legacy?.[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  // Halaman Anomali sudah dihapus (2026-12-11): tautan lama /anomali dialihkan ke Digital twin
  const goneAnomali = path === '/anomali'
  useEffect(() => { if (goneAnomali) navigate('/digital-twin', { replace: true }) }, [goneAnomali])
  // Halaman Log/Syslog sudah dihapus (2026-12-15): tautan lama /log dialihkan ke Ringkasan
  const goneLog = path === '/log'
  useEffect(() => { if (goneLog) navigate('/', { replace: true }) }, [goneLog])
  if (legacy || goneAnomali || goneLog) return null

  // Perangkat, Alarm, Laporan, Akses: panel terbelah, /perangkat/:id, /alarm/:id, /laporan/:gedung, /akses/:pengguna membuka halaman yang sama dengan item terpilih
  const detail = /^\/perangkat\/([^/]+)$/.exec(path)
  const alarmDetail = /^\/alarm\/([^/]+)$/.exec(path)
  const reportDetail = /^\/laporan\/([^/]+)$/.exec(path)
  const userDetail = /^\/akses\/([^/]+)$/.exec(path)
  const fallback = <Shell crumbs={[{ label: 'Jaringan kampus' }]}><PanelSkeleton /></Shell>
  const routes = (
    <Suspense fallback={fallback}>
      {AstryxSmoke && path === '/__astryx' ? <AstryxSmoke />
        : path === '/' ? <Overview />
        : path === '/digital-twin' ? <DigitalTwin />
        : path === '/perangkat' || detail ? <Devices id={detail ? decodeURIComponent(detail[1]) : undefined} />
        : path === '/akses' || userDetail ? <Access user={userDetail ? decodeURIComponent(userDetail[1]) : undefined} />
        : path === '/akun' ? <Account />
        : path === '/pemantauan' ? <Monitoring />
        : path === '/alarm' || alarmDetail ? <Alarms id={alarmDetail ? decodeURIComponent(alarmDetail[1]) : undefined} />
        : path === '/laporan' || reportDetail ? <Laporan building={reportDetail ? decodeURIComponent(reportDetail[1]) : undefined} />
        : (
          <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Tidak ditemukan' }]}>
            <div {...stylex.props(styles.wrap)}><EmptyState icon={<EmptyFigure name="Query" label="Query: halaman tidak ditemukan" page />} title="Halaman tidak ditemukan" description={`Tidak ada halaman di ${path}.`} actions={<a href="/" onClick={(e) => { e.preventDefault(); navigate('/') }} {...stylex.props(t.body, styles.back)}>Kembali ke Ringkasan</a>} /></div>
          </Shell>
        )}
    </Suspense>
  )
  // Ponsel: toast di atas navbar bawah, supaya toast alarm yang menetap tidak menutupi navigasi
  // Toast sekali untuk semua halaman, di luar Suspense supaya tetap ada saat chunk dimuat
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={mode}>
    {/* Katalog id-ID menerjemahkan string bawaan Astryx (Wajib, tanggal, dialog) */}
    <InternationalizationProvider locale="id-ID" messages={{ 'id-ID': idID }}>
    {/* Chrome (sidebar, topbar, palette) dipasang sekali; halaman hanya mengganti isi. Halaman cek Astryx tanpa frame. */}
    {path === '/__astryx' ? routes : <ShellFrame>{routes}</ShellFrame>}
    <LayerProvider toast={{ maxVisible: MAX_VISIBLE, inset: phone ? { bottom: 64 } : undefined }}>
      <Toaster />
    </LayerProvider>
    </InternationalizationProvider>
    </Theme>
  )
}

const styles = stylex.create({
  wrap: { marginInline: 'auto', maxWidth: 1440 },
  back: { color: c.accent, textDecorationLine: { default: null, ':hover': { default: null, [bp.hover]: 'underline' } } },
})
