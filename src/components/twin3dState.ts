import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import type { MapRef } from 'react-map-gl/maplibre'
import { buildGraph } from '../analysis'
import { EXPLODE_DEFAULT } from '../links'
import type { Devices, Link } from '../types'
import type { Cables3dLayer } from './cables3d'
import type { Labels3dLayer } from './labels3d'
import { EXPLODE_STATE, addBookmark, clampExplode, createTween, loadBookmarks, nextExplodePreset, saveBookmarks, startOrbit, tracePath, traceCable, type CamBookmark, type Trace, type ViewMode } from './twin3d'

// Cari-tahu apakah fokus ada di kolom isian (jangan bajak tombol E / Esc)
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

// Satu pintu untuk fitur Digital Twin 3D: terurai, mode tampilan, jejak kabel, bookmark kamera, putar 360
export function useTwin3d({ mapRef, show3d, devices, links, traceColor, cables, labels, explodeRef }: {
  mapRef: MutableRefObject<MapRef | null>
  show3d: boolean
  devices: Devices
  links: Link[]
  traceColor: string
  cables: MutableRefObject<{ layer: Cables3dLayer } | null>
  labels: MutableRefObject<{ layer: Labels3dLayer } | null>
  explodeRef: MutableRefObject<number> // nilai render saat ini (animasi), dibaca juga oleh pemuat layer lazy
}) {
  const [explode, setExplodeUi] = useState(EXPLODE_DEFAULT) // nilai target untuk tampilan slider (bukan per frame)
  const [mode, setMode] = useState<ViewMode>('terurai')
  const [traceSel, setTraceSel] = useState<{ kind: 'dev' | 'cable'; id: string } | null>(null)
  const [bookmarks, setBookmarks] = useState<CamBookmark[]>(loadBookmarks)
  const [orbiting, setOrbiting] = useState(false)
  const stopOrbit = useRef<(() => void) | null>(null)

  const apply = useCallback((k: number) => {
    explodeRef.current = k
    try { mapRef.current?.getMap().setGlobalStateProperty(EXPLODE_STATE, k) } catch { /* gaya belum siap: diterapkan ulang saat style.load */ }
    cables.current?.layer.setExplode(k)
    labels.current?.layer.setExplode(k)
  }, [mapRef, cables, labels, explodeRef])
  const tween = useRef<ReturnType<typeof createTween> | null>(null)
  tween.current ??= createTween(EXPLODE_DEFAULT, apply)
  const setExplode = useCallback((k: number, animate = true) => {
    const v = clampExplode(k)
    setExplodeUi(v)
    if (animate) tween.current!.to(v); else tween.current!.set(v)
  }, [])

  // Terapkan ulang saat gaya dimuat (ganti tema = gaya baru, global-state hilang) dan saat 3D dinyalakan
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!show3d || !m) return
    const set = () => { try { m.setGlobalStateProperty(EXPLODE_STATE, explodeRef.current) } catch { /* abaikan */ } }
    set()
    m.on('style.load', set)
    return () => { m.off('style.load', set) }
  }, [show3d, mapRef, explodeRef])
  useEffect(() => () => { tween.current?.stop(); stopOrbit.current?.() }, [])

  // Jejak jalur: graf dibangun hanya saat ada pilihan jejak
  const trace = useMemo<Trace | null>(() => {
    if (!show3d || !traceSel) return null
    const g = buildGraph(devices, links)
    return traceSel.kind === 'dev' ? tracePath(g, devices, traceSel.id) : traceCable(g, devices, traceSel.id)
  }, [show3d, traceSel, devices, links])
  useEffect(() => {
    const dir = new Map<string, boolean>()
    // aliran: dari ujung hilir ke inti; true bila kabel disimpan a→b tetapi alirannya b→a
    for (const s of trace?.steps ?? []) { const l = links.find((x) => x.id === s.link); dir.set(s.link, !!l && l.a !== s.from) }
    cables.current?.layer.setTrace(trace && trace.steps.length ? { color: traceColor, dir } : null)
  }, [trace, links, traceColor, cables, show3d])
  const traceDevices = useMemo(() => (trace ? new Set(trace.devices) : null), [trace])
  const traceLinks = useMemo(() => (trace ? new Set(trace.links) : null), [trace])

  // Kamera: bookmark + putar 360
  const saveBookmark = useCallback(() => {
    const m = mapRef.current?.getMap()
    if (!m) return
    const c = m.getCenter()
    setBookmarks((cur) => {
      const next = addBookmark(cur, { id: Date.now().toString(36), name: `Sudut ${cur.length + 1}`, center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing() })
      saveBookmarks(next)
      return next
    })
  }, [mapRef])
  const removeBookmark = useCallback((id: string) => setBookmarks((cur) => { const next = cur.filter((b) => b.id !== id); saveBookmarks(next); return next }), [])
  const gotoBookmark = useCallback((b: CamBookmark) => { stopOrbit.current?.(); mapRef.current?.getMap().easeTo({ center: b.center, zoom: b.zoom, pitch: b.pitch, bearing: b.bearing, duration: 900, essential: true }) }, [mapRef])
  const toggleOrbit = useCallback(() => {
    const m = mapRef.current?.getMap()
    if (!m) return
    if (stopOrbit.current) { stopOrbit.current(); return }
    setOrbiting(true)
    stopOrbit.current = startOrbit(m, () => { stopOrbit.current = null; setOrbiting(false) })
  }, [mapRef])
  useEffect(() => { if (!show3d) stopOrbit.current?.() }, [show3d])

  // Pintasan: E = ganti preset terurai, Esc = hapus jejak
  useEffect(() => {
    if (!show3d) return
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'e' || e.key === 'E') { e.preventDefault(); setExplode(nextExplodePreset(explodeRef.current)) }
      else if (e.key === 'Escape') setTraceSel(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [show3d, setExplode, explodeRef])

  return { explode, setExplode, mode, setMode, trace, traceDevices, traceLinks, traceSel, setTraceSel, bookmarks, saveBookmark, removeBookmark, gotoBookmark, orbiting, toggleOrbit }
}
