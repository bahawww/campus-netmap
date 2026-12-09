import { useCallback, useState } from 'react'
import { DEFAULT_COLLAPSED } from './model'

const KEY = 'netmap.lapisan.collapsed'
const read = (): Set<string> => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown
    if (Array.isArray(raw)) return new Set(raw.filter((x): x is string => typeof x === 'string'))
  } catch { /* storage diblokir/rusak: pakai bawaan */ }
  return new Set(DEFAULT_COLLAPSED)
}

/** Grup Lapisan yang terlipat; preferensi per pengguna di browser ini. */
export function useCollapsed() {
  const [collapsed, set] = useState(read)
  const toggle = useCallback((key: string, open?: boolean) => set((prev) => {
    const next = new Set(prev)
    if (open ?? next.has(key)) next.delete(key); else next.add(key)
    try { localStorage.setItem(KEY, JSON.stringify([...next])) } catch { /* abaikan */ }
    return next
  }), [])
  return { collapsed, toggle }
}
