import { addTransitionType, startTransition, useCallback } from 'react'
import { flushSync } from 'react-dom'
import { create } from 'zustand'
import { prefersReducedMotion } from './formwork/motionTokens'
import { menuHref, rememberView, savedScroll } from './menuMemory'
import { ROUTES, resolveRoute } from './routes/table'

// Router kecil dengan API tetap untuk seluruh aplikasi. Di Next, rute = halaman App Router (app/(shell)/**): ganti jalur
// lewat next/navigation (RouterBridge di src/routes/RouterBridge.tsx mendaftarkan useRouter() ke sini dan menyalin
// usePathname()+useSearchParams() ke useRoute). Ganti query saja tetap lewat History API (Next ikut menyinkronkan useSearchParams).
// Tanpa router Next terdaftar (tes jest) semuanya berjalan di atas History API seperti dulu.
const trim = (p: string) => p.replace(/\/+$/, '') || '/'
const here = () =>
  typeof location === 'undefined'
    ? { path: '/', search: '' }
    : { path: trim(location.pathname ?? '/'), search: location.search ?? '' } // stub location di tes bisa tanpa keduanya

export const useRoute = create<{ path: string; search: string; navSeq: number }>(() => ({ ...here(), navSeq: 0 }))

// Tujuan navigasi yang belum ter-commit: menu (sidebar, navbar bawah) menandainya seketika saat diklik, sebelum halaman siap
const useNavTarget = create<{ to: { path: string; search: string } | null }>(() => ({ to: null }))
const clearTarget = () => { if (useNavTarget.getState().to) useNavTarget.setState({ to: null }) }
/** Jalur untuk penanda menu: tujuan klik terakhir, atau jalur yang tampil. */
export function useNavRoute() {
  const to = useNavTarget((s) => s.to)
  const path = useRoute((s) => s.path)
  const search = useRoute((s) => s.search)
  return to ?? { path, search }
}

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
// Ponsel: daftar dan detail bergantian di area gulir yang sama. Posisi daftar dicatat saat detail dibuka dan dipulihkan sebelum lukisan
// pertama saat kembali (juga lewat Back browser), jadi daftar tidak melompat setelah gerak selesai.
let listScroll: { section: string; top: number } | null = null
const mainEl = () => (typeof document === 'undefined' ? null : document.querySelector('[role=main]'))
// Tampilan yang akan ditinggalkan dicatat (menuMemory): klik menu berikutnya ke halaman itu memulihkannya
const leaveView = () => { const r = useRoute.getState(); rememberView(r.path, r.search, mainEl()?.scrollTop ?? 0) }
let stopScroll: (() => void) | null = null
let wantScroll = false // klik menu dan Back/Forward memulihkan gulir; tautan biasa mulai dari atas
/** Shell, setelah halaman baru terpasang dan sebelum lukisan: gulir ke posisi terakhir halaman itu (0 bila belum pernah). */
export function restoreScroll(path: string) {
  stopScroll?.()
  const main = mainEl()
  if (!main) return
  const top = wantScroll ? savedScroll(path) : 0
  main.scrollTop = top
  if (!top || typeof ResizeObserver !== 'function' || !main.firstElementChild) return
  // Isi menyusul (chunk, data): terlalu pendek, atau tumbuh di atas layar dan menggeser gulir. Tahan posisinya tiap isi berubah
  // tinggi, berhenti begitu pengguna menyentuh layar atau 3 detik
  const ro = new ResizeObserver(() => { main.scrollTop = top })
  const events = ['pointerdown', 'wheel', 'keydown'] as const
  const stop = () => {
    ro.disconnect(); clearTimeout(timer); stopScroll = null
    for (const e of events) removeEventListener(e, stop, true)
  }
  const timer = setTimeout(stop, 3000)
  for (const e of events) addEventListener(e, stop, { capture: true, passive: true })
  stopScroll = stop
  ro.observe(main.firstElementChild)
}
/** RouterBridge: jalur/query Next sudah ter-commit. navSeq naik bila berbeda dari store (navigate() jalur sama sudah menaikkannya sendiri). */
export function syncFromNext(pathname: string, search: string) {
  const path = trim(pathname)
  // Query dari location bila sudah cocok: penyandian useSearchParams (toString) bisa berbeda dengan URL asli
  const s = typeof location !== 'undefined' && same(location.pathname, path) ? location.search : search
  const cur = useRoute.getState()
  const main = mainEl()
  const move = main && motionFor(cur.path, path)
  if (main && move === 'detail-open') main.scrollTop = 0
  else if (main && move === 'detail-close' && listScroll?.section === section(path)) main.scrollTop = listScroll.top
  if (cur.path !== path || cur.search !== s) useRoute.setState({ path, search: s, navSeq: cur.navSeq + 1 })
  if (pending !== null && same(pending, path)) { pending = null; scrollTop() }
  if (pending === null) clearTarget()
}

