import { useCallback } from 'react'
import { flushSync } from 'react-dom'
import { create } from 'zustand'

// Router kecil di atas History API: rute aplikasi sedikit dan datar, jadi tanpa dependensi router.
// Server sudah menyajikan index.html untuk semua jalur tanpa ekstensi (server/assets.ts, vite preview).
const here = () =>
  typeof location === 'undefined'
    ? { path: '/', search: '' }
    : { path: location.pathname.replace(/\/+$/, '') || '/', search: location.search }

export const useRoute = create<{ path: string; search: string; navSeq: number }>(() => ({ ...here(), navSeq: 0 }))
if (typeof addEventListener === 'function') addEventListener('popstate', () => useRoute.setState((s) => ({ ...here(), navSeq: s.navSeq + 1 })))

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

// transition: animasikan pergantian halaman dengan View Transitions API bila didukung dan gerak tidak dikurangi
export function navigate(to: string, opts: { replace?: boolean; transition?: boolean } = {}) {
  const go = () => {
    history[opts.replace ? 'replaceState' : 'pushState'](null, '', to)
    useRoute.setState((s) => ({ ...here(), navSeq: s.navSeq + 1 }))
    scrollTo(0, 0)
  }
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
  if (opts.transition && doc.startViewTransition && !reduced()) doc.startViewTransition(() => flushSync(go))
  else go()
}

// Klik tautan internal: tetap <a href> (bisa dibuka di tab baru), klik biasa ditangani router
export const onLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, opts?: { transition?: boolean }) => {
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
