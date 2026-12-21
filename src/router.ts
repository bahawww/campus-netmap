import { useCallback } from 'react'
import { flushSync } from 'react-dom'
import { create } from 'zustand'
import { easings, prefersReducedMotion, springDurations } from './formwork/motionTokens'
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
type NextRouterLike = { push: (href: string, opts?: { scroll?: boolean }) => void; replace: (href: string, opts?: { scroll?: boolean }) => void }
let nextRouter: NextRouterLike | null = null
/** Dipanggil RouterBridge saat mount; kembalikan fungsi pelepas untuk unmount. */
export function registerNextRouter(router: NextRouterLike) {
  nextRouter = router
  return () => { if (nextRouter === router) nextRouter = null }
}
// Navigasi yang menunggu halaman baru ter-commit (bridge memanggil resolve di layout effect, sebelum paint)
const same = (a: string, b: string) => { try { return decodeURIComponent(trim(a)) === decodeURIComponent(trim(b)) } catch { return trim(a) === trim(b) } }
const scrollTop = () => { if (typeof scrollTo === 'function') scrollTo(0, 0) }
let pending: { path: string; commit: () => void; cancel: () => void } | null = null
const COMMIT_TIMEOUT_MS = 3000 // pengaman: server lambat atau navigasi dibatalkan tidak boleh menggantung transisi
function waitCommit(path: string, onCommit?: () => void): Promise<void> {
  pending?.cancel()
  return new Promise((res) => {
    let settled = false
    const entry = {
      path,
      commit: () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (pending === entry) pending = null
        onCommit?.()
        res()
      },
      cancel: () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (pending === entry) pending = null
        res()
      },
    }
    const timer = setTimeout(entry.cancel, COMMIT_TIMEOUT_MS)
    pending = entry
  })
}
// React me-render pembaruan di dalam event popstate secara sinkron, jadi halaman Next bisa sudah ter-commit sebelum listener popstate
// di bawah berjalan (listener Next terpasang lebih dulu). Jalur sebelum sinkron terakhir dan event-nya dicatat untuk kasus itu.
let synced: { from: string; event: Event | undefined } | null = null
const currentEvent = () => (typeof window === 'undefined' ? undefined : (window as Window & { event?: Event }).event)
/** RouterBridge: jalur/query Next sudah ter-commit. navSeq naik bila berbeda dari store (navigate() jalur sama sudah menaikkannya sendiri). */
export function syncFromNext(pathname: string, search: string) {
  const path = trim(pathname)
  // Query dari location bila sudah cocok: penyandian useSearchParams (toString) bisa berbeda dengan URL asli
  const s = typeof location !== 'undefined' && same(location.pathname, path) ? location.search : search
  const cur = useRoute.getState()
  if (cur.path !== path || cur.search !== s) {
    synced = { from: cur.path, event: currentEvent() }
    useRoute.setState({ path, search: s, navSeq: cur.navSeq + 1 })
  }
  if (pending && same(pending.path, path)) pending.commit()
}

if (typeof addEventListener === 'function') {
  addEventListener('popstate', (e) => {
    const to = here().path
    if (nextRouter) {
      // Next memulihkan halaman dari riwayat dan bridge menyalin jalurnya; di sini hanya pudar setelah halaman baru ter-commit
      if (prefersReducedMotion()) return
      if (synced?.event === e) { if (isSectionChange(synced.from, to)) fadeIn(); return } // sudah ter-commit di event ini, belum dilukis
      if (isSectionChange(useRoute.getState().path, to)) void waitCommit(to, fadeIn)
      return
    }
    const fade = isSectionChange(useRoute.getState().path, to)
    const go = () => useRoute.setState((s) => ({ ...here(), navSeq: s.navSeq + 1 }))
    if (fade) withPageTransition(go, to)
    else go()
  })
}

