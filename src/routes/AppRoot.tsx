import { Suspense, useEffect, type ReactNode } from 'react'
import { startAlarms } from '../alarms'
import { setSiteLabels } from '../labels'
import { startLive } from '../live'
import { useDataStore } from '../dataStore'
import { startMetrics } from '../metrics/client'
import { startNotifications } from '../notifications'
import { registerOfflinePwa } from '../offlinePwa'
import Shell, { ShellFrame } from '../shell/Shell'
import { LayerProvider, Skeleton } from '../ui'
import { PanelSkeleton } from '../components/Skeletons'
import { useTabGlide } from '../components/Glide'
import { useSkeletonHandoff } from '../components/SkeletonHandoff'
import { MAX_VISIBLE, Toaster } from '../toast'
import { usePhone } from '../shell/phone'
import { useNavRoute } from '../router'
import { PAGES } from './screens'
import { RouterBridge } from './RouterBridge'
import { resolveRoute, type RouteName } from './table'

const ROUTE_LABEL: Record<RouteName, string> = {
  overview: 'Dashboard',
  twin: 'Digital twin',
  devices: 'Perangkat',
  access: 'Akses',
  account: 'Akun saya',
  monitoring: 'Pemantauan',
  alarms: 'Alarm',
  reports: 'Laporan',
}

function readSideHidden(): boolean {
  try { return localStorage.getItem('side.hidden') === '1' } catch { return false }
}

// Kerangka muat chunk halaman: menyamai bentuk dan padding tiap keluarga rute (penuh/twin, terbelah, atau halaman standar)
// supaya topbar, garis batas, dan kepala halaman tidak melompat saat chunk rute tiba.
function RouteFallback() {
  const { path, search } = useNavRoute()
  const match = resolveRoute(path)
  const name = match?.name
  const label = name ? ROUTE_LABEL[name] : 'Jaringan kampus'
  const crumbs = name ? [{ label: 'Campus NetMap', href: '/' }, { label }] : [{ label: 'Jaringan kampus' }]

  if (name === 'twin') {
    const topo = new URLSearchParams(search).get('view') === 'topologi'
    const hidden = readSideHidden()
    return (
      <Shell crumbs={crumbs} bleed>
        <div className="flex h-full">
          {!hidden && (
            <div className="h-full w-72 shrink-0 border-r border-line bg-canvas phone:hidden">
              <PanelSkeleton />
            </div>
          )}
          <div className={topo ? 'flex-1 bg-surface-subtle' : 'flex-1 bg-map-ground'} />
        </div>
      </Shell>
    )
  }

  if (name === 'alarms' || name === 'access') {
    return (
      <Shell crumbs={crumbs} bleed="split">
        <div role="status" aria-label={`Memuat ${label}…`} className="flex min-h-0 w-full min-w-0 flex-col bg-surface-split lg:h-full">
          <div className="flex shrink-0 flex-col gap-3 bg-surface-split px-split pt-4 pb-3 rule-b sm:pt-6">
            <Skeleton width={160} height={32} radius={1} />
            <Skeleton width={224} radius={1} className="h-5 max-lg:h-4" />
          </div>
          <div className="flex min-w-0 flex-1 lg:min-h-0">
            <div className="flex min-w-0 flex-1 flex-col lg:w-94 lg:flex-none lg:rule-r xl:w-102">
              <div className="flex shrink-0 flex-col gap-2 px-split py-3 rule-b">
                <Skeleton width="100%" radius={4} className="h-ctl-sm" />
              </div>
              <div className="flex flex-col">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="flex flex-col gap-2 px-split py-3 rule-b">
                    <Skeleton width="67%" height={16} radius={1} index={i} />
                    <Skeleton width="50%" height={12} radius={1} index={i} />
                  </div>
                ))}
              </div>
            </div>
            <div className="hidden min-w-0 flex-1 flex-col gap-4 p-6 lg:flex">
              <Skeleton width={224} height={28} radius={1} />
              <Skeleton width="100%" height={120} radius={3} />
              <Skeleton width="100%" height={176} radius={3} />
            </div>
          </div>
          <span className="sr-only">Memuat {label}…</span>
        </div>
      </Shell>
    )
  }

  if (name === 'devices') {
    return (
      <Shell crumbs={crumbs} bleed="split">
        <div role="status" aria-label="Memuat Perangkat…" className="mx-auto flex w-full max-w-380 flex-col gap-4 px-split pt-1 pb-12 lg:px-10">
          <div className="flex flex-col">
            <Skeleton width={160} height={32} radius={1} />
            <Skeleton width={240} radius={1} className="mt-1 h-5 max-lg:mt-0 max-lg:h-4" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton radius={4} className="h-ctl w-60 max-sm:w-full" />
            <Skeleton width={112} radius={4} className="h-ctl" />
            <Skeleton width={112} radius={4} className="h-ctl" />
          </div>
          <div className="flex flex-col gap-2">
            {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} width="100%" height={48} radius={2} index={i} />)}
          </div>
          <span className="sr-only">Memuat Perangkat…</span>
        </div>
      </Shell>
    )
  }

  return (
    <Shell crumbs={crumbs}>
      <div role="status" aria-label={`Memuat ${label}…`} className="mx-auto flex w-full max-w-360 flex-col gap-6 max-sm:gap-4">
        <div className="flex flex-col">
          <Skeleton width={192} height={32} radius={1} />
          <Skeleton width={256} radius={1} className="mt-1 h-5 max-lg:mt-0 max-lg:h-4" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} width="100%" height={96} radius={3} index={i} />)}
        </div>
        <Skeleton width="100%" height={256} radius={3} />
        <span className="sr-only">Memuat {label}…</span>
      </div>
    </Shell>
  )
}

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
  // Ponsel: toast di atas navbar bawah, supaya toast alarm yang menetap tidak menutupi navigasi
  // Toast sekali untuk semua halaman, di luar Suspense supaya tetap ada saat chunk dimuat
  return (
    <>
    {/* useSearchParams butuh Suspense; bridge tidak merender apa pun */}
    <Suspense fallback={null}><RouterBridge /></Suspense>
    <ShellFrame><Suspense fallback={<RouteFallback />}>{children}</Suspense></ShellFrame>
    <LayerProvider toast={{ maxVisible: MAX_VISIBLE, inset: phone ? { bottom: 64 } : undefined }}>
      <Toaster />
    </LayerProvider>
    </>
  )
}
