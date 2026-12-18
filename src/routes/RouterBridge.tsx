import { useLayoutEffect } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { registerNextRouter, syncFromNext } from '../router'

// Menghubungkan src/router.ts ke next/navigation: navigate() memakai useRouter(), dan jalur/query Next disalin ke store useRoute
// di layout effect (setelah halaman baru ter-commit, sebelum paint). Dipasang sekali di AppRoot, di dalam Suspense (useSearchParams).
export function RouterBridge() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  useLayoutEffect(() => registerNextRouter(router), [router])
  const qs = params.toString()
  useLayoutEffect(() => { syncFromNext(pathname, qs ? `?${qs}` : '') }, [pathname, qs])
  return null
}
