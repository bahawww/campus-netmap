import { useCallback } from 'react'
import { flushSync } from 'react-dom'
import { create } from 'zustand'
import { durations, easings, prefersReducedMotion } from './formwork/motionTokens'

// Router kecil di atas History API: rute aplikasi sedikit dan datar, jadi tanpa dependensi router.
// Server sudah menyajikan index.html untuk semua jalur tanpa ekstensi (Next, catch-all app/[[...slug]]).
const here = () =>
  typeof location === 'undefined'
    ? { path: '/', search: '' }
    : { path: location.pathname.replace(/\/+$/, '') || '/', search: location.search }

export const useRoute = create<{ path: string; search: string; navSeq: number }>(() => ({ ...here(), navSeq: 0 }))
if (typeof addEventListener === 'function') {
  addEventListener('popstate', () => {
    const go = () => useRoute.setState((s) => ({ ...here(), navSeq: s.navSeq + 1 }))
    if (isSectionChange(useRoute.getState().path, here().path)) withPageTransition(go, here().path)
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
function withPageTransition(go: () => void, toPath: string) {
  const doc = typeof document === 'undefined' ? null : (document as Document & { startViewTransition?: (cb: () => void) => ViewTransitionLike })
  if (!doc || prefersReducedMotion()) return go()
  if (!doc.startViewTransition || !isMapMorph(useRoute.getState().path, toPath)) {
    running?.skipTransition()
    flushSync(go)
    const el = doc.querySelector<HTMLElement>('[data-vt-page]')
    const y = (el && getComputedStyle(el).getPropertyValue('--motion-enter-y').trim()) || '4px'
    el?.animate([{ opacity: 0, transform: `translateY(${y})` }, { opacity: 1, transform: 'none' }], { duration: parseFloat(durations.base), easing: easings.out })
    return
  }
  running?.skipTransition()
  // Nama `page` hanya di satu slot: selama flushSync Shell bisa sesaat punya dua [data-vt-page], dan nama ganda membatalkan transisi
  const name = (n: string) => {
    doc.querySelectorAll<HTMLElement>('[data-vt-page]').forEach((el, i) => { el.style.viewTransitionName = i === 0 ? n : '' })
    // navbar bawah ikut lapisan transisi supaya potret halaman tidak menimpanya
    const nav = doc.querySelector<HTMLElement>('[data-vt-bottomnav]')
    if (nav) { nav.style.viewTransitionName = n ? 'bottomnav' : ''; nav.toggleAttribute('data-vt-on', !!n) }
  }
  name('page')
  const t = doc.startViewTransition(() => { flushSync(go); name('page') })
  running = t
  void t.finished.finally(() => {
    if (running !== t) return
    running = null
    name('')
  })
}

// transition: paksa (true) atau matikan (false) pudar halaman; tanpa nilai berlaku aturan shouldTransition
export function navigate(to: string, opts: { replace?: boolean; transition?: boolean } = {}) {
  const go = () => {
    history[opts.replace ? 'replaceState' : 'pushState'](null, '', to)
    useRoute.setState((s) => ({ ...here(), navSeq: s.navSeq + 1 }))
    scrollTo(0, 0)
  }
  if (shouldTransition(useRoute.getState().path, to, opts)) withPageTransition(go, to)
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
