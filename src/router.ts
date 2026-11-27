import { flushSync } from 'react-dom'
import { create } from 'zustand'

// Router kecil di atas History API: rute aplikasi sedikit dan datar, jadi tanpa dependensi router.
// Server sudah menyajikan index.html untuk semua jalur tanpa ekstensi (server/assets.ts, vite preview).
const here = () => ({ path: location.pathname.replace(/\/+$/, '') || '/', search: location.search })
export const useRoute = create<{ path: string; search: string }>(() => here())
addEventListener('popstate', () => useRoute.setState(here()))

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

// transition: animasikan pergantian halaman dengan View Transitions API bila didukung dan gerak tidak dikurangi
export function navigate(to: string, opts: { replace?: boolean; transition?: boolean } = {}) {
  const go = () => {
    history[opts.replace ? 'replaceState' : 'pushState'](null, '', to)
    useRoute.setState(here())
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
