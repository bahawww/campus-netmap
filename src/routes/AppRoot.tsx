import { Suspense, useEffect, type ReactNode } from 'react'
import { startAlarms } from '../alarms'
import { startLive } from '../live'
import { useDataStore } from '../dataStore'
import { startMetrics } from '../metrics/client'
import Shell, { ShellFrame } from '../shell/Shell'
import { LayerProvider } from '../ui'
import { PanelSkeleton } from '../components/Skeletons'
import { useTabGlide } from '../components/Glide'
import { MAX_VISIBLE, Toaster } from '../toast'
import { Theme } from '@astryxdesign/core/theme'
import { InternationalizationProvider } from '@astryxdesign/core/i18n'
import { idID } from '../astryx-id'
import { usePhone } from '../shell/phone'
import { themes, defaultThemeSlug } from '../astryx-themes'
import { useTheme } from '../theme'
import { PAGES } from './screens'
import { RouterBridge } from './RouterBridge'

// Akar klien untuk semua halaman app/(shell)/** dan app/not-found.tsx, dipasang sekali di layout: data, live, metrik, dan alarm
// mulai sekali; chrome (sidebar, topbar, palette, navbar bawah) tidak remount saat pindah halaman, halaman hanya mengganti isi.
export default function AppRoot({ children }: { children: ReactNode }) {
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
  const fallback = <Shell crumbs={[{ label: 'Jaringan kampus' }]}><PanelSkeleton /></Shell>
  // Ponsel: toast di atas navbar bawah, supaya toast alarm yang menetap tidak menutupi navigasi
  // Toast sekali untuk semua halaman, di luar Suspense supaya tetap ada saat chunk dimuat
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={mode}>
    {/* Katalog id-ID menerjemahkan string bawaan Astryx (Wajib, tanggal, dialog) */}
    <InternationalizationProvider locale="id-ID" messages={{ 'id-ID': idID }}>
    {/* useSearchParams butuh Suspense; bridge tidak merender apa pun */}
    <Suspense fallback={null}><RouterBridge /></Suspense>
    <ShellFrame><Suspense fallback={fallback}>{children}</Suspense></ShellFrame>
    <LayerProvider toast={{ maxVisible: MAX_VISIBLE, inset: phone ? { bottom: 64 } : undefined }}>
      <Toaster />
    </LayerProvider>
    </InternationalizationProvider>
    </Theme>
  )
}
