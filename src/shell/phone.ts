import { useSyncExternalStore } from 'react'

// Di bawah lg (1024 px, sama dengan Astryx AppShell): navbar bawah ponsel menggantikan sidebar
const PHONE_MQ = '(max-width: 1023.98px)'
const sub = (cb: () => void) => { if (typeof matchMedia !== 'function') return () => {}; const mq = matchMedia(PHONE_MQ); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb) }
const get = () => typeof matchMedia === 'function' && matchMedia(PHONE_MQ).matches
export const usePhone = () => useSyncExternalStore(sub, get, () => false)
