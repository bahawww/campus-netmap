import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import type { MapRef } from 'react-map-gl/maplibre'
import { buildGraph } from '../analysis'
import type { Pt } from '../geo'
import { EXPLODE_DEFAULT } from '../links'
import type { Devices, Link } from '../types'
import type { Cables3dLayer } from './cables3d'
import type { Coverage3dLayer } from './coverage3d'
import type { Labels3dLayer } from './labels3d'
import type { Twin3dLayer } from './twin3dScene'
import { EXPLODE_STATE, addBookmark, clampExplode, createTween, loadBookmarks, nextExplodePreset, saveBookmarks, startOrbit, tracePath, traceCable, type CamBookmark, type IncidentStop, type Trace, type TraceSel, type TwinViewState, type ViewMode } from './twin3d'
import { DEFAULT_SECTION, type SectionState } from './twin3dSection'
import { rulerLabelAnchor, type RulerPt3d } from './twin3dRuler'
import { normalizeTwinView } from '../twinView'
import { useColorMode } from '../telemetry'
import { useMapStore } from '../store'
import { toast } from '../toast'
import { uid } from '../uid'

export interface TourState {
  active: boolean
  paused: boolean
  index: number
  stops: IncidentStop[]
}
const EMPTY_TOUR: TourState = { active: false, paused: false, index: 0, stops: [] }
const TOUR_STEP_MS = 6000

// Cari-tahu apakah fokus ada di kolom isian (jangan bajak tombol E / Esc)
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

