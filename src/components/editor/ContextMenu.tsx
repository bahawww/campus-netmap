import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { MapRef } from 'react-map-gl/maplibre'
import { useDataStore } from '../../dataStore'
import { editorActions } from '../../editorActions'
import { useUndo } from '../../collab'
import { menuItems, menuKind, type MenuItem, type MenuKind } from '../../editorMenu'
import type { Icon } from '../../icons'
import { ActionRow } from './kit'
import { useEditor } from '../../editorStore'
import { pickableHit } from '../../editorLayers'
import { useMapStore } from '../../store'
import { open as openRing, type Pt } from '../../geo'
import { getTwinPicker } from '../twin3dEdit'

const HIT = ['devices-hit', 'devices', 'doors-hit', 'links-hit', 'rooms-fill'] // urutan sama dengan klik biasa di MapView
const Blank: Icon = (p) => <svg {...p} /> // jaga kolom ikon untuk aksi tanpa ikon supaya label sejajar
const DRAG_PX = 4 // klik-kanan + geser = putar peta (MapLibre), bukan menu
const LONG_MS = 500

// Menu klik-kanan editor (2D dan 3D): aksi `menu` dari registry yang berlaku, dikelompokkan sesuai Properti.
export default function ContextMenu({ mapRef }: { mapRef: RefObject<MapRef | null> }) {
  const editing = useEditor((s) => s.editing)
  const [at, setAt] = useState<{ x: number; y: number; key?: boolean } | null>(null)
  const [kind, setKind] = useState<MenuKind>('empty')
  const close = useCallback(() => { setAt(null); mapRef.current?.getMap().getCanvas().focus() }, [mapRef])

  useEffect(() => {
    if (!editing) return
    let down: { x: number; y: number; t: number } | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let longFired = false
    const isCanvas = (t: EventTarget | null) => t instanceof HTMLCanvasElement && t.classList.contains('maplibregl-canvas')
    // permukaan peta: canvas, atau pegangan editor (marker DOM) yang menutupi objek terpilih
    const onMap = (t: EventTarget | null) => isCanvas(t) || (t instanceof Element && !!t.closest('.maplibregl-marker'))

    const show = (x: number, y: number, key?: boolean) => {
      setKind(menuKind(useEditor.getState().selectedIds, useDataStore.getState().data))
      setAt({ x, y, key })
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
      show(r.left + Math.min(Math.max(c.x, 0), r.width), r.top + Math.min(Math.max(c.y, 0), r.height), true)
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
  return createPortal(<Menu at={at} kind={kind} onClose={close} />, document.body)
}

function Menu({ at, kind, onClose }: { at: { x: number; y: number; key?: boolean }; kind: MenuKind; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(at)
  const canUndo = useUndo((s) => s.canUndo)
  const canRedo = useUndo((s) => s.canRedo)
  const items = menuItems(kind, editorActions(), { undo: canUndo, redo: canRedo })
  const live = items.flatMap((a, i) => (a.disabled ? [] : [i])) // navigasi panah melewati baris nonaktif
  // dibuka mouse: fokus di wadah (tanpa cincin di baris pertama); dibuka keyboard: baris pertama
  const [idx, setIdx] = useState(() => (at.key ? live[0] ?? -1 : -1))

  // Balik arah di tepi layar (seperti menu OS), jepit bila tetap tidak muat
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    const fit = (p: number, size: number, max: number) => Math.max(4, Math.min(p + size > max - 4 ? p - size : p, max - size - 4))
    setPos({ x: fit(at.x, r.width, window.innerWidth), y: fit(at.y, r.height, window.innerHeight) })
  }, [at])
  useEffect(() => { (idx >= 0 ? ref.current?.querySelectorAll<HTMLElement>('[role=menuitem]')[idx] : ref.current)?.focus() }, [idx])
  useEffect(() => {
    const out = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    document.addEventListener('pointerdown', out, true)
    window.addEventListener('blur', onClose)
    window.addEventListener('resize', onClose)
    return () => { document.removeEventListener('pointerdown', out, true); window.removeEventListener('blur', onClose); window.removeEventListener('resize', onClose) }
  }, [onClose])

  const run = (a: MenuItem) => { if (a.disabled) return; onClose(); a.run() }
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation() // tombol di menu tidak boleh sampai ke pintasan editor (panah = geser, Delete = hapus)
    if (e.key === 'Escape') { e.preventDefault(); return onClose() }
    if (e.key === 'Tab') return e.preventDefault()
    const n = live.length, k = live.indexOf(idx)
    const to = !n ? null : e.key === 'ArrowDown' ? live[(k + 1) % n] : e.key === 'ArrowUp' ? live[k < 0 ? n - 1 : (k - 1 + n) % n] : e.key === 'Home' ? live[0] : e.key === 'End' ? live[n - 1] : null
    if (to != null) { e.preventDefault(); setIdx(to) }
    else if ((e.key === 'Enter' || e.key === ' ') && items[idx]) { e.preventDefault(); run(items[idx]) }
  }

  return (
    <div ref={ref} role="menu" aria-label="Aksi editor" tabIndex={-1} onKeyDown={onKey} onContextMenu={(e) => e.preventDefault()} style={{ left: pos.x, top: pos.y }} className="enter fixed z-50 max-h-[calc(100dvh-8px)] w-max max-w-[calc(100vw-8px)] min-w-60 overflow-y-auto overscroll-contain rounded-card outline-none border border-(--color-border) bg-(--color-bg) p-1 shadow-float">
      {items.map((a, i) => (
        // pointermove bergerak, bukan mouseenter: menu dari keyboard bisa muncul di bawah kursor diam dan mencuri fokus baris
        <div key={a.id} onPointerMove={(e) => (e.movementX || e.movementY) && !a.disabled && idx !== i && setIdx(i)}>
          {i > 0 && a.group !== items[i - 1].group && <div role="separator" className="mx-2 my-1 h-px bg-(--color-border)" />}
          <ActionRow role="menuitem" icon={a.icon ?? Blank} label={a.label} kbd={a.kbd} danger={a.danger} disabled={a.disabled} tabIndex={i === idx ? 0 : -1} onClick={() => run(a)} />
        </div>
      ))}
    </div>
  )
}
