// Ingatan menu: pindah menu lalu kembali = tampilan terakhir (periode, filter, urutan, posisi gulir, sudut peta), bukan bawaan.
// Hanya klik menu yang memulihkan (menuHref); tautan lain ke halaman yang sama tetap apa adanya. Hanya di memori halaman:
// keluar akun memuat ulang dokumen, jadi tidak ada yang menyeberang ke akun lain.
import { useCallback, useState } from 'react'

// Param yang merupakan pilihan tampilan. Yang tidak terdaftar (form, lihat, node, tab detail perangkat) sekali pakai: tidak dipulihkan.
const KEEP: Record<string, readonly string[]> = {
  '/pemantauan': ['gedung', 'rentang'],
  '/laporan': ['hari'],
  '/perangkat': ['status', 'jenis', 'gedung', 'port', 'q', 'urut', 'arah', 'hal'],
  '/alarm': ['tab', 'status', 'level', 'gedung', 'q'],
  '/akses': ['tab', 'aksi', 'aktor', 'cari', 'hari'],
}
const TWIN = '/digital-twin'

const views = new Map<string, string>()
const scrolls = new Map<string, number>()
let twinSnapshot: (() => string) | null = null

const baseOf = (path: string) => `/${path.split('/')[1] ?? ''}`

/** Digital twin mendaftarkan potret tampilannya (gedung, lantai, 3D, kamera) sebagai query string; kembalikan fungsi pelepas. */
export function registerTwinSnapshot(fn: () => string) {
  twinSnapshot = fn
  return () => { if (twinSnapshot === fn) twinSnapshot = null }
}

/** Catat tampilan yang akan ditinggalkan. Query kosong ikut dicatat: kembali ke bawaan juga sebuah pilihan. */
export function rememberView(path: string, search: string, scrollTop: number) {
  const base = baseOf(path)
  if (base === TWIN) {
    if (twinSnapshot) views.set(base, twinSnapshot())
  } else {
    const from = new URLSearchParams(search), out = new URLSearchParams()
    for (const k of KEEP[base] ?? []) { const v = from.get(k); if (v) out.set(k, v) }
    const qs = out.toString()
    views.set(base, qs ? `?${qs}` : '')
  }
  if (path === base) scrolls.set(path, scrollTop)
}

export const savedScroll = (path: string) => scrolls.get(path) ?? 0

/** Alamat tujuan satu klik menu. tab: item navbar ponsel (memulihkan Peta/Topologi); sidebar punya item sendiri untuk itu. */
export function menuHref(href: string, tab = false): string {
  if (/[?#]/.test(href)) return href
  const search = views.get(href) ?? ''
  if (href !== TWIN || tab) return href + search
  const q = new URLSearchParams(search)
  q.delete('view')
  const qs = q.toString()
  return qs ? `${href}?${qs}` : href
}

const kept = new Map<string, unknown>()
/** useState yang nilainya bertahan saat halaman dibongkar lalu dibuka lagi (pilihan kecil yang tidak perlu ada di URL). */
export function useKept<T>(key: string, initial: T): [T, (next: T | ((cur: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => (kept.has(key) ? kept.get(key) as T : initial))
  const set = useCallback((next: T | ((cur: T) => T)) => {
    setValue((cur) => {
      const v = typeof next === 'function' ? (next as (c: T) => T)(cur) : next
      kept.set(key, v)
      return v
    })
  }, [key])
  return [value, set]
}

/** Hanya untuk tes. */
export function forgetMenus() { views.clear(); scrolls.clear(); kept.clear() }
