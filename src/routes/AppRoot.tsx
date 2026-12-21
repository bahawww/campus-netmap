import { Suspense, useEffect, type ReactNode } from 'react'
import { startAlarms } from '../alarms'
import { setSiteLabels } from '../labels'
import { startLive } from '../live'
import { useDataStore } from '../dataStore'
import { startMetrics } from '../metrics/client'
import { startNotifications } from '../notifications'
import { registerOfflinePwa } from '../offlinePwa'
import Shell, { ShellFrame } from '../shell/Shell'
import { LayerProvider } from '../ui'
import { PanelSkeleton } from '../components/Skeletons'
import { useTabGlide } from '../components/Glide'
import { useSkeletonHandoff } from '../components/SkeletonHandoff'
import { MAX_VISIBLE, Toaster } from '../toast'
import { usePhone } from '../shell/phone'
import { PAGES } from './screens'
import { RouterBridge } from './RouterBridge'

// Akar klien untuk semua halaman app/(shell)/** dan app/not-found.tsx, dipasang sekali di layout: data, live, metrik, dan alarm
// mulai sekali; chrome (sidebar, topbar, palette, navbar bawah) tidak remount saat pindah halaman, halaman hanya mengganti isi.
export default function AppRoot({ children }: { children: ReactNode }) {
  const phone = usePhone()
  useEffect(() => {
    registerOfflinePwa()
    setSiteLabels(useDataStore.getState().data?.site)
    const unsubSite = useDataStore.subscribe((s) => setSiteLabels(s.data?.site))
    void useDataStore.getState().load(); startLive(); startMetrics(); startAlarms(); startNotifications()
    return unsubSite
  }, [])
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
  useSkeletonHandoff() // transisi halus dari skeleton ke konten asli
  const fallback = <Shell crumbs={[{ label: 'Jaringan kampus' }]}><PanelSkeleton /></Shell>
  // Ponsel: toast di atas navbar bawah, supaya toast alarm yang menetap tidak menutupi navigasi
  // Toast sekali untuk semua halaman, di luar Suspense supaya tetap ada saat chunk dimuat
  return (
    <>
    {/* useSearchParams butuh Suspense; bridge tidak merender apa pun */}
    <Suspense fallback={null}><RouterBridge /></Suspense>
    <ShellFrame><Suspense fallback={fallback}>{children}</Suspense></ShellFrame>
    <LayerProvider toast={{ maxVisible: MAX_VISIBLE, inset: phone ? { bottom: 64 } : undefined }}>
      <Toaster />
    </LayerProvider>
    </>
  )
}