// Tombol Back/Forward browser: isi berganti seketika tanpa animasi (geser-kembali di iOS dan Android sudah menganimasikannya sendiri).
// Next memulihkan halaman dan bridge menyalin jalurnya; listener ini hanya untuk mode tanpa Next.
if (typeof addEventListener === 'function') {
  addEventListener('popstate', () => { leaveView(); wantScroll = true; pending = null; clearTarget(); if (!nextRouter) useRoute.setState((s) => ({ ...here(), navSeq: s.navSeq + 1 })) })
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

type Start = NonNullable<Document['startViewTransition']>
type Doc = Omit<Document, 'startViewTransition'> & { startViewTransition?: Start } // belum ada di semua browser
const getDoc = () => (typeof document === 'undefined' ? null : (document as Doc))
const noop = () => undefined

// Satu catatan transisi yang sedang berjalan, milik React maupun withViewTransition (document.activeViewTransition belum ada di semua browser)
type Running = { t: ViewTransition; types: readonly string[]; shown: boolean }
let running: Running | null = null
/** Selama transisi yang masih berjalan: jenis geraknya dan janji selesainya (tidak pernah menolak). Null = layar diam. */
export const currentTransition = () => (running ? { types: running.types, finished: running.t.finished.catch(noop) } : null)
export const isTransitioning = () => running !== null
/** Langsung ke akhir, supaya klik cepat tidak mengantre di belakang animasi. Sebelum `ready` melewatkan akan menolak janji milik React. */
const skipRunning = () => { const r = running; if (r) r.t.ready.then(() => r.t.skipTransition(), noop) }

export function watchTransitions(doc: Doc) {
  const start = doc.startViewTransition?.bind(doc)
  if (!start) return
  doc.startViewTransition = (opts) => {
    const r: Running = { t: start(opts), types: typeof opts === 'object' ? [...(opts.types ?? [])] : [], shown: false }
    running = r
    r.t.ready.then(() => { r.shown = true }, noop)
    const done = () => { if (running === r) running = null }
    r.t.finished.then(done, done)
    return r.t
  }
  // Potret transisi menutupi halaman dan menelan klik, dan klik tepat saat React meng-commit lolos dari onClick (tautan memuat ulang
  // dokumen). Jadi: klik selama transisi menyelesaikan geraknya dulu, lalu diteruskan ke elemen yang sekarang ada di titik itu.
  doc.defaultView?.addEventListener('click', (e) => {
    const r = running
    if (!r || !e.isTrusted || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    e.stopImmediatePropagation()
    const { clientX, clientY } = e
    const key = e.detail === 0 ? e.target : null // Enter/Spasi: titiknya tidak berarti, sasarannya elemen berfokus
    const box = doc.querySelector('[role=main]')?.getBoundingClientRect()
    // Potret baru belum tampil: di area halaman pengguna masih melihat layar lama, jadi klik itu bukan untuk layar baru
    if (!key && !r.shown && box && clientX >= box.left && clientX < box.right && clientY >= box.top && clientY < box.bottom) return
    skipRunning()
    const send = () => (key ?? doc.elementFromPoint(clientX, clientY))?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, detail: e.detail, clientX, clientY }))
    r.t.finished.then(send, send)
  }, true)
  // Ctrl K dan sejenisnya: lapisan yang terbuka di tengah gerak akan tertutup potret
  doc.defaultView?.addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey) skipRunning() }, true)
}
if (typeof document !== 'undefined') watchTransitions(document as Doc)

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
    for (const p of [t.ready, t.finished]) p.catch(noop)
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
  // Laporan gedung di desktop menggantikan seluruh halaman (tanpa panel samping), jadi geraknya seperti ganti halaman
  if (section(toPath) === 'laporan' && depth(toPath) !== depth(fromPath) && typeof matchMedia === 'function' && matchMedia('(min-width: 1024px)').matches) return 'page'
  return depth(toPath) > depth(fromPath) ? 'detail-open' : depth(toPath) < depth(fromPath) ? 'detail-close' : null
}

