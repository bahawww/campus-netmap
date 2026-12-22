import { addTransitionType, startTransition, useCallback } from 'react'
import { flushSync } from 'react-dom'
import { create } from 'zustand'
import { prefersReducedMotion } from './formwork/motionTokens'
import { ROUTES, resolveRoute } from './routes/table'

// Router kecil dengan API tetap untuk seluruh aplikasi. Di Next, rute = halaman App Router (app/(shell)/**): ganti jalur
// lewat next/navigation (RouterBridge di src/routes/RouterBridge.tsx mendaftarkan useRouter() ke sini dan menyalin
// usePathname()+useSearchParams() ke useRoute). Ganti query saja tetap lewat History API (Next ikut menyinkronkan useSearchParams).
// Tanpa router Next terdaftar (tes jest) semuanya berjalan di atas History API seperti dulu.
const trim = (p: string) => p.replace(/\/+$/, '') || '/'
const here = () =>
  typeof location === 'undefined'
    ? { path: '/', search: '' }
    : { path: trim(location.pathname), search: location.search }

export const useRoute = create<{ path: string; search: string; navSeq: number }>(() => ({ ...here(), navSeq: 0 }))

// ---- Jembatan ke next/navigation
type NextNav = (href: string, opts?: { scroll?: boolean; transitionTypes?: string[] }) => void
type NextRouterLike = { push: NextNav; replace: NextNav }
let nextRouter: NextRouterLike | null = null
/** Dipanggil RouterBridge saat mount; kembalikan fungsi pelepas untuk unmount. */
export function registerNextRouter(router: NextRouterLike) {
  nextRouter = router
  return () => { if (nextRouter === router) nextRouter = null }
}
const same = (a: string, b: string) => { try { return decodeURIComponent(trim(a)) === decodeURIComponent(trim(b)) } catch { return trim(a) === trim(b) } }
const scrollTop = () => { if (typeof scrollTo === 'function') scrollTo(0, 0) }
// Jalur navigate() yang belum ter-commit: gulir ke atas saat bridge melaporkannya; navigasi berikutnya menimpanya
let pending: string | null = null
/** RouterBridge: jalur/query Next sudah ter-commit. navSeq naik bila berbeda dari store (navigate() jalur sama sudah menaikkannya sendiri). */
export function syncFromNext(pathname: string, search: string) {
  const path = trim(pathname)
  // Query dari location bila sudah cocok: penyandian useSearchParams (toString) bisa berbeda dengan URL asli
  const s = typeof location !== 'undefined' && same(location.pathname, path) ? location.search : search
  const cur = useRoute.getState()
  if (cur.path !== path || cur.search !== s) useRoute.setState({ path, search: s, navSeq: cur.navSeq + 1 })
  if (pending !== null && same(pending, path)) { pending = null; scrollTop() }
}

// Tombol Back/Forward browser: isi berganti seketika tanpa animasi (geser-kembali di iOS dan Android sudah menganimasikannya sendiri).
// Next memulihkan halaman dan bridge menyalin jalurnya; listener ini hanya untuk mode tanpa Next.
if (typeof addEventListener === 'function') {
  addEventListener('popstate', () => { if (!nextRouter) useRoute.setState((s) => ({ ...here(), navSeq: s.navSeq + 1 })) })
}