// Satu pintu untuk fitur Digital Twin 3D: terurai, mode tampilan, jejak kabel, bookmark kamera, putar 360, fokus & tur insiden
export function useTwin3d({ mapRef, show3d, buildingId, devices, links, incidentStops = [], traceColor, cables, labels, scene, coverage, explodeRef, initialTwin, onApplyView, onEscape, onExplodeTick }: {
  mapRef: MutableRefObject<MapRef | null>
  show3d: boolean
  buildingId: string
  devices: Devices
  links: Link[]
  incidentStops?: IncidentStop[]
  traceColor: string
  cables: MutableRefObject<{ layer: Cables3dLayer } | null>
  labels: MutableRefObject<{ layer: Labels3dLayer } | null>
  scene: MutableRefObject<{ layer: Twin3dLayer } | null> // gedung + perangkat three.js: terurai = satu uniform
  coverage?: MutableRefObject<{ layer: Coverage3dLayer } | null>
  explodeRef: MutableRefObject<number> // nilai render saat ini (animasi), dibaca juga oleh pemuat layer lazy
  initialTwin?: Partial<TwinViewState>
  onApplyView?: (v: CamBookmark) => void
  onEscape?: () => void // Esc: tutup juga popup kabel milik peta
  onExplodeTick?: (k: number) => void // callback opsional per frame animasi terurai (mass3d, diff3d, bidang potong)
}) {
  const initExplode = clampExplode(initialTwin?.explode ?? EXPLODE_DEFAULT)
  const [explode, setExplodeUi] = useState(initExplode) // nilai target untuk tampilan slider (bukan per frame)
  const [mode, setMode] = useState<ViewMode>(initialTwin?.mode ?? 'terurai')
  const [traceSel, setTraceSel] = useState<TraceSel | null>(initialTwin?.traceSel ?? null)
  const [bookmarks, setBookmarks] = useState<CamBookmark[]>(loadBookmarks)
  const [orbiting, setOrbiting] = useState(false)
  const [section, setSection] = useState<SectionState>(() => initialTwin?.section ?? DEFAULT_SECTION)
  const resetSection = useCallback(() => setSection((s) => (s.active ? { ...s, active: false } : s)), [])
  useEffect(() => { if (initialTwin?.colorMode) useColorMode.getState().setMode(initialTwin.colorMode) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [rulerActive, setRulerActive] = useState(false)
  const [rulerPts, setRulerPts] = useState<RulerPt3d[]>([])
  const [tour, setTour] = useState<TourState>(EMPTY_TOUR)
  const [hasPrevCam, setHasPrevCam] = useState(false)
  const prevCamRef = useRef<CamBookmark | null>(null)
  const tourRef = useRef(tour)
  tourRef.current = tour
  const traceSelRef = useRef(traceSel)
  traceSelRef.current = traceSel
  const sectionActiveRef = useRef(section.active)
  sectionActiveRef.current = section.active
  const explodeTickRef = useRef(onExplodeTick)
  explodeTickRef.current = onExplodeTick
  const stopOrbit = useRef<(() => void) | null>(null)

  const apply = useCallback((k: number) => {
    explodeRef.current = k
    try { mapRef.current?.getMap().setGlobalStateProperty(EXPLODE_STATE, k) } catch { /* gaya belum siap: diterapkan ulang saat style.load */ }
    cables.current?.layer.setExplode(k)
    labels.current?.layer.setExplode(k)
    scene.current?.layer.setExplode(k)
    coverage?.current?.layer.setExplode(k)
    explodeTickRef.current?.(k)
  }, [mapRef, cables, labels, scene, coverage, explodeRef])
  const tween = useRef<ReturnType<typeof createTween> | null>(null)
  tween.current ??= createTween(initExplode, apply)
  const explodeTarget = useRef(initExplode) // tujuan akhir; E bersiklus dari sini, bukan dari nilai animasi, supaya tekan cepat tidak batal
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

  // Tangkap state tampilan 3D penuh + kamera saat ini
  const captureView = useCallback((): TwinViewState | null => {
    const m = mapRef.current?.getMap()
    if (!m) return null
    const c = m.getCenter()
    const ms = useMapStore.getState()
    return normalizeTwinView({
      bid: ms.buildingId,
      level: ms.level,
      is3d: show3d,
      mode,
      explode: explodeTarget.current,
      showCoverage: ms.showCoverage,
      showLinks: ms.showLinks,
      traceSel,
      center: [c.lng, c.lat],
      zoom: m.getZoom(),
      pitch: m.getPitch(),
      bearing: m.getBearing(),
      colorMode: useColorMode.getState().mode,
      section,
    })
  }, [mapRef, show3d, mode, traceSel, section])

  // Kamera & preset tampilan: bookmark lokal + putar 360
  const saveBookmark = useCallback(() => {
    const snap = captureView()
    if (!snap) return
    setBookmarks((cur) => {
      const used = new Set(cur.map((b) => b.name))
      let n = 1
      while (used.has(`Sudut ${n}`)) n++
      const next = addBookmark(cur, { id: uid('v'), name: `Sudut ${n}`, ...snap })
      saveBookmarks(next)
      return next
    })
  }, [captureView])
  const removeBookmark = useCallback((id: string) => setBookmarks((cur) => { const next = cur.filter((b) => b.id !== id); saveBookmarks(next); return next }), [])
  const applyRef = useRef(onApplyView)
  useEffect(() => { applyRef.current = onApplyView })
  const gotoBookmark = useCallback((b: CamBookmark) => {
    stopOrbit.current?.()
    if (b.mode !== undefined) setMode(b.mode)
    if (b.explode !== undefined) setExplode(b.explode, true)
    if (b.traceSel !== undefined) setTraceSel(b.traceSel)
    if (b.section !== undefined) setSection(b.section)
    if (b.colorMode !== undefined) useColorMode.getState().setMode(b.colorMode)
    applyRef.current?.(b)
    mapRef.current?.getMap().easeTo({ center: b.center, zoom: b.zoom, pitch: b.pitch, bearing: b.bearing, duration: 900, essential: true })
  }, [mapRef, setExplode])
  const toggleOrbit = useCallback(() => {
    const m = mapRef.current?.getMap()
    if (!m) return
    if (stopOrbit.current) { stopOrbit.current(); return }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    setTour((t) => (t.active ? EMPTY_TOUR : t))
    setOrbiting(true)
    stopOrbit.current = startOrbit(m, () => { stopOrbit.current = null; setOrbiting(false) })
  }, [mapRef])

  const flyToStop = useCallback((stop: IncidentStop, idx: number) => {
    const m = mapRef.current?.getMap()
    if (!m) return
    const br = ((idx * 35) % 360) - 20
    applyRef.current?.({ id: 'tour', name: stop.name, bid: stop.buildingId, level: stop.level, center: stop.pt, zoom: 19.6, pitch: 62, bearing: br })
    setTraceSel({ kind: 'dev', id: stop.id })
    m.flyTo({ center: stop.pt, zoom: 19.6, pitch: 62, bearing: br, duration: 1200, essential: true })
  }, [mapRef])

  const stopTour = useCallback(() => {
    setTour((t) => (t.active ? EMPTY_TOUR : t))
    setTraceSel(null)
  }, [])

  const toggleTour = useCallback(() => {
    if (tourRef.current.active) { stopTour(); return }
    if (!incidentStops.length) {
      toast.info('Tidak ada perangkat bermasalah untuk tur insiden')
      return
    }
    stopOrbit.current?.()
    if (!prevCamRef.current) {
      const snap = captureView()
      if (snap) { prevCamRef.current = { id: 'prev', name: 'Sebelumnya', ...snap }; setHasPrevCam(true) }
    }
    const stops = [...incidentStops]
    setTour({ active: true, paused: false, index: 0, stops })
    flyToStop(stops[0], 0)
  }, [incidentStops, captureView, flyToStop, stopTour])

  const stepTour = useCallback((delta: number) => {
    const t = tourRef.current
    if (!t.active || !t.stops.length) return
    const next = (t.index + delta + t.stops.length) % t.stops.length
    setTour((cur) => (cur.active ? { ...cur, index: next } : cur))
    flyToStop(t.stops[next], next)
  }, [flyToStop])
  const tourNext = useCallback(() => stepTour(1), [stepTour])
  const tourPrev = useCallback(() => stepTour(-1), [stepTour])
  const tourTogglePause = useCallback(() => setTour((t) => (t.active ? { ...t, paused: !t.paused } : t)), [])

  const focusDevice = useCallback((id: string, padding?: { left: number; top: number; right: number; bottom: number }) => {
    const m = mapRef.current?.getMap()
    if (!m) return
    stopOrbit.current?.()
    setTour((t) => (t.active ? EMPTY_TOUR : t))
    const f = devices.features.find((x) => x.properties.id === id)
    if (!f || f.properties.level < 0) return
    if (!prevCamRef.current) {
      const snap = captureView()
      if (snap) { prevCamRef.current = { id: 'prev', name: 'Sebelumnya', ...snap }; setHasPrevCam(true) }
    }
    const pt = f.geometry.coordinates as Pt
    const zoom = Math.min(20.5, Math.max(m.getZoom(), 19.6))
    const br = m.getBearing()
    applyRef.current?.({ id: 'focus', name: f.properties.name, bid: f.properties.building, level: f.properties.level, center: pt, zoom, pitch: 64, bearing: br })
    setTraceSel({ kind: 'dev', id })
    m.flyTo({ center: pt, zoom, pitch: 64, bearing: br, duration: 900, essential: true, ...(padding ? { padding } : {}) })
  }, [mapRef, devices.features, captureView])

  const returnCamera = useCallback(() => {
    const prev = prevCamRef.current
    if (!prev) return
    prevCamRef.current = null
    setHasPrevCam(false)
    setTour(EMPTY_TOUR)
    gotoBookmark(prev)
    setTraceSel(prev.traceSel ?? null)
  }, [gotoBookmark])

  useEffect(() => {
    if (!tour.active || tour.paused) return
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      stepTour(1)
    }, TOUR_STEP_MS)
    return () => window.clearInterval(id)
  }, [tour.active, tour.paused, stepTour])

  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!m || !tour.active || tour.paused) return
    const el = m.getCanvasContainer()
    const pause = () => setTour((t) => (t.active && !t.paused ? { ...t, paused: true } : t))
    const EVENTS = ['pointerdown', 'wheel', 'touchstart'] as const
    for (const ev of EVENTS) el.addEventListener(ev, pause, { passive: true })
    return () => { for (const ev of EVENTS) el.removeEventListener(ev, pause) }
  }, [mapRef, tour.active, tour.paused])

  useEffect(() => {
    if (!show3d) {
      stopOrbit.current?.()
      setTour(EMPTY_TOUR)
      prevCamRef.current = null
      setHasPrevCam(false)
      setRulerActive(false)
      setRulerPts([])
    }
  }, [show3d])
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
      if (e.defaultPrevented || e.repeat || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (document.querySelector('dialog[open], [role=menu]')) return // dialog / menu terbuka memegang tombolnya sendiri
      if (e.key === 'e' || e.key === 'E') { e.preventDefault(); setExplode(nextExplodePreset(explodeTarget.current)) }
      else if (e.key === 'Escape') {
        let handled = false
        if (traceSelRef.current) { setTraceSel(null); handled = true }
        if (tourRef.current.active) { stopTour(); handled = true }
        else if (rulerActive) { clearRuler(); handled = true }
        else if (sectionActiveRef.current) { resetSection(); handled = true }
        if (handled) e.preventDefault()
        escRef.current?.()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [show3d, setExplode, rulerActive, clearRuler, resetSection, stopTour])

  return { explode, setExplode, mode, setMode, trace, traceDevices, reapplyTrace, traceSel, setTraceSel, bookmarks, saveBookmark, removeBookmark, gotoBookmark, captureView, orbiting, toggleOrbit, section, setSection, resetSection, rulerActive, toggleRuler, rulerPts, addRulerPt, clearRuler, reapplyRuler, tour, toggleTour, tourNext, tourPrev, tourTogglePause, stopTour, focusDevice, returnCamera, hasPrevCam }
}
