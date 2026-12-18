import { useEffect, useLayoutEffect } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { registerNextRouter, syncFromNext } from '../router'
import { ROUTES } from './table'

// Jalur dasar semua halaman di-prefetch penuh (kind 'full': payload RSC halaman ikut, bukan hanya pohon rute) supaya klik navigasi
// tidak menunggu round trip ke server. Disimpan di cache klien selama staleTimes.static (5 menit); saat basi Next memanggil
// onInvalidate dan rute diambil lagi. Mulai 2 s setelah load, satu rute per jeda idle, supaya tidak berebut CPU server dan
// jaringan dengan /api dan chunk halaman pertama. Halaman (shell) tidak membawa data server, jadi isi cache selalu sama.
const PREFETCH = Object.values(ROUTES).map((r) => r.base)
const SETTLE_MS = 2000
type Router = ReturnType<typeof useRouter>

function usePrefetchRoutes(router: Router) {
  useEffect(() => {
    let live = true, timer = 0, idleId = 0
    const queue: string[] = []
    const idle = (fn: () => void) => { idleId = typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(fn, { timeout: 4000 }) : window.setTimeout(fn, 300) }
    const pump = () => idle(() => {
      const href = queue.shift()
      if (!live || !href) return
      router.prefetch(href, { kind: 'full', onInvalidate: () => { if (live) { queue.push(href); if (queue.length === 1) pump() } } })
      if (queue.length) pump()
    })
    const start = () => { timer = window.setTimeout(() => { queue.push(...PREFETCH); pump() }, SETTLE_MS) }
    if (document.readyState === 'complete') start()
    else window.addEventListener('load', start, { once: true })
    return () => {
      live = false
      window.removeEventListener('load', start)
      window.clearTimeout(timer)
      if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId)
      else window.clearTimeout(idleId)
    }
  }, [router])
}

// Menghubungkan src/router.ts ke next/navigation: navigate() memakai useRouter(), dan jalur/query Next disalin ke store useRoute
// di layout effect (setelah halaman baru ter-commit, sebelum paint). Dipasang sekali di AppRoot, di dalam Suspense (useSearchParams).
export function RouterBridge() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  useLayoutEffect(() => registerNextRouter(router), [router])
  usePrefetchRoutes(router)
  const qs = params.toString()
  useLayoutEffect(() => { syncFromNext(pathname, qs ? `?${qs}` : '') }, [pathname, qs])
  return null
}
