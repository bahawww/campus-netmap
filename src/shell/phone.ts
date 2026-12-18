import { useMemo, useSyncExternalStore } from 'react'

// Di bawah lg (1024 px, sama dengan breakpoint AppShell): navbar bawah ponsel menggantikan sidebar
const PHONE_MQ = '(max-width: 1023.98px)'
const sub = (cb: () => void) => { if (typeof matchMedia !== 'function') return () => {}; const mq = matchMedia(PHONE_MQ); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb) }
const get = () => typeof matchMedia === 'function' && matchMedia(PHONE_MQ).matches
export const usePhone = () => useSyncExternalStore(sub, get, () => false)

const mqSub = (q: string) => (cb: () => void) => { if (typeof matchMedia !== 'function') return () => {}; const mq = matchMedia(q); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb) }
/** Media query umum (mis. lebar panel daftar yang baru lega di xl). */
export function useMedia(q: string) {
  return useSyncExternalStore(useMemo(() => mqSub(q), [q]), () => typeof matchMedia === 'function' && matchMedia(q).matches, () => false)
}
