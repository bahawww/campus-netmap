import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { MapRef } from 'react-map-gl/maplibre'
import { useDataStore } from '../../dataStore'
import { editorActions, type ActionGroup, type EditorAction } from '../../editorActions'
import { useEditor } from '../../editorStore'
import { pickableHit } from '../../editorLayers'
import { useMapStore } from '../../store'
import { open as openRing, type Pt } from '../../geo'
import { kbd } from '../../ui'
import { cx } from '../../ui'
import { getTwinPicker } from '../twin3dEdit'

const ORDER: ActionGroup[] = ['Alat', 'Pilih', 'Ubah', 'Susun', 'Ruangan', 'Jaringan', 'Tampilan']
const HIT = ['devices-hit', 'devices', 'doors-hit', 'links-hit', 'rooms-fill'] // urutan sama dengan klik biasa di MapView
const DRAG_PX = 4 // klik-kanan + geser = putar peta (MapLibre), bukan menu
const LONG_MS = 500

// Menu klik-kanan editor: aksi `menu: true` dari registry yang sedang aktif, dikelompokkan per grup.
export default function ContextMenu({ mapRef }: { mapRef: RefObject<MapRef | null> }) {
  const editing = useEditor((s) => s.editing)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const [items, setItems] = useState<EditorAction[]>([])
  const close = useCallback(() => { setAt(null); mapRef.current?.getMap().getCanvas().focus() }, [mapRef])

  useEffect(() => {
    if (!editing) return
    let down: { x: number; y: number; t: number } | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let longFired = false
    const isCanvas = (t: EventTarget | null) => t instanceof HTMLCanvasElement && t.classList.contains('maplibregl-canvas')
    // permukaan peta: canvas, atau pegangan editor (marker DOM) yang menutupi objek terpilih
    const onMap = (t: EventTarget | null) => isCanvas(t) || (t instanceof Element && !!t.closest('.maplibregl-marker'))

    const show = (x: number, y: number) => {
      const list = editorActions().filter((a) => a.surfaces.includes('menu') && a.enabled()).sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group)) // sort stabil: urutan registry terjaga per grup
      if (!list.length) return
      setItems(list)
      setAt({ x, y })
    }
    // Klik-kanan di objek yang belum terpilih memilihnya dulu (hit-test sama dengan onClick)
    const pickUnder = (x: number, y: number) => {
      const map = mapRef.current?.getMap()
      const st = useEditor.getState()
      if (!map || st.tool !== 'select' || st.mode === 'building') return
      const r = map.getCanvas().getBoundingClientRect()
      // 3D aktif: hanya picker twin (layer 2D di bawah pelat bisa salah pilih); selain perangkat tidak mengubah pilihan
      const twin = getTwinPicker()
      if (twin) {
        const hit = twin({ x: x - r.left, y: y - r.top }, true)
        if (hit?.kind === 'device' && !st.selectedIds.includes(hit.id)) st.select([hit.id])
        return
      }
      const layers = HIT.filter((l) => map.getLayer(l))
      const { buildingId, level } = useMapStore.getState()
      // sama dengan klik kiri: lewati layer terkunci dan objek gedung/lantai lain (yang hanya tampil redup)
      const here = (p: Record<string, unknown> | null) => !p?.building || (p.building === buildingId && (p.level === undefined || p.level === level))
      const f = layers.length ? map.queryRenderedFeatures([x - r.left, y - r.top], { layers }).find((h) => pickableHit(h) && here(h.properties)) : undefined
      const id = f?.properties?.id as string | undefined
      if (id && !st.selectedIds.includes(id)) st.select([id])
    }
    const openAt = (x: number, y: number) => { pickUnder(x, y); show(x, y) }

    const onDown = (e: MouseEvent) => {
      if (!onMap(e.target)) return
      down = { x: e.clientX, y: e.clientY, t: Date.now() }
    }
    const onCtx = (e: MouseEvent) => {
      if (!onMap(e.target)) return
      e.preventDefault() // tanpa menu bawaan browser saat mengedit
      if (longFired) { longFired = false; return } // contextmenu susulan dari tahan lama: menu sudah terbuka
      const d = down
      down = null
      if (!d || Date.now() - d.t > 1500 || Math.hypot(e.clientX - d.x, e.clientY - d.y) >= DRAG_PX) return // seret / tombol keyboard
      openAt(e.clientX, e.clientY)
    }
    const onTouchStart = (e: TouchEvent) => {
      clearTimeout(timer)
      longFired = false
      if (!isCanvas(e.target) || e.touches.length !== 1) return
      const { clientX: x, clientY: y } = e.touches[0]
      down = { x, y, t: Date.now() }
      timer = setTimeout(() => { longFired = true; openAt(x, y) }, LONG_MS)
    }
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0]
      if (down && t && Math.hypot(t.clientX - down.x, t.clientY - down.y) > 8) clearTimeout(timer)
    }
    const onTouchEnd = (e: TouchEvent) => {
      clearTimeout(timer)
      if (longFired && e.cancelable) e.preventDefault() // tahan lama jangan jadi klik pilih
    }
    const onKey = (e: KeyboardEvent) => {
      if (!isCanvas(e.target) || !((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu')) return
      e.preventDefault()
      const map = mapRef.current?.getMap()
      if (!map) return
      const r = map.getCanvas().getBoundingClientRect()
      const st = useEditor.getState(), d = useDataStore.getState().data
      const pts: Pt[] = d ? [...d.rooms.features.filter((f) => st.selectedIds.includes(f.properties.id)).flatMap((f) => openRing(f.geometry.coordinates[0])), ...d.devices.features.filter((f) => st.selectedIds.includes(f.properties.id)).map((f) => f.geometry.coordinates as Pt)] : []
      const c = pts.length ? map.project([pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]) : { x: r.width / 2, y: r.height / 2 }
      show(r.left + Math.min(Math.max(c.x, 0), r.width), r.top + Math.min(Math.max(c.y, 0), r.height))
    }
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('contextmenu', onCtx, true)
    document.addEventListener('touchstart', onTouchStart, { capture: true, passive: true })
    document.addEventListener('touchmove', onTouchMove, { capture: true, passive: true })
    document.addEventListener('touchend', onTouchEnd, { capture: true, passive: false })
    document.addEventListener('keydown', onKey, true)
    return () => {
      clearTimeout(timer)
      setAt(null) // editing berakhir: menu tidak boleh muncul lagi nanti
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('contextmenu', onCtx, true)
      document.removeEventListener('touchstart', onTouchStart, true)
      document.removeEventListener('touchmove', onTouchMove, true)
      document.removeEventListener('touchend', onTouchEnd, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [editing, mapRef])

  if (!editing || !at) return null
  return createPortal(<Menu at={at} items={items} onClose={close} />, document.body)
}

function Menu({ at, items, onClose }: { at: { x: number; y: number }; items: EditorAction[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(at)
  const [idx, setIdx] = useState(0)

  // Jepit ke dalam viewport setelah ukuran diketahui
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect()
    if (r) setPos({ x: Math.max(4, Math.min(at.x, window.innerWidth - r.width - 4)), y: Math.max(4, Math.min(at.y, window.innerHeight - r.height - 4)) })
  }, [at])
  useEffect(() => { ref.current?.querySelectorAll<HTMLElement>('[role=menuitem]')[idx]?.focus() }, [idx])
  useEffect(() => {
    const out = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    document.addEventListener('pointerdown', out, true)
    window.addEventListener('blur', onClose)
    window.addEventListener('resize', onClose)
    return () => { document.removeEventListener('pointerdown', out, true); window.removeEventListener('blur', onClose); window.removeEventListener('resize', onClose) }
  }, [onClose])

  const run = (a: EditorAction) => { onClose(); a.run() }
  const n = items.length
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation() // tombol di menu tidak boleh sampai ke pintasan editor (panah = geser, Delete = hapus)
    if (e.key === 'Escape') { e.preventDefault(); return onClose() }
    if (e.key === 'Tab') return e.preventDefault()
    const to = e.key === 'ArrowDown' ? (idx + 1) % n : e.key === 'ArrowUp' ? (idx - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null
    if (to !== null) { e.preventDefault(); setIdx(to) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(items[idx]) }
  }

  return (
    <div ref={ref} role="menu" aria-label="Aksi editor" onKeyDown={onKey} onContextMenu={(e) => e.preventDefault()} style={{ left: pos.x, top: pos.y }} className="enter fixed z-50 min-w-52 rounded-card border border-(--color-border) bg-(--color-bg) p-1 shadow-float">
      {items.map((a, i) => (
        <div key={a.id}>
          {i > 0 && a.group !== items[i - 1].group && <div role="separator" className="mx-2 my-1 h-px bg-(--color-border)" />}
          <button
            type="button"
            role="menuitem"
            tabIndex={i === idx ? 0 : -1}
            onClick={() => run(a)}
            onMouseEnter={() => setIdx(i)}
            className={cx('flex w-full cursor-pointer items-center justify-between gap-6 rounded-ctl px-3 py-1.5 text-left text-caption text-(--color-fg) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface) focus-visible:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-(--color-accent) pointer-coarse:min-h-11')}
          >
            <span>{a.label}</span>
            {a.shortcut && <kbd className={kbd}>{a.shortcut}</kbd>}
          </button>
        </div>
      ))}
    </div>
  )
}
