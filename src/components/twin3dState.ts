import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import type { MapRef } from 'react-map-gl/maplibre'
import { buildGraph } from '../analysis'
import { EXPLODE_DEFAULT } from '../links'
import type { Devices, Link } from '../types'
import type { Cables3dLayer } from './cables3d'
import type { Coverage3dLayer } from './coverage3d'
import type { Labels3dLayer } from './labels3d'
import type { Twin3dLayer } from './twin3dScene'
import { EXPLODE_STATE, addBookmark, clampExplode, createTween, loadBookmarks, nextExplodePreset, saveBookmarks, startOrbit, tracePath, traceCable, type CamBookmark, type Trace, type ViewMode } from './twin3d'
import { DEFAULT_SECTION, type SectionState } from './twin3dSection'
import { rulerLabelAnchor, type RulerPt3d } from './twin3dRuler'
import { uid } from '../uid'

// Cari-tahu apakah fokus ada di kolom isian (jangan bajak tombol E / Esc)
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

// Satu pintu untuk fitur Digital Twin 3D: terurai, mode tampilan, jejak kabel, bookmark kamera, putar 360
export function useTwin3d({ mapRef, show3d, buildingId, devices, links, traceColor, cables, labels, scene, coverage, explodeRef, onEscape }: {
  mapRef: MutableRefObject<MapRef | null>
  show3d: boolean
  buildingId: string
  devices: Devices
  links: Link[]
  traceColor: string
  cables: MutableRefObject<{ layer: Cables3dLayer } | null>
  labels: MutableRefObject<{ layer: Labels3dLayer } | null>
  scene: MutableRefObject<{ layer: Twin3dLayer } | null> // gedung + perangkat three.js: terurai = satu uniform
  coverage?: MutableRefObject<{ layer: Coverage3dLayer } | null>
  explodeRef: MutableRefObject<number> // nilai render saat ini (animasi), dibaca juga oleh pemuat layer lazy
  onEscape?: () => void // Esc: tutup juga popup kabel milik peta
}) {
  const [explode, setExplodeUi] = useState(EXPLODE_DEFAULT) // nilai target untuk tampilan slider (bukan per frame)
  const [mode, setMode] = useState<ViewMode>('terurai')
  const [traceSel, setTraceSel] = useState<{ kind: 'dev' | 'cable'; id: string } | null>(null)
  const [bookmarks, setBookmarks] = useState<CamBookmark[]>(loadBookmarks)
  const [orbiting, setOrbiting] = useState(false)
  const [section, setSection] = useState<SectionState>(DEFAULT_SECTION)
  const resetSection = useCallback(() => setSection((s) => (s.active ? { ...s, active: false } : s)), [])
  const [rulerActive, setRulerActive] = useState(false)
  const [rulerPts, setRulerPts] = useState<RulerPt3d[]>([])
  const stopOrbit = useRef<(() => void) | null>(null)

  const apply = useCallback((k: number) => {
    explodeRef.current = k
    try { mapRef.current?.getMap().setGlobalStateProperty(EXPLODE_STATE, k) } catch { /* gaya belum siap: diterapkan ulang saat style.load */ }
    cables.current?.layer.setExplode(k)
    labels.current?.layer.setExplode(k)
    scene.current?.layer.setExplode(k)
    coverage?.current?.layer.setExplode(k)
  }, [mapRef, cables, labels, scene, coverage, explodeRef])
  const tween = useRef<ReturnType<typeof createTween> | null>(null)
  tween.current ??= createTween(EXPLODE_DEFAULT, apply)
  const explodeTarget = useRef(EXPLODE_DEFAULT) // tujuan akhir; E bersiklus dari sini, bukan dari nilai animasi, supaya tekan cepat tidak batal
  const setExplode = useCallback((k: number, animate = true) => {
    const v = clampExplode(k)
    explodeTarget.current = v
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
  const traceArg = useMemo(() => {
    if (!trace || !trace.steps.length) return null
    const dir = new Map<string, boolean>()
    // aliran: dari ujung hilir ke inti; true bila kabel disimpan a→b tetapi alirannya b→a
    for (const s of trace.steps) { const l = links.find((x) => x.id === s.link); dir.set(s.link, !!l && l.a !== s.from) }
    return { color: traceColor, dir }
  }, [trace, links, traceColor])
  const traceArgRef = useRef(traceArg)
  useEffect(() => { traceArgRef.current = traceArg }, [traceArg])
  // Dipanggil peta saat layer kabel dibuat ulang (ganti tema / layer dipasang lagi): jejak aktif tidak hilang
  const reapplyTrace = useCallback(() => { const c = cables.current; c?.layer.setTrace(traceArgRef.current) }, [cables])
  useEffect(() => { traceArgRef.current = traceArg; reapplyTrace() }, [traceArg, reapplyTrace, show3d])
  const traceDevices = useMemo(() => (trace ? new Set(trace.devices) : null), [trace])

  // Kamera: bookmark + putar 360
  const saveBookmark = useCallback(() => {
    const m = mapRef.current?.getMap()
    if (!m) return
    const c = m.getCenter()
    setBookmarks((cur) => {
      const next = addBookmark(cur, { id: uid('v'), name: `Sudut ${cur.length + 1}`, center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing() })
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
  useEffect(() => { if (!show3d) { stopOrbit.current?.(); setRulerActive(false); setRulerPts([]) } }, [show3d])
  useEffect(() => { setRulerPts([]) }, [buildingId])

  const toggleRuler = useCallback(() => setRulerActive((v) => { if (v) setRulerPts([]); return !v }), [])
  const addRulerPt = useCallback((p: RulerPt3d) => setRulerPts((cur) => (cur.length >= 2 ? [p] : [...cur, p])), [])
  const clearRuler = useCallback(() => { setRulerActive(false); setRulerPts([]) }, [])
  const rulerStateRef = useRef({ show3d, rulerPts, buildingId })
  const reapplyRuler = useCallback(() => {
    const { show3d: s3, rulerPts: pts, buildingId: bid } = rulerStateRef.current
    scene.current?.layer.setRuler(s3 && pts.length ? pts : null)
    labels.current?.layer.setRulerLabel(s3 && pts.length >= 2 ? rulerLabelAnchor(pts[0], pts[1], bid) : null)
  }, [scene, labels])
  useEffect(() => {
    rulerStateRef.current = { show3d, rulerPts, buildingId }
    reapplyRuler()
  }, [show3d, rulerPts, buildingId, reapplyRuler])

  // Pintasan: E = ganti preset terurai, Esc = hapus jejak & penggaris 3D
  const escRef = useRef(onEscape)
  useEffect(() => { escRef.current = onEscape })
  useEffect(() => {
    if (!show3d) return
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (document.querySelector('dialog[open], [role=menu]')) return // dialog / menu terbuka memegang tombolnya sendiri
      if (e.key === 'e' || e.key === 'E') { e.preventDefault(); setExplode(nextExplodePreset(explodeTarget.current)) }
      else if (e.key === 'Escape') {
        setTraceSel(null)
        if (rulerActive) clearRuler()
        else resetSection()
        escRef.current?.()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [show3d, setExplode, rulerActive, clearRuler, resetSection])

  return { explode, setExplode, mode, setMode, trace, traceDevices, reapplyTrace, traceSel, setTraceSel, bookmarks, saveBookmark, removeBookmark, gotoBookmark, orbiting, toggleOrbit, section, setSection, resetSection, rulerActive, toggleRuler, rulerPts, addRulerPt, clearRuler, reapplyRuler }
}