// transition: paksa (true) atau matikan (false) gerak halaman; tanpa nilai berlaku aturan motionFor
// restore: klik menu, posisi gulir terakhir halaman tujuan ikut dipulihkan
export function navigate(to: string, opts: { replace?: boolean; transition?: boolean; restore?: boolean } = {}) {
  wantScroll = !!opts.restore
  const router = nextRouter
  const target = router && typeof location !== 'undefined' ? new URL(to, location.href) : null
  if (router && target && !same(target.pathname, location.pathname)) {
    // Jalur berganti: React memotret layar tepat saat halaman baru ter-commit (<ViewTransition>), jadi layar tidak beku selama menunggu
    const move = motionFor(useRoute.getState().path, to, opts)
    const motion = prefersReducedMotion() ? null : move
    if (move === 'detail-open') listScroll = { section: section(target.pathname), top: mainEl()?.scrollTop ?? 0 }
    leaveView()
    skipRunning()
    pending = target.pathname
    useNavTarget.setState({ to: { path: trim(target.pathname), search: target.search } })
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
  // Kembali ke jalur yang sedang tampil sebelum tujuan lain ter-commit: router Next harus membatalkan tujuan itu
  if (router && pending !== null) {
    pending = null
    clearTarget()
    router.replace(to, { scroll: false })
    return
  }
  // Jalur sama (query/hash saja) atau tanpa Next: History API langsung, store dan navSeq naik seketika
  const go = () => {
    if (trim(to.split(/[?#]/)[0]) !== useRoute.getState().path) leaveView()
    history[opts.replace ? 'replaceState' : 'pushState'](null, '', to)
    useRoute.setState((s) => ({ ...here(), navSeq: s.navSeq + 1 }))
    scrollTop()
  }
  if (opts.transition) withViewTransition(go)
  else go()
}

// Klik tautan internal: tetap <a href> (bisa dibuka di tab baru), klik biasa ditangani router
export const onLinkClick = (e: React.MouseEvent<HTMLElement>, opts?: { transition?: boolean }) => {
  if (!plainClick(e)) return
  e.preventDefault()
  navigate(e.currentTarget.getAttribute('href') ?? '/', opts)
}

type MenuOpts = { tab?: boolean; sub?: boolean; transition?: boolean } // sub: pilihan Pemantauan | Laporan, mulai dari atas supaya pilihannya tetap di tempat
/** Buka halaman lewat menu: tampilan terakhirnya dipulihkan (menuMemory). Menu halaman yang sedang tampil menggulir ke atas tanpa
 *  mengubah filter; di Digital twin kembali ke seluruh kampus. tab = navbar ponsel: isi berganti seketika seperti tab aplikasi. */
export function openMenu(href: string, opts: MenuOpts = {}) {
  const { path } = useRoute.getState()
  leaveView()
  if (href === path && pending === null) {
    if (path === '/digital-twin') navigate(href, { transition: opts.transition })
    else mainEl()?.scrollTo?.({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    return
  }
  navigate(menuHref(href, path, opts.tab), { transition: opts.tab ? false : opts.transition, restore: !opts.sub })
}
const plainClick = (e: React.MouseEvent<HTMLElement>) => !(e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
export const onMenuClick = (e: React.MouseEvent<HTMLElement>, opts?: MenuOpts) => {
  if (!plainClick(e)) return
  e.preventDefault()
  openMenu(e.currentTarget.getAttribute('href') ?? '/', opts)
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
