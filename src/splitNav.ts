// Navigasi papan ketik untuk daftar-kiri/detail-kanan (Perangkat, Alarm). Bagian murni dites di tests/splitNav.test.ts.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type RefObject } from 'react'
import { currentTransition } from './router'

export type NavAction = 'next' | 'prev' | 'first' | 'last' | 'open' | 'clear'

interface KeyLike { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean }

// j/k dan panah menggeser kursor, Enter membuka, Esc menutup detail. Kombinasi dengan Ctrl/Cmd/Alt dibiarkan untuk pintasan lain.
export function navAction(e: KeyLike): NavAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null
  switch (e.key) {
    case 'j': case 'ArrowDown': return 'next'
    case 'k': case 'ArrowUp': return 'prev'
    case 'Home': return 'first'
    case 'End': return 'last'
    case 'Enter': return 'open'
    case 'Escape': return 'clear'
    default: return null
  }
}

// Id tujuan dari kursor `from` setelah aksi gerak. Kursor di luar daftar (mis. terfilter) dianggap belum ada: next ke awal, prev ke akhir.
export function stepId(ids: readonly string[], from: string | null, action: NavAction): string | null {
  if (!ids.length) return null
  const i = from === null ? -1 : ids.indexOf(from)
  switch (action) {
    case 'first': return ids[0]
    case 'last': return ids[ids.length - 1]
    case 'next': return ids[Math.min(ids.length - 1, i + 1)]
    case 'prev': return ids[i < 0 ? ids.length - 1 : Math.max(0, i - 1)]
    default: return null
  }
}

const WIDE = '(min-width: 1024px)'
const subscribeWide = (cb: () => void) => {
  const mq = matchMedia(WIDE)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}
/** true bila layar cukup lebar untuk panel terbelah (lg, 1024px); di bawahnya daftar dan detail jadi dua tampilan. */
export const useWide = () => useSyncExternalStore(subscribeWide, () => matchMedia(WIDE).matches, () => true)

const COARSE = '(pointer: coarse)'
const subscribeCoarse = (cb: () => void) => {
  const mq = matchMedia(COARSE)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}
/** true bila pointer utama kasar (jari). Laptop layar sentuh yang pointer utamanya mouse tetap false. */
export const useCoarsePointer = () => useSyncExternalStore(subscribeCoarse, () => matchMedia(COARSE).matches, () => false)

export function useSplitNav({ ids, selectedId, onSelect, onOpen, onClear, listRef, detailRef }: {
  ids: readonly string[]
  selectedId: string | null
  onSelect: (id: string) => void // layar lebar: kursor bergerak = detail ikut (replace, tidak mengotori riwayat)
  onOpen: (id: string) => void // Enter: buka detail (push)
  onClear: () => void // Esc di layar sempit: kembali ke daftar
  listRef: RefObject<HTMLElement | null> // wadah role=listbox yang memuat baris ber-data-id
  detailRef: RefObject<HTMLElement | null>
}) {
  const wide = useWide()
  const [cursor, setCursor] = useState<string | null>(selectedId)

  // Seleksi dari URL (tautan dalam, Back/Forward) menggeser kursor; disesuaikan saat render, bukan di effect
  const [prevSelected, setPrevSelected] = useState(selectedId)
  if (selectedId !== prevSelected) {
    setPrevSelected(selectedId)
    if (selectedId !== null) setCursor(selectedId)
  }

  const active = cursor !== null && ids.includes(cursor) ? cursor : selectedId !== null && ids.includes(selectedId) ? selectedId : null
  const tabbableId = active ?? ids[0] ?? null

  const reveal = useCallback((id: string, focus: boolean) => {
    const el = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-id]') ?? [])].find((n) => n.dataset.id === id)
    if (!el) return false
    if (focus) el.focus({ preventScroll: true })
    if (focus) { el.scrollIntoView({ block: 'nearest' }); return true }
    // Sinkron pilihan (mis. dibuka dari Ringkasan): 'nearest' menaruh baris tepat di bawah kepala daftar yang lengket.
    // Baris yang tidak terlihat (tertutup kepala atau di luar layar) ditengahkan; yang terlihat dibiarkan supaya daftar tidak melompat.
    const hidden = () => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + 8, r.top + r.height / 2); return !hit || !el.contains(hit) }
    const check = () => {
      if (!hidden()) return
      el.scrollIntoView({ block: 'center' })
      // Baris berisi content-visibility:auto: tinggi baris di luar layar hanya taksiran, jadi setelah baris di sekitar target
      // dirender posisinya bergeser. Ulangi beberapa bingkai sampai baris benar-benar terlihat.
      let n = 0
      const again = () => { if (++n > 4 || !el.isConnected) return; if (hidden()) el.scrollIntoView({ block: 'center' }); requestAnimationFrame(again) }
      requestAnimationFrame(again)
    }
    // Selama transisi layar elementFromPoint hanya melihat potretnya, jadi semua baris tampak tertutup: periksa setelah usai
    const vt = currentTransition()
    if (vt) void vt.finished.then(check)
    else check()
    return true
  }, [listRef])

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const act = navAction(e)
    if (!act || act === 'clear') return
    if (act === 'open') {
      if (active === null) return
      e.preventDefault()
      if (active !== selectedId) onOpen(active)
      if (wide) detailRef.current?.focus()
      return
    }
    const next = stepId(ids, active, act)
    if (next === null) return
    e.preventDefault()
    setCursor(next)
    reveal(next, true)
    if (wide && next !== selectedId) onSelect(next)
  }

  // Esc di tampilan detail (layar sempit) menutup detail, di mana pun fokusnya
  const closeRef = useRef(onClear)
  useEffect(() => { closeRef.current = onClear })
  useEffect(() => {
    if (wide || selectedId === null) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return
      closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [wide, selectedId])

  // Kembali ke daftar di layar sempit: fokus mendarat di baris terakhir yang dibuka. Layar lebar: baris terpilih dijaga terlihat.
  const had = useRef(selectedId)
  const pending = useRef<string | null>(null) // seleksi dari URL sebelum baris dirender (data masih dimuat): ditampilkan begitu baris ada
  useEffect(() => {
    if (selectedId === null && had.current !== null && !wide) reveal(had.current, true)
    pending.current = null
    if (selectedId !== null && wide && !reveal(selectedId, false)) pending.current = selectedId // hanya menggulir bila perlu; fokus tidak dicuri
    // Membuka detail di layar sempit: baris yang diketuk hilang, fokus pindah ke panel detail (bukan jatuh ke body)
    if (selectedId !== null && !wide && had.current === null) detailRef.current?.focus({ preventScroll: true })
    had.current = selectedId
  }, [selectedId, wide, reveal, detailRef])
  // Sekali saja per seleksi: perubahan daftar sesudahnya (filter, data live) tidak menarik gulir kembali ke baris terpilih
  useEffect(() => {
    if (pending.current !== null && wide && reveal(pending.current, false)) pending.current = null
  }, [ids, wide, reveal])

  const focusList = () => { if (tabbableId !== null) reveal(tabbableId, true) }

  return { wide, tabbableId, onKeyDown, focusList }
}