// M1: pindah halaman memudar hanya bila segmen jalur pertama berganti (/alarm -> /laporan), bukan /alarm/1 -> /alarm/2,
// bukan ganti query, dan bukan replace (J/K di panel terbelah memakai replace).
const section = (path: string) => path.split(/[?#]/)[0].split('/')[1] ?? ''
export const isSectionChange = (fromPath: string, toPath: string) => section(fromPath) !== section(toPath)
export function shouldTransition(fromPath: string, to: string, opts: { replace?: boolean; transition?: boolean } = {}) {
  return opts.transition ?? (!opts.replace && isSectionChange(fromPath, to))
}

// Jenis gerak (docs/design-rules.md bagian 8). Dibaca <ViewTransition> (frame.tsx, screens/Devices.tsx) dan
// :active-view-transition-type() di globals.css.
//   page: bersilang-pudar antar halaman; morph: page + peta membesar ke/dari digital twin;
//   detail-open/detail-close: panel atau layar detail masuk/keluar; view: ganti tampilan di jalur yang sama (Peta/Topologi).
export type MotionType = 'page' | 'morph' | 'detail-open' | 'detail-close' | 'view'
export const isMapMorph = (fromPath: string, toPath: string) => section(fromPath) === 'digital-twin' || section(toPath) === 'digital-twin'

type Doc = Document & {
  activeViewTransition?: { skipTransition: () => void } | null
  startViewTransition?: (opts: { update: () => void; types: string[] }) => { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void> }
}
const getDoc = () => (typeof document === 'undefined' ? null : (document as Doc))
/** Transisi masih berjalan saat pengguna sudah pindah lagi: langsung ke akhir, supaya klik cepat tidak mengantre di belakang animasi. */
const skipRunning = () => getDoc()?.activeViewTransition?.skipTransition()
/** Halaman sedang bersilang-pudar: animasi masuk di dalamnya (serah-terima skeleton) tidak perlu berjalan lagi. */
export const isTransitioning = () => !!getDoc()?.activeViewTransition

/** Perubahan state sinkron (bukan ganti jalur) yang bersilang-pudar di area main. */
export function withViewTransition(go: () => void) {
  const doc = getDoc()
  if (!doc?.startViewTransition || prefersReducedMotion()) return go()
  skipRunning()
  let ran = false
  const run = () => { if (!ran) { ran = true; flushSync(go) } }
  try {
    const t = doc.startViewTransition({ update: run, types: ['view'] })
    // Transisi yang dilewati menolak janjinya; itu bukan galat
    for (const p of [t.ready, t.finished]) p.catch(() => undefined)
  } catch { run() } // browser lama: startViewTransition hanya menerima fungsi
}

// Dua jalur rute bertanda detail yang sama (mis. /perangkat/a dan /perangkat/b); jalur tak dikenal atau bersegmen lebih: false
function sameDetailRoute(from: string, to: string) {
  try {
    const a = resolveRoute(from), b = resolveRoute(to)
    return !!a && !!b && a.name === b.name && ROUTES[a.name].detail
  } catch { return false } // segmen bersandi rusak (decodeURIComponent)
}

/** Gerak untuk satu navigasi; null = tanpa animasi (J/K antar detail, ganti query, replace). */
export function motionFor(fromPath: string, to: string, opts: { replace?: boolean; transition?: boolean } = {}): MotionType | null {
  const toPath = to.split(/[?#]/)[0]
  if (shouldTransition(fromPath, to, opts)) return isMapMorph(fromPath, toPath) ? 'morph' : isSectionChange(fromPath, toPath) ? 'page' : null
  if (opts.replace || opts.transition === false || !sameDetailRoute(fromPath, toPath)) return null
  const depth = (p: string) => trim(p).split('/').length
  return depth(toPath) > depth(fromPath) ? 'detail-open' : depth(toPath) < depth(fromPath) ? 'detail-close' : null
}

// transition: paksa (true) atau matikan (false) gerak halaman; tanpa nilai berlaku aturan motionFor
export function navigate(to: string, opts: { replace?: boolean; transition?: boolean } = {}) {
  const router = nextRouter
  const target = router && typeof location !== 'undefined' ? new URL(to, location.href) : null
  if (router && target && !same(target.pathname, location.pathname)) {
    // Jalur berganti: React memotret layar tepat saat halaman baru ter-commit (<ViewTransition>), jadi layar tidak beku selama menunggu
    const motion = motionFor(useRoute.getState().path, to, opts)
    skipRunning()
    pending = target.pathname
    // Detail di rute yang sama (/perangkat -> /perangkat/:id, J/K di panel terbelah): halaman dipasang di layout segmen dan
    // membaca usePathname(), sedangkan page.tsx detail kosong. History API asli (disinkronkan Next ke usePathname) cukup, tanpa
    // round trip RSC per id yang menahan tiap klik/J/K sejauh latensi ke server. Jalur lain tetap lewat router Next.
    if (sameDetailRoute(location.pathname, target.pathname)) {
      startTransition(() => {
        if (motion) addTransitionType(motion)
        history[opts.replace ? 'replaceState' : 'pushState'](null, '', to)
      })
    } else router[opts.replace ? 'replace' : 'push'](to, motion ? { scroll: false, transitionTypes: [motion] } : { scroll: false })
    return
  }
  // Jalur sama (query/hash saja) atau tanpa Next: History API langsung, store dan navSeq naik seketika
  const go = () => {
    history[opts.replace ? 'replaceState' : 'pushState'](null, '', to)
    useRoute.setState((s) => ({ ...here(), navSeq: s.navSeq + 1 }))
    scrollTop()
  }
  if (opts.transition) withViewTransition(go)
  else go()
}

// Klik tautan internal: tetap <a href> (bisa dibuka di tab baru), klik biasa ditangani router
export const onLinkClick = (e: React.MouseEvent<HTMLElement>, opts?: { transition?: boolean }) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  navigate(e.currentTarget.getAttribute('href') ?? '/', opts)
}

export const devicePath = (id: string) => `/perangkat/${encodeURIComponent(id)}`
// Titik di segmen jalur ditulis %2E: server statis menolak jalur ber-ekstensi (404), padahal username boleh mengandung titik
const seg = (v: string) => encodeURIComponent(v).replace(/\./g, '%2E')
export const reportPath = (id: string) => `/laporan/${seg(id)}`
export const userPath = (username: string) => `/akses/${seg(username)}`

// ---- Utilitas murni query string & hook useQueryState (PLAN.md §6)
export function readQueryParam<T extends string>(
  search: string,
  key: string,
  defaultValue: T,
  allowed?: readonly T[],
): T {
  const raw = new URLSearchParams(search).get(key)
  if (raw === null || raw === '') return defaultValue
  if (allowed && !allowed.includes(raw as T)) return defaultValue
  return raw as T
}

export function writeQueryParam(search: string, key: string, value: string, defaultValue: string): string {
  const params = new URLSearchParams(search)
  if (!value || value === defaultValue) params.delete(key)
  else params.set(key, value)
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

// Ganti query string di URL tanpa mengotori riwayat Back atau menaikkan navSeq
export function replaceSearch(nextSearch: string) {
  if (typeof history !== 'undefined' && typeof location !== 'undefined') {
    if (location.search === nextSearch) return
    history.replaceState(null, '', `${location.pathname}${nextSearch}${location.hash}`)
    useRoute.setState(here())
  } else {
    useRoute.setState((s) => (s.search === nextSearch ? s : { ...s, search: nextSearch }))
  }
}

// State halaman yang tersinkron ke URL via replaceState (tidak mengotori riwayat Back, dihapus saat bernilai default)
export function useQueryState<T extends string>(
  key: string,
  defaultValue: T,
  allowed?: readonly T[],
): [T, (next: T) => void] {
  const search = useRoute((s) => s.search)
  const value = readQueryParam(search, key, defaultValue, allowed)
  const setValue = useCallback(
    (next: T) => {
      const curSearch = typeof location === 'undefined' ? useRoute.getState().search : location.search
      const nextSearch = writeQueryParam(curSearch, key, next, defaultValue)
      if (nextSearch === curSearch) return
      replaceSearch(nextSearch)
    },
    [key, defaultValue],
  )
  return [value, setValue]
}