// M1: pindah halaman memudar hanya bila segmen jalur pertama berganti (/alarm -> /laporan), bukan /alarm/1 -> /alarm/2,
// bukan ganti query, dan bukan replace (J/K di panel terbelah memakai replace).
const section = (path: string) => path.split(/[?#]/)[0].split('/')[1] ?? ''
export const isSectionChange = (fromPath: string, toPath: string) => section(fromPath) !== section(toPath)
export function shouldTransition(fromPath: string, to: string, opts: { replace?: boolean; transition?: boolean } = {}) {
  return opts.transition ?? (!opts.replace && isSectionChange(fromPath, to))
}

type ViewTransitionLike = { finished: Promise<void>; skipTransition: () => void }
let running: ViewTransitionLike | null = null
// Morf peta (Ringkasan/detail perangkat <-> digital twin) butuh View Transitions: panel peta membesar ke halaman penuh
export const isMapMorph = (fromPath: string, toPath: string) => section(fromPath) === 'digital-twin' || section(toPath) === 'digital-twin'
// Pindah halaman lain: isi baru memudar masuk lewat WAAPI (opacity/transform di compositor). View Transitions memotret halaman lama
// dan baru dulu; di mesin lemah potretnya saja ratusan milidetik, sebelum animasi pertama tampil.
type Doc = Document & { startViewTransition?: (cb: () => void | Promise<void>) => ViewTransitionLike }
const getDoc = () => (typeof document === 'undefined' ? null : (document as Doc))
let pageEnterSeq = 0
let pageEnterTimer: ReturnType<typeof setTimeout> | null = null

function fadeIn() {
  const el = getDoc()?.querySelector<HTMLElement>('[data-vt-page]')
  if (!el || typeof el.animate !== 'function') return
  if (typeof el.getAnimations === 'function') for (const a of el.getAnimations()) a.cancel()
  if (pageEnterTimer !== null) { clearTimeout(pageEnterTimer); pageEnterTimer = null }
  const seq = ++pageEnterSeq
  el.setAttribute('data-page-entering', '')
  const clear = () => {
    if (pageEnterSeq !== seq) return
    if (pageEnterTimer !== null) { clearTimeout(pageEnterTimer); pageEnterTimer = null }
    el.removeAttribute('data-page-entering')
  }
  const y = getComputedStyle(el).getPropertyValue('--motion-page-enter-y').trim() || '6px'
  const anim = el.animate(
    [{ opacity: 0.84, transform: `translateY(${y})` }, { opacity: 1, transform: 'translateY(0px)' }],
    { duration: springDurations.page, easing: easings.out },
  )
  pageEnterTimer = setTimeout(clear, springDurations.page + 80)
  anim?.addEventListener?.('finish', clear, { once: true })
  anim?.addEventListener?.('cancel', clear, { once: true })
}
// Nama `page` hanya di satu slot: selama commit Shell bisa sesaat punya dua [data-vt-page], dan nama ganda membatalkan transisi
function nameSlots(doc: Doc, n: string) {
  doc.querySelectorAll<HTMLElement>('[data-vt-page]').forEach((el, i) => { el.style.viewTransitionName = i === 0 ? n : '' })
  // navbar bawah ikut lapisan transisi supaya potret halaman tidak menimpanya
  const nav = doc.querySelector<HTMLElement>('[data-vt-bottomnav]')
  if (nav) { nav.style.viewTransitionName = n ? 'bottomnav' : ''; nav.toggleAttribute('data-vt-on', !!n) }
}
// update: ganti halaman; sinkron (History API) atau janji yang selesai saat halaman Next baru ter-commit
function morph(doc: Doc & { startViewTransition: NonNullable<Doc['startViewTransition']> }, update: () => void | Promise<void>) {
  running?.skipTransition()
  nameSlots(doc, 'page')
  const t = doc.startViewTransition(() => {
    const r = update()
    if (r) return r.then(() => nameSlots(doc, 'page'))
    nameSlots(doc, 'page')
  })
  running = t
  void t.finished.finally(() => {
    if (running !== t) return
    running = null
    nameSlots(doc, '')
  })
}
function withPageTransition(go: () => void, toPath: string) {
  const doc = getDoc()
  if (!doc || prefersReducedMotion()) return go()
  if (!doc.startViewTransition || !isMapMorph(useRoute.getState().path, toPath)) {
    running?.skipTransition()
    flushSync(go)
    fadeIn()
    return
  }
  morph(doc as Parameters<typeof morph>[0], () => flushSync(go))
}
// Versi Next: start() memanggil router.push/replace dan selesai setelah halaman baru ter-commit (atau batas waktu)
function withNextTransition(start: (onCommit?: () => void) => Promise<void>, toPath: string) {
  const doc = getDoc()
  if (!doc || prefersReducedMotion()) return void start(scrollTop)
  if (!doc.startViewTransition || !isMapMorph(useRoute.getState().path, toPath)) {
    running?.skipTransition()
    void start(() => { scrollTop(); fadeIn() })
    return
  }
  morph(doc as Parameters<typeof morph>[0], () => start(scrollTop))
}

// Dua jalur rute bertanda detail yang sama (mis. /perangkat/a dan /perangkat/b); jalur tak dikenal atau bersegmen lebih: false
function sameDetailRoute(from: string, to: string) {
  try {
    const a = resolveRoute(from), b = resolveRoute(to)
    return !!a && !!b && a.name === b.name && ROUTES[a.name].detail
  } catch { return false } // segmen bersandi rusak (decodeURIComponent)
}

// transition: paksa (true) atau matikan (false) pudar halaman; tanpa nilai berlaku aturan shouldTransition
export function navigate(to: string, opts: { replace?: boolean; transition?: boolean } = {}) {
  const fade = shouldTransition(useRoute.getState().path, to, opts)
  const router = nextRouter
  const target = router && typeof location !== 'undefined' ? new URL(to, location.href) : null
  if (router && target && !same(target.pathname, location.pathname)) {
    // Jalur berganti: halaman App Router baru lewat next/navigation; gulir ke atas setelah halaman baru ter-commit
    const start = (onCommit?: () => void) => {
      const done = waitCommit(target.pathname, onCommit)
      // Detail di rute yang sama (/perangkat -> /perangkat/:id, J/K di panel terbelah): halaman dipasang di layout segmen dan
      // membaca usePathname(), sedangkan page.tsx detail kosong. History API asli (disinkronkan Next ke usePathname) cukup, tanpa
      // round trip RSC per id yang menahan tiap klik/J/K sejauh latensi ke server. Jalur lain tetap lewat router Next.
      if (sameDetailRoute(location.pathname, target.pathname)) history[opts.replace ? 'replaceState' : 'pushState'](null, '', to)
      else router[opts.replace ? 'replace' : 'push'](to, { scroll: false })
      return done
    }
    if (fade) withNextTransition(start, to)
    else void start(scrollTop)
    return
  }
  // Jalur sama (query/hash saja) atau tanpa Next: History API langsung, store dan navSeq naik seketika
  const go = () => {
    history[opts.replace ? 'replaceState' : 'pushState'](null, '', to)
    useRoute.setState((s) => ({ ...here(), navSeq: s.navSeq + 1 }))
    scrollTo(0, 0)
  }
  if (fade) withPageTransition(go, to)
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
