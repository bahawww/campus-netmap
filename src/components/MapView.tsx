import '../maplibreWorker' // harus sebelum peta dibuat; sengaja di sini agar maplibre tidak ikut entry
import { mergeTwinViewQuery } from '../twinView'
import { registerTwinSnapshot } from '../menuMemory'
import { useRoute, writeQueryParam } from '../router'
import { type ReactNode, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useCriticalFloat } from '../shell/CriticalAlarm'
import Map, { Layer, Marker, Popup, Source, type MapLayerMouseEvent, type MapLayerTouchEvent, type MapRef } from 'react-map-gl/maplibre'
import { ArrowLeft, ArrowRight, ChevronRight, Crosshair, House, Minus, Pause, Plus, Play, X } from '../icons'
import { MercatorCoordinate, type ExpressionSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import './mapPhone.css'
import { buildingMatchesSite, deviceMatchesVlan, linkMatchesVlan, useMapStore } from '../store'
import { useOffline } from '../offlineEdits'
import { useEditor, justDragged, markDragEnd, snapMove, cableSnap, gridPt, snapPoint, devicePt, doorTarget, view, usePointer, onFrame, flushFrame } from '../editorStore'
import { useDataStore } from '../dataStore'
import { angleDeg, areaM2, bbox, boxSizeM, center, close, doorSwing, floorShape, mPerDeg, distM, linkPath, open, orthoPt, rectRing, sizeM, squarePt, type Guide, type Pt } from '../geo'
import { placeLabels } from '../bldLabel'
import { guideFeatures } from '../guides'
import { beginDragUndo, deltaLabel, endDragUndo, parseMove, spaceSnap } from '../dragAssist'
import type { Building, Devices, Doors, FloorPlan, Link, Rooms } from '../types'
import EditorLayer from './EditorLayer'
import ApPlannerLayer from './ApPlannerLayer'
import Marquee from './Marquee'
import { belowRoomsOf, categoryOf, isPickable, isVisible, pickableHit, pickableLayer, useEditorLayers, voidRingsOf } from '../editorLayers'
import LinkLayer from './LinkLayer'
import DiffLayer2d from './DiffLayer2d'
import { diffData, diffLookup } from '../diff'
import { useDiffStore } from '../diffStore'
import Collaborators from './Collaborators'
import Ruler from './Ruler'
import ContextMenu from './editor/ContextMenu'
import { follow, setPresence, useFollow, usePeers } from '../collab'
import { coverageCached } from '../coverage'
import { buildGraph, impactWaves, useAnalysis } from '../analysis'
import { splitPreview } from '../split'
import { effStatus, useLiveDevices } from '../live'
import { deviceClients, deviceColor, deviceTelemetryStatus, floorHealthOf, linkTelemetry, useColorMode, useTelemetry } from '../telemetry'
import { CAMERA_GLIDE_MS, buildingCode, countStatus, focusPadding, offscreenForSelect, pinAlpha, pinCompact } from '../twinLevel'
import { basemapLayerHidden, useBaseStyle } from '../basemap'
import { useTheme } from '../theme'
import { EXPLODE_DEFAULT, cableHiddenByFloor, deviceCube, elevation, explodeFactor, floorH, linkMeta, riseBetween } from '../links'
import { wallPose, wallSegs, type WallSeg } from './wallMount'
import { mountOf } from '../mount'
import { SLAB_H, buildStoreys3d, buildTwinRoomFloors, type StoreyFeature } from './storeys3d'
import { BASE_EXPR, EXPLODE_STATE, TOP_EXPR, buildIncidentStops, clampExplode, floorTier, type CamBookmark, type TwinViewState } from './twin3d'
import { buildPlanes, computeSectionBounds } from './twin3dSection'
import { useTwin3d } from './twin3dState'
import { Twin3dControls } from './twin3dControls'
import type { FloorState, Twin3dLayer } from './twin3dScene'
import type { TwinDevice, TwinHit } from './twin3dGeom'
import { canEditIn3d, useEdit3d, drag3dEnd, drag3dFrame, mapTwin3dClick, setTwinPicker, toLngLatFrame } from './twin3dEdit'
import { hitSizes, resolvePick } from './mapPick'
import { issueRadius, issuesToGeoJSON, useIssues } from '../checks'
import { useCoarsePointer } from '../splitNav'
import { shapeOf, stairDir, stairInfo } from '../stairs'
import { stairPlan2d } from '../stairPlan2d'
import { planCorners, planUrl, shiftPlan, usePlan, usePlanUpload } from '../plan'
import UnderlayLayer from './UnderlayLayer'
import OnionLayer from './OnionLayer'
import { IconButton } from '../ui'
import { FLOAT, FLOAT_PILL } from './mapFloat'
import { glide } from './editor/glide'
import { STATUS_LABEL } from '../labels'
import { floorLabel } from '../dataUtil'
import { floorBelow } from '../dataFloor'
import { MAP, resolveStoredColor } from '../mapPalette'
import { ensureMapImages } from '../deviceIcons'
import DeviceIcon from './DeviceIcon'
import { num, unit } from '../format'
import { PERF_ON, attachPerfStats } from '../perfStats'
import { dblRename } from './editorShortcuts'
import { cn } from '../ui/cn'

const TYPE_NAME: Record<string, string> = { router: 'Router', switch: 'Switch', ap: 'Access point', server: 'Server' }
// Di bawah zoom ini yang tampil gedung; makin dekat, lantai/ruangan/perangkat muncul
const FLOOR_ZOOM = 17.5
// Peta dikunci dalam radius 800 m dari Politeknik Negeri Semarang (110.43417, -7.05281); batas ini juga membatasi zoom out
const MAX_BOUNDS: [number, number, number, number] = [110.426927, -7.060045, 110.441413, -7.045575]
const MAX_BOUNDS_PAD_M = 800

function isValidPt(p: unknown): p is Pt {
  return Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])
}

/** Ekspresi MapLibre fill-opacity gedung; 'zoom' selalu di level teratas agar valid di MapLibre. */
export function bldFillOpacityExpr(overview: boolean): ExpressionSpecification {
  return overview
    ? ['case', ['boolean', ['get', 'siteDim'], false], 0.18, 0.85]
    : [
        'interpolate',
        ['linear'],
        ['zoom'],
        17,
        ['case', ['boolean', ['get', 'siteDim'], false], 0.18, 0.9],
        18.5,
        ['case', ['boolean', ['get', 'siteDim'], false], 0.18, 0.4],
      ]
}

/** Menghitung batas gerak peta dinamis yang membungkus seluruh gedung dengan margin meter aman. */
export function computeMaxBounds(
  buildings: readonly Pick<Building, 'outline' | 'center'>[],
  padM = MAX_BOUNDS_PAD_M,
): [number, number, number, number] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  const push = (p: unknown) => {
    if (!isValidPt(p)) return
    if (p[0] < minX) minX = p[0]
    if (p[0] > maxX) maxX = p[0]
    if (p[1] < minY) minY = p[1]
    if (p[1] > maxY) maxY = p[1]
  }
  for (const b of buildings) {
    if (Array.isArray(b.outline)) for (const p of b.outline) push(p)
    push(b.center)
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
    return [...MAX_BOUNDS]
  }
  const safePad = Number.isFinite(padM) && padM > 0 ? padM : 0
  const m = mPerDeg((minY + maxY) / 2)
  const dx = m.x > 0 ? safePad / m.x : 0
  const dy = m.y > 0 ? safePad / m.y : 0
  let w = Math.max(-180, minX - dx)
  let s = Math.max(-85, minY - dy)
  let e = Math.min(180, maxX + dx)
  let n = Math.min(85, maxY + dy)
  if (w >= e) {
    const cx = Math.min(180 - 1e-4, Math.max(-180 + 1e-4, (minX + maxX) / 2))
    w = cx - 1e-4; e = cx + 1e-4
  }
  if (s >= n) {
    const cy = Math.min(85 - 1e-4, Math.max(-85 + 1e-4, (minY + maxY) / 2))
    s = cy - 1e-4; n = cy + 1e-4
  }
  return [w, s, e, n]
}

type TwinViewStoreSlice = Pick<
  ReturnType<typeof useMapStore.getState>,
  'buildingId' | 'level' | 'showCoverage' | 'showLinks' | 'setBuilding' | 'setLevel' | 'setCoverage' | 'toggleView'
>

/** Menerapkan perubahan bookmark/fokus 3D ke store tanpa menghapus pilihan saat lantai & gedung tidak berubah. */
export function applyTwinViewToStore(
  v: Pick<CamBookmark, 'bid' | 'level' | 'showCoverage' | 'showLinks'>,
  buildings: readonly Pick<Building, 'id' | 'floors'>[],
  getState: () => TwinViewStoreSlice = useMapStore.getState,
  onBeforeBuilding?: () => void,
): void {
  const ms = getState()
  if (v.bid !== undefined && (v.bid === '' || buildings.some((b) => b.id === v.bid)) && v.bid !== ms.buildingId) {
    onBeforeBuilding?.()
    ms.setBuilding(v.bid)
  }
  if (v.level !== undefined) {
    const next = getState()
    const tb = buildings.find((b) => b.id === (v.bid ?? next.buildingId))
    if (tb?.floors.some((f) => f.level === v.level) && v.level !== next.level) {
      next.setLevel(v.level)
    }
  }
  const cur = getState()
  if (v.showCoverage !== undefined && cur.showCoverage !== v.showCoverage) cur.setCoverage(v.showCoverage)
  if (v.showLinks !== undefined && cur.showLinks !== v.showLinks) cur.toggleView('showLinks')
}

function sameRing(a: readonly GeoJSON.Position[], b: readonly GeoJSON.Position[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) return false
  }
  return true
}

function sameTwinBld(
  a: { storeys: readonly StoreyFeature[]; anchor: Pt | null },
  b: { storeys: readonly StoreyFeature[]; anchor: Pt | null },
): boolean {
  if (a === b) return true
  if ((a.anchor === null) !== (b.anchor === null)) return false
  if (a.anchor && b.anchor && (a.anchor[0] !== b.anchor[0] || a.anchor[1] !== b.anchor[1])) return false
  if (a.storeys === b.storeys) return true
  if (a.storeys.length !== b.storeys.length) return false
  for (let i = 0; i < a.storeys.length; i++) {
    const x = a.storeys[i], y = b.storeys[i]
    if (x === y) continue
    const xp = x.properties, yp = y.properties
    if (
      xp.id !== yp.id || xp.level !== yp.level || xp.kind !== yp.kind
      || xp.z0 !== yp.z0 || xp.off !== yp.off || xp.offTop !== yp.offTop
      || xp.fh !== yp.fh || xp.odd !== yp.odd || xp.edgeRings !== yp.edgeRings
    ) return false
    const xr = x.geometry.coordinates, yr = y.geometry.coordinates
    if (xr.length !== yr.length) return false
    for (let j = 0; j < xr.length; j++) if (!sameRing(xr[j], yr[j])) return false
  }
  return true
}
const MIN_ZOOM = 14
// Label nama gedung tampil mulai LABEL_BANDS[0] sampai FLOOR_ZOOM; di bawahnya kampus terlalu kecil untuk nama.
// Properti layout simbol dievaluasi per zoom tile bulat, jadi rentang mengikuti bilangan bulat
const LABEL_BANDS = [16, 17]
const LOD_ZOOM = 17.5 // 3D: di bawah ini gedung terpilih pun berupa balok massing (lantai < 1 px tebalnya, hanya jadi tirai); di atasnya lantai detail (layer three.js twin3dScene)
const AUTO_OVERVIEW_ZOOM = 17.2 // zoom out di bawah ini (oleh pengguna, bukan saat edit) = kembali ke ringkasan semua gedung
const PITCH_3D = 60 // derajat; makin curam, tiap lantai makin terbaca
const HOME = { center: [110.43417, -7.05281] as [number, number], zoom: 17 } // tampilan awal: kampus Polines
const ids = (a: string[]): ExpressionSpecification => ['in', ['get', 'id'], ['literal', a]]
const EMPTY_FC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

const GESTURE_ID = {
  'CooperativeGesturesHandler.WindowsHelpText': 'Tahan Ctrl sambil scroll untuk memperbesar peta',
  'CooperativeGesturesHandler.MacHelpText': 'Tahan ⌘ sambil scroll untuk memperbesar peta',
  'CooperativeGesturesHandler.MobileHelpText': 'Pakai dua jari untuk menggeser peta',
}

// Atribusi mulai terlipat (tombol i). MapLibre membuka <details> saat data sumber tiba dan
// teksnya menutupi kanvas penuh; tutup sekali, entah sudah terbuka atau baru akan dibuka.
function foldAttribution(root: HTMLElement) {
  const el = root.querySelector('details.maplibregl-ctrl-attrib')
  if (!el || el.classList.contains('nm-attrib-ready')) return // peta pratinjau dipakai ulang: kontrol sudah dilipat, jangan pasang observer lagi
  const fold = () => { el.removeAttribute('open'); el.classList.remove('maplibregl-compact-show'); el.classList.add('nm-attrib-ready') }
  if (el.hasAttribute('open')) { fold(); return }
  const mo = new MutationObserver(() => { if (el.hasAttribute('open')) { fold(); mo.disconnect() } })
  mo.observe(el, { attributes: true, attributeFilter: ['open'] })
  // Klik pengguna pada tombol i sebelum MapLibre membuka: jangan dilipat balik, tampilkan teksnya
  el.querySelector('summary')?.addEventListener('click', () => { mo.disconnect(); el.classList.add('nm-attrib-ready') }, { once: true })
}

export default function MapView({
  buildings, rooms, devices, links, doors, detailCta = 'none', onOpenDetail, initialCamera, initialTwin, onDeviceDetail, noPopup, preview, padLeft = 0, padRight = 0, besideSide = { left: padLeft + 16 }, ctlInset, ctlTop, mobileEdit = false, chromeHidden = false, ctlHost = null, floorRail,
}: {
  buildings: Building[]; rooms: Rooms; devices: Devices; links: Link[]; doors: Doors
  detailCta?: 'always' | 'desktop' | 'mobile' | 'none'; onOpenDetail?: () => void
  noPopup?: boolean // detail sudah ada di kartu kanan: peta tidak perlu gelembung kedua
  initialCamera?: { center: [number, number]; zoom?: number; pitch?: number; bearing?: number } // kamera awal dari URL (/digital-twin?lat=&lng=&z=&p=&br=)
  initialTwin?: Partial<TwinViewState> // state tampilan 3D awal dari URL
  onDeviceDetail?: (id: string) => void // tautan "Buka halaman perangkat" di popup
  padLeft?: number // lebar panel melayang di kiri (px): pusat kamera digeser ke area peta yang terlihat
  padRight?: number // lebar kartu inspektur di kanan (px), 0 bila tersembunyi
  besideSide?: React.CSSProperties // letak kontrol yang menempel di kanan panel kiri (ikut meluncur saat panel dibuka/ditutup)
  ctlInset?: number // editor desktop: jarak kanan panel Kontrol 3D (px) agar tidak menimpa Properti
  ctlTop?: number // editor desktop tanpa panel kanan: kontrol kamera turun ke bawah bilah atas (px)
  ctlHost?: HTMLElement | null // ponsel: kolom kanan bawah milik halaman; kontrol kamera dipasang di sini sebagai tombol terpisah 44 px berjarak 8
  floorRail?: ReactNode // desktop: rail lantai vertikal dalam kolom kanan yang sama dengan kontrol kamera (anti tabrakan)
  mobileEdit?: boolean // editor ponsel (tegak/miring): kontrol kamera sebaris di kiri, di bawah bilah atas
  chromeHidden?: boolean // sembunyikan kontrol melayang peta (lembar penuh ponsel atau saat tampilan Topologi menutupi peta)
  preview?: boolean // panel peta di dashboard: kontrol kamera disediakan kartu pembungkus (useMap id "netmap")
}) {
  const hitPx = hitSizes(useCoarsePointer())
  const toastH = useCriticalFloat((s) => (s.on ? s.h : 0)) // toast alarm kritis desktop: kontrol kamera naik di atasnya
  const level = useMapStore((s) => s.level)
  const levels = useMapStore((s) => s.levels)
  const buildingId = useMapStore((s) => s.buildingId)
  const selectedId = useMapStore((s) => s.selectedId)
  const types = useMapStore((s) => s.types)
  const statusFilter = useMapStore((s) => s.statusFilter)
  const vlanFilter = useMapStore((s) => s.vlanFilter)
  const siteFilter = useMapStore((s) => s.siteFilter)
  const select = useMapStore((s) => s.select)
  const setBuilding = useMapStore((s) => s.setBuilding)
  const campusSel = useMapStore((s) => s.campusSel)
  const setCampusSel = useMapStore((s) => s.setCampusSel)
  // HP (< 700 px): AP normal tampil sebagai titik tanpa label (ketuk untuk nama)
  const [phone, setPhone] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(width < 700px)')
    const on = () => setPhone(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const showLinksMap = useMapStore((s) => s.showLinks)
  const showLabelsMap = useMapStore((s) => s.showLabels)
  const showCoverage = useMapStore((s) => s.showCoverage)
  const wallDb = useMapStore((s) => s.wallDb)
  const live = useLiveDevices()
  const colorMode = useColorMode((s) => s.mode)
  const telemetry = useTelemetry()
  const hl = useAnalysis((s) => s.hl)
  const simDevices = useAnalysis((s) => s.simDevices)
  const simLinks = useAnalysis((s) => s.simLinks)
  const focus3d = useMapStore((s) => s.focus3d)
  const rejected = useMapStore((s) => s.rejected)
  const offline = useOffline((s) => s.keys) // edit saat offline: garis putus sampai sinkron
  const diffSession = useDiffStore((s) => s.active)
  const curData = useMemo(() => ({ buildings, rooms, devices, links, doors }), [buildings, rooms, devices, links, doors])
  const diffLookupMap = useMemo(() => (diffSession ? diffLookup(diffData(diffSession.oldData, curData)) : null), [diffSession, curData])
  const building = buildings.find((b) => b.id === buildingId) ?? buildings[0]
  const overview = !buildingId // ringkasan: semua gedung disorot, belum ada yang dipilih
  const { editing, mode, shape, tool, draft, cursor, selectedIds, guides, select: selectRooms, toggle, mapClick, setCursor, setGuides, finishPoly, linkFrom, linkClick, snapMark, fit, setSnap, showDims, multiTap } = useEditor()
  const sim = useAnalysis((s) => s.sim) && !editing
  // Panel layer editor (src/editorLayers.ts): hanya berlaku saat mengedit
  const lay = useEditorLayers((s) => s.layers)
  // Saat mengedit, panel Layer satu-satunya saklar (toggle penampil tidak terlihat di editor)
  const showLinks = editing ? isVisible('link', lay) : showLinksMap
  const showLabels = editing ? isVisible('label', lay) : showLabelsMap
  const hid = (c: Parameters<typeof isVisible>[0]) => editing && !isVisible(c, lay)
  const [hover, setHover] = useState<string | null>(null)
  const [hoverPtr, setHoverPtr] = useState(false) // kursor tangan di atas kabel/pintu 2D mode edit
  const [hover3d, setHover3d] = useState(false) // kursor tangan di atas perangkat/kabel 3D
  const [hover3dDev, setHover3dDev] = useState<string | null>(null)
  const [cablePopup, setCablePopup] = useState<{ id: string; lng: number; lat: number; label: string; down: boolean; warn?: boolean } | null>(null)
  const [bearing, setBearing] = useState(initialCamera?.bearing ?? 0)
  const [is3d, set3d] = useState(Boolean(initialTwin?.is3d))
  const initZoom = initialCamera ? (initialCamera.zoom ?? building.zoom) : (overview ? HOME.zoom : building.zoom)
  const [nearZoom, setNearZoom] = useState(initZoom >= FLOOR_ZOOM)
  const focus = useEditor((st) => st.focus)
  const focusOn = editing && focus && !overview
  const drawing = editing && (tool === 'rect' || tool === 'void' || tool === 'stair' || tool === 'poly' || tool === 'brect' || tool === 'bpoly' || tool === 'ruler' || tool === 'split')
  const poly = tool === 'poly' || tool === 'bpoly'
  const bmode = editing && mode === 'building'
  const placing = editing && tool === 'device'
  const linking = editing && tool === 'link'
  const mapRef = useRef<MapRef>(null)
  const followId = useFollow((st) => st.id)
  const followPeer = usePeers((st) => st.peers.find((p) => p.id === followId))
  const dark = useTheme((s) => s.dark)
  const pal = dark ? MAP.dark : MAP.light
  const baseStyle = useBaseStyle(dark)
  // Konteks WebGL pulih: custom layer three.js memegang buffer/program lama yang sudah mati → naikkan epoch agar layer 3D dipasang ulang
  const [ctxEpoch, setCtxEpoch] = useState(0)
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!m) return
    const on = () => setCtxEpoch((n) => n + 1)
    m.on('webglcontextrestored', on)
    return () => { m.off('webglcontextrestored', on) }
  }, [baseStyle])
  // Warna data kustom pengguna diredupkan di mode gelap: 30% warna asli dicampur --map-ground gelap.
  // Nilai default pal.* sudah gelap sehingga tidak dilewatkan ke D().
  const D = (e: ExpressionSpecification | string): ExpressionSpecification | string => dark
    ? ['let', 'c', ['to-rgba', ['to-color', e]], ['rgb', ...pal.groundRgb.map((b, i) => ['+', ['*', ['at', i, ['var', 'c']], 0.3], b])]] as unknown as ExpressionSpecification
    : e
  // Denah latar lantai aktif (mode edit saja); planMove = seret di peta menggeser gambar denah
  const plan = editing && !overview ? building.floors.find((f) => f.level === level)?.plan : undefined
  // Pratinjau unggahan menggantikan denah server selama upload (file = object URL lokal)
  const upl = usePlanUpload((st) => (editing && !overview && st.bid === building.id && st.level === level ? st.plan : undefined))
  const planShown = upl ?? plan
  const planMove = usePlan((st) => st.adjust) && !!plan && !plan.hidden && !plan.locked && !(editing && !isPickable('plan', lay))
  const can3d = canEditIn3d(editing, tool, mode, focusOn, planMove)
  const show3d = is3d && can3d
  // Level Kampus 3D: chip status (campusLabels3d) menggantikan label nama gedung dan chip "!" 2D, supaya tidak dobel
  const [campusReady, setCampusReady] = useState(false) // layer chip sudah terpasang: sebelum itu label 2D tetap tampil (chunk dimuat lazy)
  const campus3d = show3d && overview && !editing && campusReady
  const wasCan3d = useRef(true)
  useEffect(() => {
    if (is3d && editing && !can3d && wasCan3d.current) {
      useEditor.setState({ notice: 'Alat gambar poligon/lantai memakai tampilan 2D' })
    }
    wasCan3d.current = can3d
  }, [is3d, editing, can3d])
  useEffect(() => {
    useEdit3d.setState({ on: editing && show3d })
    return () => useEdit3d.setState({ on: false })
  }, [editing, show3d])

  // Pindah gedung: terbang ke gedung itu
  const first = useRef(true)
  const skipFly = useRef(false) // perpindahan ke ringkasan karena zoom out manual: jangan terbangkan peta lagi
  // Kamera dari URL menang atas terbang-ke-gedung saat gedung/perangkat dari URL diterapkan sesudah mount.
  // shortcut: jendela 1,5 dtk setelah mount, bukan penanda per-aksi; cukup karena penerapan URL terjadi sekali saat data siap.
  const camOnce = useRef(!!initialCamera)
  useEffect(() => { const t = setTimeout(() => { camOnce.current = false }, 1500); return () => clearTimeout(t) }, [])
  useEffect(() => {
    if (first.current) { first.current = false; view.center = initialCamera?.center ?? building.center; return }
    if (camOnce.current) { camOnce.current = false; return }
    if (skipFly.current) { skipFly.current = false; return }
    mapRef.current?.flyTo(overview ? { ...HOME, duration: CAMERA_GLIDE_MS } : { center: building.center, zoom: building.zoom, duration: CAMERA_GLIDE_MS })
  }, [buildingId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Mode menonton: ikuti gedung, lantai, dan kamera orang yang dipilih. Orang itu pergi = berhenti.
  useEffect(() => {
    if (followId === null) return
    if (!followPeer) return follow(null)
    const ms = useMapStore.getState()
    if (followPeer.bid !== ms.buildingId) { skipFly.current = true; ms.setBuilding(followPeer.bid) }
    if (followPeer.bid && followPeer.level !== useMapStore.getState().level) ms.setLevel(followPeer.level)
    const v = followPeer.view
    if (v) mapRef.current?.easeTo({ center: v.c, zoom: v.z, bearing: v.b, duration: 150, essential: true })
  }, [followId, followPeer]) // eslint-disable-line react-hooks/exhaustive-deps

  // Ringkasan: zoom dekat langsung "tembus" ke isi lantai dasar (level 0) semua gedung; zoom jauh kembali ke gedung
  // Gedung lain tetap tampak isinya (lantai terakhir dilihat) saat zoom dekat, di mode lihat maupun edit; gedung terpilih menampilkan lantai pilihan. Mode fokus: hanya gedung terpilih.
  const showOthers = overview || !focusOn
  // Gedung lain di mode lihat tampil di lantai terakhir yang kamu lihat di sana (kalau lantainya masih ada), selain itu lantai dasar
  const levelOf = (bid: string) => {
    if (overview) return 0
    if (!showOthers || bid === building.id) return level
    const l = levels[bid] ?? 0
    return buildings.find((b) => b.id === bid)?.floors.some((f) => f.level === l) ? l : 0
  }
  const here: ExpressionSpecification = overview ? ['==', ['get', 'level'], 0]
    : showOthers ? (['any', ...buildings.map((b) => ['all', ['==', ['get', 'building'], b.id], ['==', ['get', 'level'], levelOf(b.id)]])] as unknown as ExpressionSpecification)
    : ['all', ['==', ['get', 'building'], building.id], ['==', ['get', 'level'], level]]
  const onFloor = (p: { building: string; level: number }) => p.level === levelOf(p.building) && (overview || showOthers || p.building === building.id)

  const maxBounds = useMemo(() => computeMaxBounds(buildings), [buildings])
  const vlanMatchDevs = useMemo(() => {
    if (vlanFilter === null) return null
    return new Set(devices.features.filter((f) => deviceMatchesVlan(f.properties, vlanFilter)).map((f) => f.properties.id))
  }, [devices, vlanFilter])
  // Filter sisi klien per gedung + lantai + jenis + status, sama seperti peta indoor yang hanya menampilkan 1 lantai aktif
  const visibleDevices = useMemo<Devices>(
    () => ({
      ...devices,
      features: devices.features
        .map((f) => ({ ...f, properties: { ...f.properties, status: deviceTelemetryStatus(f.properties, live, telemetry) as 'up' | 'down', color: deviceColor(colorMode, f.properties, live, telemetry, pal), vlanDim: vlanFilter !== null && !deviceMatchesVlan(f.properties, vlanFilter) } }))
        .filter((f) => onFloor(f.properties) && (editing || (types[f.properties.type] && (statusFilter === 'all' || f.properties.status === 'down')))),
    }),
    [devices, building.id, level, types, statusFilter, vlanFilter, editing, overview, live, telemetry, colorMode, pal, showOthers, levels], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const shownDevices = useMemo<Devices>(() => (hid('device') ? { ...visibleDevices, features: [] } : visibleDevices), [visibleDevices, editing, lay]) // eslint-disable-line react-hooks/exhaustive-deps
  // Kabel: garis antar dua perangkat yang tampil. Kabel antar gedung (backbone) tetap digambar sampai ke gedung lain walau ujung satunya tak tampil;
  // kabel antar lantai (satu gedung) diwakili penanda "riser" di perangkat yang tampil (klik = lompat ke ujung lainnya).
  const { linksData, risersData } = useMemo(() => {
    const all: Record<string, (typeof devices.features)[number]> = Object.fromEntries(devices.features.map((f) => [f.properties.id, f]))
    const vis = new Set(visibleDevices.features.map((f) => f.properties.id))
    const floorName = (d: (typeof devices.features)[number]) => floorLabel(buildings, d.properties, true)
    const lines: GeoJSON.Feature[] = [], risers: GeoJSON.Feature[] = []
    for (const l of hid('link') ? [] : links) {
      const a = all[l.a], b = all[l.b]
      if (!a || !b || (!vis.has(l.a) && !vis.has(l.b))) continue
      const m = linkMeta(l, a, b)
      const tm = linkTelemetry(colorMode, l, a.properties, b.properties, m.scope === 'backbone', live, telemetry, pal)
      const utilSuffix = tm.utilPct !== null ? `, ${Math.round(tm.utilPct)}%` : ''
      if (m.scope === 'cross-floor') {
        for (const [me, other] of [[a, b], [b, a]] as const) {
          if (!vis.has(me.properties.id)) continue
          const up = other.properties.level > me.properties.level
          risers.push({ type: 'Feature', properties: { id: l.id, down: tm.down, color: tm.color, other: other.properties.id, otherLevel: other.properties.level, otherBuilding: other.properties.building, text: `${up ? 'Naik' : 'Turun'} ${other.properties.name}, ${floorName(other)}, ${unit(m.meters, 'm', 1)}${utilSuffix}` }, geometry: { type: 'Point', coordinates: me.geometry.coordinates } })
        }
        continue
      }
      const path = linkPath(l, a.geometry.coordinates as Pt, b.geometry.coordinates as Pt)
      const text = `${l.label ? `${l.label}, ` : ''}${m.scope === 'backbone' ? 'Backbone, ' : ''}${unit(m.meters, 'm', 1)}${utilSuffix}`
      const vlanDim = vlanFilter !== null && !linkMatchesVlan(l, vlanFilter, vlanMatchDevs ?? undefined)
      lines.push({ type: 'Feature', properties: { id: l.id, kind: l.kind, text, bb: m.scope === 'backbone', down: tm.down, color: tm.color, widthScale: tm.widthScale, vlanDim }, geometry: { type: 'LineString', coordinates: path } })
    }
    return { linksData: { type: 'FeatureCollection', features: lines } as GeoJSON.FeatureCollection, risersData: { type: 'FeatureCollection', features: risers } as GeoJSON.FeatureCollection }
  }, [links, devices, visibleDevices, live, telemetry, colorMode, pal, buildings, editing, lay, vlanFilter, vlanMatchDevs]) // eslint-disable-line react-hooks/exhaustive-deps
  // Void = bukaan tanpa lantai: dilubangkan dari pelat lantai (cincin dalam, berlawanan arah). Layer Void disembunyikan = tanpa lubang
  const voidRings = (bid: string, lv: number) => voidRingsOf(rooms.features, bid, lv, hid('void'))
  // Kesehatan gedung/lantai untuk pewarnaan: empty, unknown, up, warn (degradasi atau sebagian mati), down (semua mati)
  const healthOf = (bid: string, lv?: number) => {
    const ds = devices.features.filter((f) => f.properties.building === bid && (lv === undefined || f.properties.level === lv))
    return floorHealthOf(ds.map((f) => f.properties), live, telemetry)
  }
  // Tiap gedung hanya diberi posisi label yang bebas dari garis gedung lain (lihat bldLabel); tanpa posisi bebas, namanya tidak digambar.
  // Dihitung per rentang zoom karena perbandingan huruf terhadap gedung berubah saat diperbesar.
  // Kabel backbone (tampil sejak zoom 15) ikut jadi penghalang label; kuncinya string agar perubahan status live tidak menghitung ulang
  const bbKey = useMemo(() => JSON.stringify(linksData.features.filter((f) => f.properties?.bb && showLinks).map((f) => (f.geometry as GeoJSON.LineString).coordinates)), [linksData, showLinks])
  const [labelAnchors, labelField, labelPlate] = useMemo(() => {
    const cables = JSON.parse(bbKey) as Pt[][]
    const centre = ['literal', ['center', [0, 0]]]
    const band = (z: number, i: number) => {
      const places = [...placeLabels(buildings, z, LABEL_BANDS[i + 1] ?? FLOOR_ZOOM, cables)]
      const branches = places.flatMap(([id, ps]) => (ps.length && !(ps.length === 1 && ps[0].anchor === 'center' && !ps[0].offset[0] && !ps[0].offset[1]) ? [id, ['literal', ps.flatMap((p) => [p.anchor, p.offset])]] : []))
      const none = places.filter(([, ps]) => !ps.length).map(([id]) => id)
      const plated = places.filter(([, ps]) => ps[0]?.cable).map(([id]) => id)
      return [
        branches.length ? ['match', ['get', 'id'], ...branches, centre] : centre,
        none.length ? ['case', ['in', ['get', 'id'], ['literal', none]], '', ['get', 'name']] : ['get', 'name'],
        plated.length ? ['case', ['in', ['get', 'id'], ['literal', plated]], 'label-plate', ''] : '',
      ]
    }
    const zs = LABEL_BANDS.map(band)
    const step = (k: 0 | 1 | 2) => ['step', ['zoom'], zs[0][k], ...LABEL_BANDS.slice(1).flatMap((z, i) => [z, zs[i + 1][k]])]
    return [step(0) as ExpressionSpecification, step(1) as ExpressionSpecification, step(2) as ExpressionSpecification] as const
  }, [buildings, bbKey])
  const mkBuildings = (holes: boolean): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: buildings.map((b) => {
      const h = healthOf(b.id)
      const siteDim = overview && siteFilter !== null && !buildingMatchesSite(b, siteFilter)
      return { type: 'Feature' as const, properties: { id: b.id, name: b.name, health: h.health, downCount: h.down, active: overview || b.id === building.id, sel: showOthers || b.id === building.id, focus: !overview && b.id === building.id, siteDim, color: editing ? resolveStoredColor(b.color) : null, floorColor: editing ? resolveStoredColor(b.floors.find((f) => f.level === levelOf(b.id))?.color) : null }, geometry: { type: 'Polygon' as const, coordinates: [close(holes ? floorShape(b, levelOf(b.id)).outline : b.outline), ...(b.holes ?? []).map(close), ...(holes ? voidRings(b.id, levelOf(b.id)) : [])] } }
    }),
  })
  // Lantai aktif berbentuk sendiri (atau sedang diedit bentuknya): garis putus-putus tipis selubung gedung; mode edit: bayangan bentuk lantai di bawah (onion skin)
  const shellData = useMemo<GeoJSON.FeatureCollection>(() => {
    if (overview) return EMPTY_FC
    const fmode = editing && mode === 'building' && shape === 'floor'
    if (!building.floors.find((f) => f.level === level)?.outline && !fmode) return EMPTY_FC
    const lo = editing ? floorBelow(building, level) : undefined
    return { type: 'FeatureCollection', features: [
      { type: 'Feature', properties: { k: 'shell' }, geometry: { type: 'LineString', coordinates: close(building.outline as Pt[]) } },
      ...(lo !== undefined ? [{ type: 'Feature' as const, properties: { k: 'below' }, geometry: { type: 'Polygon' as const, coordinates: [close(floorShape(building, lo).outline)] } }] : []),
    ] }
  }, [building, level, overview, editing, mode, shape])
  // Void hanya melubangi pelat lantai (tampil saat zoom dekat); cangkang gedung di zoom jauh tetap utuh
  const buildingsData = useMemo(() => mkBuildings(false), [buildings, building.id, overview, siteFilter, level, showOthers, levels, devices, live, telemetry, editing, lay]) // eslint-disable-line react-hooks/exhaustive-deps
  const floorsData = useMemo(() => mkBuildings(true), [buildings, building.id, overview, siteFilter, level, rooms, showOthers, levels, devices, live, telemetry, editing, lay]) // eslint-disable-line react-hooks/exhaustive-deps
  const downCentroids = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: buildings.flatMap((b) => {
      if (overview && siteFilter !== null && !buildingMatchesSite(b, siteFilter)) return []
      const h = healthOf(b.id)
      if (h.health !== 'down' || !h.down) return []
      const ob = bbox(b.outline as Pt[])
      return [{ type: 'Feature' as const, properties: { id: b.id, count: h.down }, geometry: { type: 'Point' as const, coordinates: [(ob.minX + ob.maxX) / 2, (ob.minY + ob.maxY) / 2] } }]
    }),
  }), [buildings, overview, siteFilter, devices, live, telemetry]) // eslint-disable-line react-hooks/exhaustive-deps
  // Fitur Digital Twin 3D (terurai, mode lantai, jejak kabel, bookmark): src/components/twin3dState.ts
  const cables3dRef = useRef<{ layer: import('./cables3d').Cables3dLayer; build: typeof import('./cables3d').buildCables3d } | null>(null)
  const labels3dRef = useRef<{ layer: import('./labels3d').Labels3dLayer; build: typeof import('./labels3d').buildLabels3d } | null>(null)
  const twin3dRef = useRef<{ layer: Twin3dLayer } | null>(null)
  const mass3dRef = useRef<import('./massing3d').Massing3dLayer | null>(null)
  const cov3dRef = useRef<{ layer: import('./coverage3d').Coverage3dLayer } | null>(null)
  const explodeRef = useRef(clampExplode(initialTwin?.explode ?? EXPLODE_DEFAULT))
  const was3d = useRef(Boolean(initialTwin?.is3d))
  const applyTwinView = (v: CamBookmark) => {
    applyTwinViewToStore(v, buildings, useMapStore.getState, () => { skipFly.current = true })
    if (v.is3d !== undefined) { was3d.current = v.is3d; set3d(v.is3d) }
  }
  const onExplodeTick = useCallback((k: number) => {
    mass3dRef.current?.setExplode(k, true)
    diff3dRef.current?.setExplode(k)
  }, [])
  const incidentStops = useMemo(
    () => (show3d ? buildIncidentStops(devices, buildings, (p) => deviceTelemetryStatus(p, live, telemetry)) : []),
    [show3d, devices, buildings, live, telemetry],
  )
  const twin = useTwin3d({ mapRef, show3d, buildingId: building.id, devices, links, incidentStops, traceColor: pal.b3d.trace, cables: cables3dRef, labels: labels3dRef, scene: twin3dRef, coverage: cov3dRef, explodeRef, initialTwin, onApplyView: applyTwinView, onEscape: () => setCablePopup(null), onExplodeTick })
  // Pindah menu lalu kembali: gedung, lantai, 3D, dan kamera terakhir (menuMemory). node= sekali pakai, tidak ikut.
  const captureView = twin.captureView
  useEffect(() => {
    if (preview) return
    return registerTwinSnapshot(() => {
      const search = writeQueryParam(useRoute.getState().search, 'node', '', '')
      const snap = captureView()
      return snap ? mergeTwinViewQuery(search, snap) : search
    })
  }, [preview, captureView])
  // 3D: perangkat terpilih (dari peta, daftar, atau pencarian) langsung menampilkan jalur ke inti; perubahan mount tidak menghapus jejak dari URL
  const prevSelId = useRef(selectedId)
  useEffect(() => {
    if (prevSelId.current === selectedId) return
    prevSelId.current = selectedId
    if (show3d && !twin.tour.active) twin.setTraceSel(!editing && selectedId ? { kind: 'dev', id: selectedId } : null)
  }, [show3d, editing, selectedId, twin.tour.active]) // eslint-disable-line react-hooks/exhaustive-deps
  // Terbang ke perangkat terpilih: sisakan ruang untuk kartu detail kanan supaya perangkat (dan pin-nya) tidak tertutup
  const focusPad = () => focusPadding({ phone: typeof window !== 'undefined' && window.matchMedia('(width < 700px)').matches, editing, padLeft, padRight })
  const lastFocusSeq = useRef(useMapStore.getState().focus3d?.seq ?? 0)
  useEffect(() => {
    if (preview || !focus3d || focus3d.seq === lastFocusSeq.current || !can3d) return
    lastFocusSeq.current = focus3d.seq
    if (!is3d) { skip3dCam.current = true; set3d(true) }
    twin.focusDevice(focus3d.id, focusPad())
  }, [focus3d, can3d, is3d, preview]) // eslint-disable-line react-hooks/exhaustive-deps
  // Alat ruler editor di 3D = penggaris twin; ganti alat atau keluar edit mematikannya. Tidak dibaca rulerActive di deps agar tombol "Ukur 3D" tetap bisa dimatikan
  useEffect(() => {
    if (!show3d) return
    const want = editing && tool === 'ruler'
    if (want && !twin.rulerActive) twin.toggleRuler()
    else if (!want && twin.rulerActive) twin.clearRuler()
  }, [show3d, editing, tool]) // eslint-disable-line react-hooks/exhaustive-deps
  const hiddenFloor = (b: string, lv: number) => show3d && !overview && b === building.id && floorTier(twin.mode, true, lv, level) === 3
  // Mode 3D: storeys3d = geometri saja (di-memo terpisah dari status/lantai aktif). Gedung terpilih (zoom ≥ LOD_ZOOM) digambar layer three.js twin3dScene;
  // gedung lain + seluruh ringkasan + gedung terpilih di zoom jauh = balok massing fill-extrusion (kind mass/cap)
  const storeys = useMemo(() => (show3d ? buildStoreys3d(buildings, rooms, doors) : []), [show3d, buildings, rooms, doors])
  const floors3d = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: storeys.filter((f) => f.properties.kind === 'mass' || f.properties.kind === 'cap').map((f) => ({ ...f, properties: { ...f.properties, health: healthOf(f.properties.id).health, anyDown: healthOf(f.properties.id).down > 0, sel: !overview && f.properties.id === building.id } })),
  }), [storeys, devices, live, telemetry, overview, building.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const twinBld = useMemo(() => (overview ? { storeys: [], anchor: null } : {
    storeys: storeys.filter((f) => f.properties.id === building.id && (f.properties.kind === 'slab' || f.properties.kind === 'wall' || f.properties.kind === 'glassWall' || f.properties.kind === 'step' || f.properties.kind === 'rail' || f.properties.kind === 'door' || f.properties.kind === 'roof' || f.properties.kind === 'column' || f.properties.kind === 'facade')),
    anchor: building.outline[0] as Pt, // jangkar RTC: koordinat lokal relatif titik ini
  }), [storeys, overview, building])
  const impact3d = useMemo(() => {
    if (!show3d || hl?.kind !== 'impact') return null
    const g = buildGraph(devices, links)
    const srcDevs = sim ? simDevices : hl.source ? [hl.source] : []
    const srcLinks = sim ? simLinks : []
    const w = impactWaves(g, links, srcDevs, srcLinks, hl.devices, hl.links)
    return {
      waves: w,
      sources: new Set(srcDevs),
      affected: new Set(hl.devices),
      ripple: {
        color: pal.sig.down,
        sourceColor: pal.sig.warn,
        hop: w.linkHop,
        dir: w.linkDir,
        maxHop: w.maxHop,
      },
    }
  }, [show3d, hl, sim, simDevices, simLinks, devices, links, pal])
  const twinRoomFloors = useMemo(() => (show3d && !overview
    ? buildTwinRoomFloors(rooms.features, devices.features.map((f) => f.properties), building.id, (ds) => floorHealthOf(ds, live, telemetry).health)
    : []), [show3d, overview, rooms, devices, building.id, live, telemetry])
  const toLngLat3d = useMemo(() => (twinBld.anchor ? toLngLatFrame(twinBld.anchor) : null), [twinBld.anchor])
  // Tier (mode tampilan) + kesehatan per lantai gedung terpilih (+ level atap virtual topLv + 1) → uniform shader; ganti lantai/mode tanpa bangun ulang geometri
  const twinFloors = useMemo(() => {
    if (overview) return new globalThis.Map<number, FloorState>()
    const entries: [number, FloorState][] = building.floors.map((f) => {
      const h = healthOf(building.id, f.level).health
      return [f.level, { tier: floorTier(twin.mode, true, f.level, level), health: h === 'down' ? 2 : h === 'warn' ? 1 : 0 }]
    })
    const topLv = building.floors.filter((f) => f.level >= 0).reduce((m, f) => Math.max(m, f.level), -1)
    if (topLv >= 0) entries.push([topLv + 1, { tier: floorTier(twin.mode, true, topLv + 1, level), health: 0 }])
    return new globalThis.Map<number, FloorState>(entries)
  }, [overview, building, level, twin.mode, devices, live, telemetry]) // eslint-disable-line react-hooks/exhaustive-deps
  // Tembok per lantai gedung terpilih: tempat menempel perangkat yang dipasang di dinding
  const walls3d = useMemo(() => new globalThis.Map<number, WallSeg[]>(show3d && !overview ? building.floors.map((f) => [f.level, wallSegs(building.id, f.level, rooms, doors)]) : []), [show3d, overview, building, rooms, doors])
  // Mode 3D: daftar perangkat terfilter + penanda (deviceCube = jangkar label), dipakai bersama oleh perangkat three.js dan label 3D
  const dev3dItems = useMemo(() => (show3d ? devices.features.flatMap((f) => {
    const p = f.properties
    const status = effStatus(p, live)
    if (!types[p.type] || (statusFilter !== 'all' && status !== 'down')) return []
    if (hiddenFloor(p.building, p.level)) return []
    if (overview || p.building !== building.id) return [] // perangkat gedung lain ada di dalam balok massing; status gedung terbaca dari tutup atap
    const pt = f.geometry.coordinates as Pt
    const cube = deviceCube(pt, p.building, p.level)
    if (!cube) return []
    // Dipilih "Dinding" = selalu ke tembok terdekat; bawaan jenis (switch) hanya bila temboknya dalam 1 m, supaya peta lama tidak bergeser jauh
    const segs = walls3d.get(p.level) ?? [], reach = p.mount === 'wall' ? Infinity : 1, mount = mountOf(p)
    let memo: { p: Pt; w: ReturnType<typeof wallPose> } | null = null
    const wall = mount === 'wall' ? (q: Pt) => (memo?.p === q ? memo : (memo = { p: q, w: wallPose(q, segs, reach) })).w : undefined
    return [{ id: p.id, type: p.type, name: p.name, building: p.building, level: p.level, status, props: p, pt, at: wall?.(pt)?.pt ?? pt, mount, wall, cube }]
  }) : []), [show3d, devices, live, types, statusFilter, twin.mode, level, overview, building.id, buildings, walls3d]) // eslint-disable-line react-hooks/exhaustive-deps
  // Ujung kabel dan label ikut titik tempel di tembok, bukan titik di denah
  const devicesAt3d = useMemo(() => {
    const at = new globalThis.Map(dev3dItems.filter((d) => d.at !== d.pt).map((d) => [d.id, d.at]))
    return at.size ? { ...devices, features: devices.features.map((f) => { const p = at.get(f.properties.id); return p ? { ...f, geometry: { ...f.geometry, coordinates: p } } : f }) } : devices
  }, [devices, dev3dItems])
  // Perangkat 3D (InstancedMesh per tipe): badan netral (pilih = warna seleksi), status/telemetri lewat warna LED; di luar jejak kabel diredupkan
  const twinDevices = useMemo<TwinDevice[]>(() => dev3dItems.map(({ id, type, level: lv, props, pt, mount, wall, cube }) => {
    const dim = !!twin.traceDevices && !twin.traceDevices.has(id)
    const ds = diffLookupMap?.devices.get(id)
    const diffCol = ds === 'added' ? pal.diff.added : ds === 'modified' ? pal.diff.modified : null
    const sel = id === selectedId || (editing && (selectedIds.includes(id) || id === linkFrom))
    const isSrc = impact3d?.sources.has(id) ?? false
    const isAff = impact3d?.affected.has(id) ?? false
    const devDim = dim || (!!impact3d && !isAff) || (vlanFilter !== null && !vlanMatchDevs?.has(id))
    const led = diffCol ?? (isSrc ? pal.sig.warn : isAff ? pal.sig.down : deviceColor(colorMode, props, live, telemetry, pal, { dim: devDim }))
    return { id, type, mount, wall, level: lv, pt, z0: cube.z0, ceil: Math.min(cube.offTop, Math.max(SLAB_H + 0.5, floorH(props.building, lv) * 0.92)), body: diffCol ?? (isSrc ? pal.sig.warn : isAff ? pal.sig.down : devDim ? pal.b3d.dim : sel ? pal.sig.select : pal.b3d.body), led }
  }), [dev3dItems, selectedId, editing, selectedIds, linkFrom, twin.traceDevices, impact3d, pal, diffLookupMap, colorMode, live, telemetry, vlanFilter, vlanMatchDevs])
  // Label 3D disaring: hanya perangkat di lantai aktif, perangkat bermasalah (mati/degradasi), terpilih, atau masuk jejak/dampak
  const labelDev3dItems = useMemo(() => dev3dItems.flatMap((d) => {
    const warn = d.status !== 'down' && deviceTelemetryStatus(d.props, live, telemetry) === 'warn'
    const keep = d.level === level || d.status === 'down' || warn || d.id === selectedId || !!twin.traceDevices?.has(d.id) || !!impact3d?.affected.has(d.id)
    if (!keep) return []
    const base = { ...d, pt: d.at, active: d.level === level, warn, off: Math.min(floorH(d.building, d.level) * 0.78, 2.75) }
    if (overview || editing) return [base]
    // Level Gedung: label perangkat jadi pin (titik status, jumlah klien AP, redup 40% bila perangkat lain terpilih)
    const ts = deviceTelemetryStatus(d.props, live, telemetry)
    const sel = d.id === selectedId
    const cl = d.type === 'ap' ? deviceClients(d.id, telemetry) : null
    return [{ ...base, telemetryStatus: ts, clients: cl?.clients ?? null, loadPct: cl?.loadPct ?? null, selected: sel, alpha: pinAlpha(d.id, selectedId, ts), compact: d.type === 'ap' && pinCompact(phone, ts, sel, false) }]
  }), [dev3dItems, level, live, telemetry, selectedId, twin.traceDevices, impact3d, overview, editing, phone])
  const skip3dCam = useRef(false)
  useEffect(() => {
    const m = mapRef.current
    if (m && was3d.current !== show3d) {
      if (skip3dCam.current) { skip3dCam.current = false }
      // Masuk 3D di gedung terpilih: bingkai gedung supaya tingkatnya langsung terlihat
      else if (show3d && !overview) { const b = bbox(building.outline as Pt[]); m.fitBounds([[b.minX, b.minY], [b.maxX, b.maxY]], { padding: 90 /* padding panel sudah ada di transform peta; fitBounds menjumlahkannya */, pitch: PITCH_3D, maxZoom: 19.5, duration: 900 }) }
      else m.easeTo({ pitch: show3d ? PITCH_3D : 0, duration: 600 })
    }
    was3d.current = show3d
  }, [show3d]) // eslint-disable-line react-hooks/exhaustive-deps
  const { reapplyTrace } = twin
  const tintCables = <T extends { id: string; a: string; b: string; color: string }>(
    list: T[],
    lk: typeof diffLookupMap,
    p: typeof pal,
    allLinks: readonly Link[],
    vid: number | null,
    matchedDevs: ReadonlySet<string> | null,
  ): T[] => {
    if (!lk && vid === null) return list
    const linkById = vid !== null ? new globalThis.Map(allLinks.map((x) => [x.id, x])) : null
    return list.map((c) => {
      const st = lk?.links.get(c.id)
      if (st === 'added') return { ...c, color: p.diff.added }
      if (st === 'modified') return { ...c, color: p.diff.modified }
      if (vid !== null && linkById) {
        const l = linkById.get(c.id)
        if (!l || !linkMatchesVlan(l, vid, matchedDevs ?? undefined)) return { ...c, color: p.b3d.dim }
      }
      return c
    })
  }
  const cablesDataRef = useRef({ showLinks, links, devices: devicesAt3d, live, pal, hidden: hiddenFloor, visibleBuilding: (overview ? null : building.id) as string | null, diffLookupMap, colorMode, telemetry, ripple: impact3d?.ripple ?? null, vlanFilter, vlanMatchDevs })
  cablesDataRef.current = { showLinks, links, devices: devicesAt3d, live, pal, hidden: hiddenFloor, visibleBuilding: overview ? null : building.id, diffLookupMap, colorMode, telemetry, ripple: impact3d?.ripple ?? null, vlanFilter, vlanMatchDevs }
  // Bidang potong untuk kabel 3D (dihitung hanya saat aktif, tanpa three.js)
  const sectionPlanes = useMemo(() => {
    if (!show3d || !twin.section.active || !twinBld.anchor || !twinBld.storeys.length) return []
    const o = MercatorCoordinate.fromLngLat(twinBld.anchor, 0), s = o.meterInMercatorCoordinateUnits()
    const toLocal = (p: Pt): Pt => { const m = MercatorCoordinate.fromLngLat(p, 0); return [(m.x - o.x) / s, (o.y - m.y) / s] }
    const b = computeSectionBounds(twinBld.storeys, toLocal, explodeFactor(twin.explode))
    return b ? buildPlanes(twin.section, b) : []
  }, [show3d, twin.section, twin.explode, twinBld])
  const sectionRef = useRef({ section: twin.section, planes: sectionPlanes, anchor: twinBld.anchor })
  useEffect(() => { sectionRef.current = { section: twin.section, planes: sectionPlanes, anchor: twinBld.anchor } })
  // Label yang terpotong tepi kanvas disembunyikan: nama gedung di semua peta, ruang/perangkat juga di peta kecil (preview).
  // queryRenderedFeatures pada layer simbol memakai kotak teks yang benar-benar digambar, jadi strip 2px di tiap tepi menangkap label yang menyeberang tepi.
  // Disembunyikan lewat feature-state + text-opacity (hanya repaint, tanpa tata letak ulang), dan label tak terlihat tetap ikut terkueri,
  // jadi tiap idle menghitung ulang dari nol tanpa kedip saat peta digeser.
  const [mapLoaded, setMapLoaded] = useState(false) // mapRef baru terisi setelah peta dibuat; efek di bawah menunggu onLoad
  const padLeftRef = useRef(padLeft)
  const padRightRef = useRef(padRight)
  useEffect(() => { padLeftRef.current = padLeft; padRightRef.current = padRight })
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!m) return
    let shown = new globalThis.Map<string, { source: string; id: string | number }>()
    const scan = () => {
      const layers = (preview ? ['bld-label', 'devices-label', 'rooms-label'] : ['bld-label']).filter((l) => m.getLayer(l))
      if (!layers.length) return
      const w = m.getCanvas().clientWidth, h = m.getCanvas().clientHeight
      const strips: [[number, number], [number, number]][] = [[[0, 0], [2, h]], [[w - 2, 0], [w, h]], [[0, 0], [w, 2]], [[0, h - 2], [w, h]]]
      // Panel kiri/kanan mengambang di atas peta (padLeft/padRight): label yang menyeberang tepi panel juga terpotong
      if (padLeftRef.current > 0) strips.push([[padLeftRef.current, 0], [padLeftRef.current + 2, h]])
      if (padRightRef.current > 0) strips.push([[w - padRightRef.current - 2, 0], [w - padRightRef.current, h]])
      const next = new globalThis.Map<string, { source: string; id: string | number }>()
      for (const s of strips) for (const f of m.queryRenderedFeatures(s, { layers })) if (f.id !== undefined) next.set(`${f.source}\u0000${f.id}`, { source: f.source, id: f.id })
      for (const [k, f] of shown) if (!next.has(k) && m.getSource(f.source)) m.setFeatureState(f, { edge: false })
      for (const [k, f] of next) if (!shown.has(k)) m.setFeatureState(f, { edge: true })
      shown = next
    }
    m.on('idle', scan)
    if (m.loaded()) scan() // peta bisa sudah idle sebelum efek ini terpasang
    return () => {
      m.off('idle', scan)
      for (const f of shown.values()) {
        if (m.getSource(f.source)) m.setFeatureState(f, { edge: false })
      }
      shown.clear()
    }
  }, [preview, baseStyle, mapLoaded])
  const edgeOpacity: ExpressionSpecification = ['case', ['boolean', ['feature-state', 'edge'], false], 0, 1]
  // Kabel 3D memakai three.js; dimuat lazy hanya saat mode 3D aktif
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!show3d || !m) return
    let dead = false, id = '', onIdle: (() => void) | null = null
    void import('./cables3d').then((mod) => {
      if (dead) return
      const layer = mod.createCables3dLayer()
      id = layer.id
      cables3dRef.current = { layer, build: mod.buildCables3d }
      const add = () => {
        if (dead || m.getLayer(id)) return
        // Dipasang sebelum layer transparan agar kabel di balik massing tetangga tidak terpotong depth buffer
        m.addLayer(layer, m.getLayer('coverage-3d') ? 'coverage-3d' : m.getLayer('bld-3d-mass') ? 'bld-3d-mass' : undefined)
        const d = cablesDataRef.current
        layer.update(d.showLinks ? tintCables(mod.buildCables3d(d.links, d.devices, d.live, d.pal, { k: explodeRef.current, hidden: d.hidden, visibleBuilding: d.visibleBuilding, mode: d.colorMode, telemetry: d.telemetry }), d.diffLookupMap, d.pal, d.links, d.vlanFilter, d.vlanMatchDevs) : [])
        layer.setExplode(explodeRef.current)
        layer.setSection(sectionRef.current.planes, sectionRef.current.anchor)
        reapplyTrace()
        layer.setRipple(d.ripple)
      }
      if (m.isStyleLoaded()) add()
      else { onIdle = add; m.once('idle', add) }
    })
    return () => {
      dead = true
      cables3dRef.current = null
      if (onIdle) m.off('idle', onIdle)
      if (id && m.getLayer(id)) m.removeLayer(id)
    }
  }, [show3d, baseStyle, reapplyTrace, ctxEpoch])
  useEffect(() => {
    const c = cables3dRef.current
    if (show3d && c) c.layer.update(showLinks ? tintCables(c.build(links, devicesAt3d, live, pal, { k: explodeRef.current, hidden: hiddenFloor, visibleBuilding: overview ? null : building.id, mode: colorMode, telemetry }), diffLookupMap, pal, links, vlanFilter, vlanMatchDevs) : [])
  }, [show3d, showLinks, links, devicesAt3d, live, pal, colorMode, telemetry, twin.mode, level, overview, building.id, buildings, diffLookupMap, vlanFilter, vlanMatchDevs]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { cables3dRef.current?.layer.setRipple(impact3d?.ripple ?? null) }, [impact3d])
  // Diff visual 3D (lazy): hanya dimuat saat mode banding dan 3D aktif bersamaan
  const diff3dRef = useRef<import('./diff3d').Diff3dLayer | null>(null)
  const diff3dInput = useMemo(() => (show3d && diffSession && diffLookupMap && !overview && building.outline[0]
    ? { anchor: building.outline[0] as Pt, buildingId: building.id, curData, oldData: diffSession.oldData, lookup: diffLookupMap, hidden: hiddenFloor }
    : null), [show3d, diffSession, diffLookupMap, overview, building, curData, twin.mode, level]) // eslint-disable-line react-hooks/exhaustive-deps
  const diff3dRefData = useRef({ input: diff3dInput, pal })
  diff3dRefData.current = { input: diff3dInput, pal }
  const diff3dOn = show3d && !!diffSession && !overview
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!diff3dOn || !m) return
    let dead = false, id = '', onIdle: (() => void) | null = null
    void import('./diff3d').then((mod) => {
      if (dead) return
      const layer = mod.createDiff3dLayer(diff3dRefData.current.pal, LOD_ZOOM)
      id = layer.id
      diff3dRef.current = layer
      const add = () => {
        if (dead || m.getLayer(id)) return
        m.addLayer(layer)
        layer.update(diff3dRefData.current.input)
        layer.setExplode(explodeRef.current)
        layer.setSection(sectionRef.current.planes)
      }
      if (m.isStyleLoaded()) add()
      else { onIdle = add; m.once('idle', add) }
    })
    return () => {
      dead = true
      diff3dRef.current = null
      if (onIdle) m.off('idle', onIdle)
      if (id && m.getLayer(id)) m.removeLayer(id)
    }
  }, [diff3dOn, baseStyle, ctxEpoch])
  useEffect(() => { diff3dRef.current?.update(diff3dInput) }, [diff3dInput])
  // setExplode disinkronkan per frame animasi lewat onExplodeTick (dan saat mount di add()) agar tidak melompat di frame 0
  // Gedung terpilih + perangkat = satu custom layer three.js (twin3dScene); dimuat lazy hanya saat 3D. Ganti tema = gaya baru → layer dibuat ulang & dibuang (dispose)
  const twinDataRef = useRef({ bld: twinBld, roomFloors: twinRoomFloors, devs: twinDevices, floors: twinFloors, level, pal, dark, impact: impact3d?.waves.deviceHop ?? null })
  useEffect(() => { twinDataRef.current = { bld: twinBld, roomFloors: twinRoomFloors, devs: twinDevices, floors: twinFloors, level, pal, dark, impact: impact3d?.waves.deviceHop ?? null } })
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!show3d || !m) return
    let dead = false, id = '', onIdle: (() => void) | null = null
    void import('./twin3dScene').then((mod) => {
      if (dead) return
      const d = twinDataRef.current
      const layer = mod.createTwin3dLayer(d.pal, d.dark, LOD_ZOOM)
      id = layer.id
      twin3dRef.current = { layer }
      const add = () => {
        if (dead || m.getLayer(id)) return
        // Sebelum kabel, coverage-3d & massing transparan: perangkat pekat menulis depth dulu, kaca (tanpa depth write) tidak memotong layer sesudahnya.
        // Urutan tetap twin → kabel → coverage apa pun urutan selesai import-nya ('cables-3d' = CABLES_3D_LAYER_ID; literal agar cables3d tetap lazy)
        m.addLayer(layer, m.getLayer('cables-3d') ? 'cables-3d' : m.getLayer('coverage-3d') ? 'coverage-3d' : m.getLayer('bld-3d-mass') ? 'bld-3d-mass' : undefined)
        const c = twinDataRef.current
        layer.setBuilding(c.bld.storeys, c.bld.anchor)
        layer.setRoomFloors(c.roomFloors)
        layer.setDevices(c.devs)
        layer.setFloors(c.level, c.floors)
        layer.setExplode(explodeRef.current)
        layer.setSection(sectionRef.current.section)
        layer.setImpact(c.impact)
        twin.reapplyRuler()
        setTwinPicker((p, devicesOnly) => layer.pick(p, devicesOnly))
      }
      if (m.isStyleLoaded()) add()
      else { onIdle = add; m.once('idle', add) }
    })
    return () => {
      dead = true
      twin3dRef.current = null
      setTwinPicker(null)
      if (onIdle) m.off('idle', onIdle)
      if (id && m.getLayer(id)) m.removeLayer(id)
    }
  }, [show3d, baseStyle, ctxEpoch])
  // Balok massing three.js (massing3d.ts): gambar saja; klik tetap lewat fill-extrusion bld-3d-mass(-sel) ber-opacity 0
  const massList = useMemo(() => {
    const fz = new globalThis.Map<string, Set<number>>()
    for (const f of storeys) if (f.properties.kind === 'slab' && f.properties.z0 > 0) { const z = fz.get(f.properties.id) ?? new Set<number>(); z.add(f.properties.z0); fz.set(f.properties.id, z) }
    return storeys.filter((f) => f.properties.kind === 'mass').map((f) => ({ id: f.properties.id, mass: f, floorZ0: [...(fz.get(f.properties.id) ?? [])].filter((z) => z < f.properties.fh - 0.01) }))
  }, [storeys])
  // Atap = nada terburuk gedung, sama dengan chip Kampus: satu perangkat mati sudah "down" (healthOf: down hanya bila semua mati)
  const massHealth = useMemo(() => new globalThis.Map(floors3d.features.map((f) => [f.properties!.id as string, (f.properties!.anyDown ? 'down' : f.properties!.health) as string])), [floors3d])
  const massSel = overview ? null : building.id
  const massDataRef = useRef({ list: massList, health: massHealth, sel: massSel, pal, dark })
  useEffect(() => { massDataRef.current = { list: massList, health: massHealth, sel: massSel, pal, dark } })
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!show3d || !m) return
    let dead = false, id = '', onIdle: (() => void) | null = null
    void import('./massing3d').then((mod) => {
      if (dead) return
      const d = massDataRef.current
      const layer = mod.createMassing3dLayer(d.pal, d.dark, LOD_ZOOM)
      id = layer.id
      mass3dRef.current = layer
      const add = () => {
        if (dead || m.getLayer(id)) return
        // Tepat sesudah bld-3d-cap: sesudah twin/kabel/coverage (yang disisipkan sebelum bld-3d-mass), sebelum label gedung
        const ids = m.getStyle().layers.map((l) => l.id), i = ids.indexOf('bld-3d-cap')
        m.addLayer(layer, i >= 0 ? ids[i + 1] : undefined)
        const c = massDataRef.current
        layer.setBuildings(c.list)
        layer.setStatus(c.health, c.sel)
        layer.setExplode(explodeRef.current)
      }
      if (m.isStyleLoaded()) add()
      else { onIdle = add; m.once('idle', add) }
    })
    return () => {
      dead = true
      mass3dRef.current = null
      if (onIdle) m.off('idle', onIdle)
      if (id && m.getLayer(id)) m.removeLayer(id)
    }
  }, [show3d, baseStyle, ctxEpoch])
  useEffect(() => { mass3dRef.current?.setBuildings(massList) }, [massList])
  useEffect(() => { mass3dRef.current?.setStatus(massHealth, massSel) }, [massHealth, massSel])
  useEffect(() => { mass3dRef.current?.setSelectedCampus?.(overview ? campusSel : null) }, [overview, campusSel, show3d])
  // Level Kampus: chip status di atas atap tiap gedung ("SB  1 mati"); klik = kartu status, klik dua kali = masuk gedung
  const campusItems = useMemo(() => {
    if (!show3d || !overview) return [] as { id: string; code: string; mass: (typeof massList)[number]; count: ReturnType<typeof countStatus> }[]
    return massList.flatMap((mb) => {
      const b = buildings.find((x) => x.id === mb.id)
      if (!b) return []
      const st = devices.features.filter((f) => f.properties.building === b.id).map((f) => deviceTelemetryStatus(f.properties, live, telemetry))
      return [{ id: b.id, code: buildingCode(b.name), mass: mb, count: countStatus(st) }]
    })
  }, [show3d, overview, massList, buildings, devices, live, telemetry])
  const campusRef = useRef<import('./campusLabels3d').CampusLabelsLayer | null>(null)
  const campusModRef = useRef<typeof import('./campusLabels3d') | null>(null)
  const campusDataRef = useRef({ items: campusItems, pal, sel: campusSel, on: overview })
  campusDataRef.current = { items: campusItems, pal, sel: campusSel, on: overview }
  const campusEnterRef = useRef<(id: string) => void>(() => {})
  campusEnterRef.current = (bid) => { camOnce.current = false; if (!editing) setBuilding(bid) }
  const feedCampus = () => {
    const l = campusRef.current, mod = campusModRef.current
    if (!l || !mod) return
    const d = campusDataRef.current
    l.setItems(d.items.flatMap((it) => { const src = mod.campusLabelFromMass(it.mass, it.code, it.count); return src ? [src] : [] }), d.pal)
    l.setSelected(d.sel)
    l.setVisible(d.on && !editing)
  }
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!show3d || !m) return
    let dead = false, id = '', onIdle: (() => void) | null = null
    void import('./campusLabels3d').then((mod) => {
      if (dead) return
      const layer = mod.createCampusLabelsLayer()
      id = layer.id
      campusRef.current = layer
      campusModRef.current = mod
      layer.setHandlers({ onSelect: (bid) => useMapStore.getState().setCampusSel(bid), onEnter: (bid) => campusEnterRef.current(bid) })
      const add = () => {
        if (dead || m.getLayer(id)) return
        m.addLayer(layer)
        feedCampus()
        setCampusReady(true)
      }
      if (m.isStyleLoaded()) add()
      else { onIdle = add; m.once('idle', add) }
    })
    return () => {
      dead = true
      campusRef.current = null
      setCampusReady(false)
      if (onIdle) m.off('idle', onIdle)
      if (id && m.getLayer(id)) m.removeLayer(id)
    }
  }, [show3d, baseStyle, ctxEpoch]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { feedCampus() }, [campusItems, pal, campusSel, overview, editing]) // eslint-disable-line react-hooks/exhaustive-deps
  // setExplode disinkronkan per frame animasi lewat onExplodeTick (instant=true) dan saat mount di add()
  // storeys dibangun ulang untuk SEMUA gedung tiap edit; geometri gedung terpilih hanya dibangun ulang bila isinya berubah
  const prevTwinBld = useRef<typeof twinBld | null>(null)
  useEffect(() => {
    if (prevTwinBld.current && sameTwinBld(twinBld, prevTwinBld.current) && twin3dRef.current) return
    prevTwinBld.current = twinBld
    twin3dRef.current?.layer.setBuilding(twinBld.storeys, twinBld.anchor)
  }, [twinBld])
  useEffect(() => { twin3dRef.current?.layer.setRoomFloors(twinRoomFloors) }, [twinRoomFloors])
  useEffect(() => { twin3dRef.current?.layer.setDevices(twinDevices) }, [twinDevices])
  useEffect(() => { twin3dRef.current?.layer.setImpact(impact3d?.waves.deviceHop ?? null) }, [impact3d])
  useEffect(() => { twin3dRef.current?.layer.setFloors(level, twinFloors) }, [level, twinFloors])
  useEffect(() => {
    twin3dRef.current?.layer.setSection(twin.section)
    cables3dRef.current?.layer.setSection(sectionPlanes, twinBld.anchor)
    cov3dRef.current?.layer.setSection(sectionPlanes)
    diff3dRef.current?.setSection(sectionPlanes)
    labels3dRef.current?.layer.setSection?.(sectionPlanes, twinBld.anchor)
  }, [twin.section, sectionPlanes, twinBld.anchor])
  const stairMeta = useMemo(() => stairInfo(rooms.features), [rooms])
  // Label nama ruangan 3D (gedung terpilih): menempel di pelat lantainya dan ikut tabrakan dengan label perangkat (labels3d.ts)
  // Penanda isu hanya dipakai di edit 2D; sumber dibuat ulang saat daftar isu atau lantai berubah
  const issues = useIssues((s) => s.issues)
  const issuesData = useMemo(() => issuesToGeoJSON(issues, { buildings, rooms, devices, links }, building.id, level), [issues, buildings, rooms, devices, links, building.id, level])
  const room3dItems = useMemo(() => (show3d && !overview ? rooms.features.flatMap((f) => {
    const p = f.properties
    if (p.building !== building.id || p.level !== level || (p.kind !== 'room' && p.kind !== 'stair') || hiddenFloor(p.building, p.level)) return []
    const above = p.kind === 'stair' ? stairMeta.get(p.id)?.above : undefined
    // Tangga naik diangkat di atas anak tangga tengah agar label tidak tenggelam di dalam blok tangga 3D
    const lift = above !== undefined ? riseBetween(p.building, above, p.level) * (shapeOf(p, open(f.geometry.coordinates[0]), stairMeta.get(p.id)) === 'u' ? 0.75 : 0.55) : 0
    return [{ text: p.code ? `${p.code}, ${p.name}` : p.name, ring: open(f.geometry.coordinates[0]), building: p.building, level: p.level, active: p.level === level, ...(lift ? { lift } : {}), ...(p.kind === 'room' ? { corner: true } : {}) }]
  }) : []), [show3d, overview, rooms, stairMeta, twin.mode, level, building.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const labelsDataRef = useRef({ showLabels, dev3dItems: labelDev3dItems, room3dItems, pal })
  // Klik/ketuk pin perangkat 3D (chip menangkap pointer sehingga klik tidak sampai ke kanvas peta)
  const pinTapRef = useRef<(id: string) => void>(() => {})
  pinTapRef.current = (pid) => {
    const p = devices.features.find((f) => f.properties.id === pid)?.properties
    if (!p) return
    if (sim) { useAnalysis.getState().toggleSimDevice(pid); return }
    select(pid, p.level, p.building)
    if (show3d) twin.focusDevice(pid, focusPad())
  }
  // Label nama perangkat 3D memakai CSS2DRenderer; dimuat lazy hanya saat mode 3D aktif
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!show3d || !m) return
    let dead = false, id = '', onIdle: (() => void) | null = null
    void import('./labels3d').then((mod) => {
      if (dead) return
      const layer = mod.createLabels3dLayer()
      id = layer.id
      labels3dRef.current = { layer, build: mod.buildLabels3d }
      layer.setPinTap?.((pid) => pinTapRef.current(pid))
      const add = () => {
        if (dead || m.getLayer(id)) return
        m.addLayer(layer)
        const d = labelsDataRef.current
        layer.update(d.showLabels ? mod.buildLabels3d(d.dev3dItems, d.pal, d.room3dItems) : [])
        layer.setExplode(explodeRef.current)
        layer.setSection?.(sectionRef.current.planes, sectionRef.current.anchor)
      }
      if (m.isStyleLoaded()) add()
      else { onIdle = add; m.once('idle', add) }
    })
    return () => {
      dead = true
      labels3dRef.current = null
      if (onIdle) m.off('idle', onIdle)
      if (id && m.getLayer(id)) m.removeLayer(id)
    }
  }, [show3d, baseStyle, ctxEpoch])
  useEffect(() => {
    labelsDataRef.current = { showLabels, dev3dItems: labelDev3dItems, room3dItems, pal }
    const l = labels3dRef.current
    if (show3d && l) {
      l.layer.update(showLabels ? l.build(labelDev3dItems, pal, room3dItems) : [])
    }
  }, [show3d, showLabels, labelDev3dItems, room3dItems, pal])
  // Void = bukaan di pelat lantai: yang tampak di bawahnya adalah isi lantai di bawahnya (dimmed), bukan peta dasar. Dasar abu-abu kalau tak ada lantai di bawah.
  const belowData = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: buildings.flatMap((b) => {
      const lv = levelOf(b.id)
      return belowRoomsOf(rooms.features, b.id, lv, hid)
        .map((f) => ({ ...f, properties: { ...f.properties, color: editing ? resolveStoredColor(f.properties.color) : null } }))
    }),
  }), [buildings, building.id, overview, level, rooms, showOthers, levels, devices, live, editing, lay]) // eslint-disable-line react-hooks/exhaustive-deps
  // Tangga: tiap lantai menyimpan salinan jejak tangganya (lihat src/stairs.ts). Isi jejak (lajur, bordes) dan arah dari lantai ini
  // (naik kalau masih ada lantai di atas, turun di ujung atas) digambar sebagai garis anak tangga + panah + kotak bordes.
  const { roomsData, stepsData } = useMemo(() => {
    const info = stairMeta
    const stairs = rooms.features.filter((f) => f.properties.kind === 'stair' && !hid('stair'))
    const xs: GeoJSON.Feature[] = rooms.features.filter((f) => f.properties.kind === 'void' && !hid('void')).flatMap((f) => { const r = open(f.geometry.coordinates[0]), b = bbox(r), p = { building: f.properties.building, level: f.properties.level, kind: 'void' }; return [[[b.minX, b.minY], [b.maxX, b.maxY]], [[b.minX, b.maxY], [b.maxX, b.minY]]].map((c) => ({ type: 'Feature' as const, properties: p, geometry: { type: 'LineString' as const, coordinates: c } })) }) // kotak ber-X
    const steps: GeoJSON.Feature[] = [...xs, ...stairs.flatMap((f) => {
      // Simbol denah (src/stairPlan2d.ts): garis per peran (role) + teks NAIK/TURUN
      const p = f.properties, it = info.get(p.id), dir = stairDir(it), plan = stairPlan2d(f, it)
      return [
        ...plan.lines.map((l) => ({ type: 'Feature' as const, properties: { building: p.building, level: p.level, dir, role: l.role }, geometry: { type: 'LineString' as const, coordinates: l.coords } })),
        ...plan.labels.map((l) => ({ type: 'Feature' as const, properties: { building: p.building, level: p.level, dir, kind: 'stair-label', text: l.text, angle: l.angleDeg }, geometry: { type: 'Point' as const, coordinates: l.pt } })),
      ]
    })]
    // label: kode + nama; dim: ukuran & luas (tampil saat mode edit dan zoom dekat)
    const withDir = (f: Rooms['features'][number]) => {
      const p = f.properties, r = open(f.geometry.coordinates[0]), z = boxSizeM(r)
      const extra = { color: editing ? resolveStoredColor(p.color) : null, label: p.code ? `${p.code}, ${p.name}` : p.name, dim: p.kind === 'room' || p.kind === 'corridor' ? `${num(z.w, 1)} × ${unit(z.h, 'm', 1)}, ${unit(areaM2(r), 'm', 0)}²` : '' }
      return { ...f, properties: { ...p, ...extra, ...(p.kind === 'stair' ? { dir: stairDir(info.get(p.id)) } : {}) } }
    }
    const shown = (f: Rooms['features'][number]) => !hid(categoryOf(f))
    return { roomsData: { ...rooms, features: rooms.features.filter(shown).map(withDir) } as Rooms, stepsData: { type: 'FeatureCollection', features: steps } as GeoJSON.FeatureCollection }
  }, [rooms, editing, lay]) // eslint-disable-line react-hooks/exhaustive-deps
  const doorsData = useMemo<Doors>(() => ({ ...doors, features: hid('door') ? [] : doors.features.filter((f) => onFloor(f.properties)) }), [doors, building.id, level, overview, showOthers, levels, editing, lay]) // eslint-disable-line react-hooks/exhaustive-deps
  // Pintu terbuka: daun + busur ayun (ke dalam ruangan induk, atau ke luar)
  const swingData = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: doorsData.features.filter((f) => f.properties.open).flatMap((f) => {
      const room = rooms.features.find((r) => r.properties.id === f.properties.room)
      if (!room) return []
      const [a, b] = f.geometry.coordinates as Pt[]
      const { leaf, arc } = doorSwing(a, b, open(room.geometry.coordinates[0]), f.properties)
      return [
        { type: 'Feature' as const, properties: { k: 'arc' }, geometry: { type: 'Polygon' as const, coordinates: [[...arc, arc[0]]] } },
        { type: 'Feature' as const, properties: { k: 'leaf' }, geometry: { type: 'LineString' as const, coordinates: leaf } },
      ]
    }),
  }), [doorsData, rooms])
  const coverage = useMemo(() => (showCoverage && !overview && !focusOn ? coverageCached(building, level, rooms, devices, wallDb) : null), [showCoverage, overview, focusOn, building, level, rooms, devices, wallDb])
  // Heatmap 3D halus (coverage3d.ts): dimuat lazy saat 3D aktif, ditempatkan sesudah twin-3d & cables-3d, sebelum bld-3d-mass
  const covDataRef = useRef<{ coverage: ReturnType<typeof coverageCached>; z0: number; level: number; anchor: Pt | null; pal: typeof pal }>({ coverage: null, z0: 0, level, anchor: twinBld.anchor, pal })
  covDataRef.current = { coverage: level >= 0 ? coverage : null, z0: level >= 0 ? elevation(building.id, level) : 0, level, anchor: twinBld.anchor, pal }
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!show3d || !m) return
    let dead = false, id = '', onIdle: (() => void) | null = null
    void import('./coverage3d').then((mod) => {
      if (dead) return
      const layer = mod.createCoverage3dLayer(LOD_ZOOM)
      id = layer.id
      cov3dRef.current = { layer }
      const add = () => {
        if (dead || m.getLayer(id)) return
        m.addLayer(layer, m.getLayer('bld-3d-mass') ? 'bld-3d-mass' : undefined)
        const d = covDataRef.current
        layer.setCoverage(d.coverage, d.z0, d.level, d.anchor, d.pal)
        layer.setExplode(explodeRef.current)
        layer.setSection(sectionRef.current.planes)
      }
      if (m.isStyleLoaded()) add()
      else { onIdle = add; m.once('idle', add) }
    })
    return () => {
      dead = true
      cov3dRef.current = null
      if (onIdle) m.off('idle', onIdle)
      if (id && m.getLayer(id)) m.removeLayer(id)
    }
  }, [show3d, baseStyle, ctxEpoch])
  useEffect(() => {
    if (show3d) cov3dRef.current?.layer.setCoverage(level >= 0 ? coverage : null, level >= 0 ? elevation(building.id, level) : 0, level, twinBld.anchor, pal)
  }, [show3d, coverage, level, building.id, twinBld.anchor, pal])
  const hlIds = (a: string[] | undefined): ExpressionSpecification => ids(a ?? [])
  const hlColor = hl?.kind === 'impact' ? pal.sig.down : pal.sig.select
  const selected = devices.features.find((f) => f.properties.id === selectedId)
  // Ponsel: popup perangkat bisa jatuh di bawah kolom kontrol kanan; desktop: geser bila perangkat terpilih di luar viewport terlihat
  const selLngLat = selected?.geometry.coordinates
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!m || !selLngLat || overview || grab.current) return
    const isMobile = window.matchMedia('(width < 700px)').matches
    if (isMobile && editing) return
    const go = () => {
      if (grab.current) return
      if (isMobile) {
        if (!show3d) m.easeTo({ center: [selLngLat[0], selLngLat[1]], offset: [0, 60], duration: 400 })
        return
      }
      if (typeof m.project !== 'function') return
      const el = m.getContainer()
      const w = el.clientWidth, h = el.clientHeight
      if (w <= 0 || h <= 0) return
      const p = m.project([selLngLat[0], selLngLat[1]])
      const margin = 40
      // 3D: titik tanah dari project() tidak memuat tinggi lantai, jadi hanya sumbu x yang dipercaya (kartu detail kanan menutup pin yang terpilih dari daftar)
      if (offscreenForSelect({ x: p.x, y: p.y, w, h, padLeft, padRight, margin, xOnly: show3d })) {
        m.easeTo({ center: [selLngLat[0], selLngLat[1]], duration: 400 })
      }
    }
    const id = requestAnimationFrame(() => { if (m.isMoving()) m.once('moveend', go); else go() })
    return () => { cancelAnimationFrame(id); m.off('moveend', go) }
  }, [selectedId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Titik bidik kursor: OSNAP/garis bantu/grid, atau dikunci ortho (Shift/F8) dan persegi (Shift saat kotak)
  const aim = (e: MapLayerMouseEvent): { p: Pt; guides: Guide[]; label: string; mark: Pt | null } => {
    const raw: Pt = [e.lngLat.lng, e.lngLat.lat]
    const st = useEditor.getState()
    const shift = e.originalEvent.shiftKey
    if (drawing && st.draft.length) {
      if (st.tool === 'rect' || st.tool === 'brect' || st.tool === 'stair' || st.tool === 'void') { if (shift) return { p: squarePt(st.draft[0], raw), guides: [], label: 'Persegi', mark: null } }
      else if ((st.ortho || shift) && !(st.tool === 'ruler' && st.draft.length !== 1)) return { p: orthoPt(st.draft[st.draft.length - 1], raw), guides: [], label: 'Ortho', mark: null }
    }
    if (placing) { const s = devicePt(raw, e.target.getZoom(), [], level); return { p: s.p, guides: s.guides, label: s.label, mark: null } }
    if (editing && tool === 'door') { const t = doorTarget(raw, e.target.getZoom()); return { p: t?.pt ?? raw, guides: [], label: t ? 'Sisi ruangan' : '', mark: t?.pt ?? null } }
    return snapPoint(raw, e.target.getZoom())
  }

  // Kabel 3D: toleransi hitPx.cable px (4 mouse, 8 sentuh; pita 2,4 px) dan kalah dari lantai yang lebih tinggi dari kedua ujungnya (kabel itu tertutup lantai di depannya).
  // shortcut: tutup-menutup dinilai dari level ujung kabel, bukan kedalaman sinar; naikkan ke uji kedalaman bila ada kabel panjang lintas lantai yang salah terbaca
  const pickCable = (point: { x: number; y: number }, floorLevel?: number): string | null => {
    const cid = cables3dRef.current?.layer.pick(point, hitPx.cable) ?? null
    if (!cid || floorLevel === undefined) return cid
    const l = links.find((x) => x.id === cid)
    const lv = l ? [l.a, l.b].map((id) => devices.features.find((f) => f.properties.id === id)?.properties.level) : []
    return cableHiddenByFloor(lv, floorLevel) ? null : cid
  }
  // Fitur di layer terkunci/tersembunyi (panel layer) diabaikan saat mengedit, termasuk ruangan per jenis
  const hits = (e: MapLayerMouseEvent | MapLayerTouchEvent) => (editing ? (e.features ?? []).filter((x) => pickableHit(x, lay)) : e.features ?? [])
  const pickCtx = { editing, tool, sim, show3d, overview, bmode, buildingId: building.id, level, selectedIds, toLngLat3d: !!toLngLat3d, showLinks }
  const onDblClick = (e: MapLayerMouseEvent) => {
    if (drawing && poly) { e.preventDefault(); finishPoly(); return }
    // Level Kampus: klik dua kali gedung = masuk gedung
    if (!editing && !sim && overview) {
      const t3 = show3d ? twin3dRef.current?.layer.pick(e.point) ?? null : null
      const pick = resolvePick({ ...pickCtx, feats: hits(e), twin: t3, cable: () => null, purpose: 'click', far: e.target.getZoom() < FLOOR_ZOOM })
      const bid = pick.kind === 'mass' ? pick.building : pick.kind === 'building' ? pick.id : null
      if (bid) { e.preventDefault(); campusEnterRef.current(bid) }
      return
    }
    if (editing && !bmode && dblRename(tool, e.originalEvent.target)) e.preventDefault()
  }
  const onClick = (e: MapLayerMouseEvent) => {
    camOnce.current = false
    if (show3d && twin.rulerActive) {
      const hit = twin3dRef.current?.layer.pickAt(e.point)
      if (hit) twin.addRulerPt(hit)
      return
    }
    const feats = hits(e)
    // 3D: gedung terpilih & perangkat ada di layer three.js (tidak masuk e.features); dipilih lewat sinar: perangkat → tangga → pelat → pelat hantu
    const t3 = show3d ? twin3dRef.current?.layer.pick(e.point) ?? null : null
    const pick = resolvePick({ ...pickCtx, feats, twin: t3, cable: (fl) => pickCable(e.point, fl), purpose: 'click', far: e.target.getZoom() < FLOOR_ZOOM })
    // Kabel custom layer juga tidak masuk e.features; cek pick layar sesudah perangkat, sebelum lantai/gedung
    if (show3d && !editing && pick.kind === 'cable') {
      if (sim) useAnalysis.getState().toggleSimLink(pick.id)
      else {
        const info = cables3dRef.current?.layer.meta(pick.id)
        if (info) {
          twin.setTraceSel({ kind: 'cable', id: pick.id })
          select(null)
          setCablePopup({ id: pick.id, lng: e.lngLat.lng, lat: e.lngLat.lat, label: info.label, down: info.down, warn: info.warn })
        }
      }
      return
    }
    if (cablePopup) setCablePopup(null)
    if (pick.kind === 'issue') {
      const iss = useIssues.getState().issues.find((x) => x.key === pick.id)
      if (iss) selectRooms(iss.ids)
      return
    }
    if (sim) { // simulasi: klik perangkat/kabel = toggle "mati", tanpa memilih atau pindah gedung
      if (pick.kind === 'device') useAnalysis.getState().toggleSimDevice(pick.id)
      else if (pick.kind === 'cable') useAnalysis.getState().toggleSimLink(pick.id)
      return
    }
    if (pick.kind === 'riser') return select(pick.id, pick.level ?? undefined, pick.building ?? undefined) // klik penanda riser = lompat ke ujung kabel di lantai/gedung lain
    if (!editing) {
      // Lantai gedung terpilih (three.js) didahulukan atas balok massing transparan gedung lain yang digambar di atasnya
      if (pick.kind === 'floor') return select(null, pick.level, pick.building) // klik lantai/tangga = masuk ke lantai itu
      // Level Kampus: klik sekali gedung = kartu status (belum masuk); klik dua kali = masuk (onDblClick)
      if (overview && (pick.kind === 'mass' || pick.kind === 'building')) { setCampusSel(pick.kind === 'mass' ? pick.building ?? null : pick.id); return }
      if (pick.kind === 'mass') return select(null, pick.level ?? undefined, pick.building) // klik balok massing = masuk ke gedung itu
      if (pick.kind === 'device') {
        if (pick.building && (overview || pick.building !== buildingId)) skipFly.current = true
        select(pick.id, pick.level ?? undefined, pick.building ?? undefined)
        if (show3d) twin.focusDevice(pick.id, focusPad())
        return
      }
      if (pick.kind === 'building') return setBuilding(pick.id) // klik gedung lain dari dalam gedung = pindah ke gedung itu
      if (overview && campusSel) setCampusSel(null)
      return select(null)
    }
    if (justDragged() || planMove) return
    if (show3d && editing && toLngLat3d) {
      if (pick.kind === 'building') return setBuilding(pick.id)
      const hit: TwinHit | null = pick.kind === 'device'
        ? { kind: 'device', id: pick.id, level: pick.level ?? level }
        : pick.kind === 'floor'
          ? { kind: pick.floorKind, level: pick.level, at: pick.at }
          : null
      const act = mapTwin3dClick({ tool, hit, cableId: pick.kind === 'cable' ? pick.id : null, buildingId: building.id, shiftKey: e.originalEvent.shiftKey || multiTap, toLngLat: toLngLat3d, rooms: rooms.features.filter((f) => pickableHit({ layer: { id: 'rooms-fill' }, properties: f.properties }, lay)) })
      if (act.type === 'linkClick') return linkClick(act.deviceId)
      if (act.type === 'addDevice') {
        const ids = useDataStore.getState().addDevices(act.buildingId, act.level, [{ type: useEditor.getState().deviceType, pt: act.pt }])
        useEditor.setState(ids.length ? { selectedIds: ids, notice: '' } : { notice: 'Titik di luar bentuk lantai' })
        return
      }
      if (act.type === 'selectRoom') { if (act.level !== level) useMapStore.getState().setLevel(act.level); if (act.toggle) toggle(act.id); else selectRooms([act.id]); return }
      if (act.type === 'select') {
        if (act.toggle) toggle(act.ids[0])
        else selectRooms(act.ids)
        return
      }
      if (act.type === 'clear') { selectRooms([]); return }
      return
    }
    if (pick.kind === 'building') return setBuilding(pick.id) // klik gedung lain atau isi gedung lain = pindah ke gedung itu
    if (bmode && tool === 'select') return
    if (linking) return pick.kind === 'device' ? linkClick(pick.id) : undefined
    if (tool === 'select') {
      const id = pick.kind === 'device' || pick.kind === 'door' || pick.kind === 'cable' || pick.kind === 'room' ? pick.id : undefined
      if ((e.originalEvent.shiftKey || multiTap) && id) toggle(id) // Pilih banyak (ponsel) = Shift+klik
      else selectRooms(id ? [id] : [])
    } else mapClick(aim(e).p)
  }

  // Seret langsung dari badan objek (tanpa handle): perangkat (dipilih otomatis), ruangan yang sudah terpilih, atau kabel terpilih (menambah belokan di titik tekan).
  // Banyak perangkat/ruangan terpilih bergerak bersama. Gerakan < 4 px dianggap klik biasa.
  type Grab = { x: number; y: number; moved: boolean; start: Pt; cur: Pt } & (
    | { kind: 'dev'; ids: string[]; orig: Record<string, Pt> }
    | { kind: 'dev3d'; ids: string[]; level: number; orig: Record<string, Pt>; startPt: Pt; lastEntries: [string, Pt][] | null }
    | { kind: 'room'; ids: string[]; orig: Record<string, Pt[]>; last: Pt }
    | { kind: 'link'; id: string; path: Pt[]; at: number; idx: number | null; orig: Pick<Link, 'via' | 'route'> }
    | { kind: 'plan'; center: Pt; corners?: FloorPlan['corners']; bid: string; level: number }
  )
  const grab = useRef<Grab | null>(null)
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!m) return
    // Panel buka/tutup tidak boleh menggeser peta: pusat baru = titik yang sekarang berada di tengah area terlihat yang baru
    const apply = () => {
      const el = m.getContainer()
      // Masuk edit: sidebar menyempit dan padding berganti di frame yang sama. Tanpa ini unproject memakai ukuran lama dan isi peta melompat setengah selisihnya
      if (m.getCanvas().clientWidth !== el.clientWidth) m.resize()
      const at = m.unproject([(padLeft + el.clientWidth - padRight) / 2, el.clientHeight / 2])
      m.jumpTo({ center: at, padding: { left: padLeft, top: 0, right: padRight, bottom: 0 } })
    }
    // easeTo dengan durasi 0 memotong animasi yang sedang jalan (mis. masuk 3D: pitch + fitBounds), jadi tunggu sampai diam
    const now = () => { if (!m.isMoving()) apply(); else m.once('moveend', apply) }
    // Tekan perangkat yang belum terpilih memilihnya → inspektor buka → padding berubah → peta bergeser ~200 px di bawah kursor
    // di tengah seretan (perangkat melompat jauh, 3D bahkan ke lantai lain). Tunda sampai lepas; end() MapView sudah jalan lebih dulu.
    const ups = ['mouseup', 'touchend', 'touchcancel'] as const
    if (grab.current) { ups.forEach((t) => window.addEventListener(t, now, { once: true })); return () => { ups.forEach((t) => window.removeEventListener(t, now)); m.off('moveend', apply) } }
    now()
    return () => { m.off('moveend', apply) }
  }, [padLeft, padRight])
  // Area peta berubah ukuran (lembar editor ponsel buka/tutup, jendela diubah): isi peta tetap di tempat, tepi kiri-atas jadi jangkar.
  // MapLibre bawaannya menjaga pusat, jadi isi melompat setengah selisih ukuran. Saat kamera sedang beranimasi biarkan (jangan potong terbang).
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!m || !mapLoaded) return
    const el = m.getContainer()
    let w = el.clientWidth, h = el.clientHeight
    const onResize = () => {
      const dw = el.clientWidth - w, dh = el.clientHeight - h
      w = el.clientWidth; h = el.clientHeight
      if ((dw || dh) && !m.isMoving()) m.panBy([dw / 2, dh / 2], { duration: 0 })
    }
    m.on('resize', onResize)
    return () => { m.off('resize', onResize) }
  }, [mapLoaded])
  // Tekan di objek terpilih lalu seret = pindah. Mouse (tombol kiri tanpa Shift) dan satu jari di layar sentuh memakai jalur yang sama.
  const onMouseDown = (e: MapLayerMouseEvent) => { if (e.originalEvent.button === 0 && !e.originalEvent.shiftKey) startGrab(e) }
  // Pilih banyak: ketuk menambah/mengurangi pilihan, tidak menyeret (sama seperti Shift menonaktifkan seret mouse)
  const onTouchStart = (e: MapLayerTouchEvent) => { if (e.originalEvent.touches.length === 1 && !multiTap) startGrab(e) }
  const onTouchMove = (e: MapLayerTouchEvent) => { if (grab.current) dragGrab(e) }
  const startGrab = (e: MapLayerMouseEvent | MapLayerTouchEvent) => {
    // maplibre meneruskan mousedown di marker ke peta: handle bentuk (dorong dinding, titik, sudut, putar) jangan ikut menyeret badan
    if ((e.originalEvent.target as Element | null)?.closest?.('[data-nograb]')) return
    const base = { x: e.point.x, y: e.point.y, moved: false, start: [e.lngLat.lng, e.lngLat.lat] as Pt, cur: [e.lngLat.lng, e.lngLat.lat] as Pt }
    if (planMove && plan) {
      grab.current = { ...base, kind: 'plan', center: plan.center, corners: plan.corners, bid: building.id, level }
      return void mapRef.current?.getMap().dragPan.disable()
    }
    if (!editing || bmode || tool !== 'select') return
    if (show3d && twin.rulerActive) return
    const pick = resolvePick({
      ...pickCtx,
      feats: show3d ? [] : hits(e),
      twin: show3d ? twin3dRef.current?.layer.pick(e.point, true) ?? null : null,
      cable: () => null,
      purpose: 'grab',
    })
    if (show3d) {
      if (pick.kind !== 'device' || !toLngLat3d) return
      const f = devices.features.find((x) => x.properties.id === pick.id)
      if (!f || f.properties.building !== building.id) return
      const lv = f.properties.level
      const startLocal = twin3dRef.current?.layer.pickPlane(e.point, lv)
      const startPt = startLocal ? toLngLat3d(startLocal) : (f.geometry.coordinates as Pt)
      const hereDevs = devices.features.filter((x) => x.properties.building === building.id && x.properties.level === lv)
      const ids = selectedIds.includes(pick.id) ? hereDevs.filter((x) => selectedIds.includes(x.properties.id)).map((x) => x.properties.id) : [pick.id]
      if (!selectedIds.includes(pick.id)) selectRooms([pick.id])
      grab.current = { ...base, kind: 'dev3d', ids, level: lv, orig: Object.fromEntries(hereDevs.filter((x) => ids.includes(x.properties.id)).map((x) => [x.properties.id, x.geometry.coordinates as Pt])), startPt, lastEntries: null }
      mapRef.current?.getMap().dragPan.disable()
      return
    }
    if (pick.kind === 'device') {
      const here = devices.features.filter((f) => f.properties.building === building.id && f.properties.level === level)
      const ids = selectedIds.includes(pick.id) ? here.filter((f) => selectedIds.includes(f.properties.id)).map((f) => f.properties.id) : [pick.id]
      if (!selectedIds.includes(pick.id)) selectRooms([pick.id])
      grab.current = { ...base, kind: 'dev', ids, orig: Object.fromEntries(here.filter((f) => ids.includes(f.properties.id)).map((f) => [f.properties.id, f.geometry.coordinates as Pt])) }
    } else if (pick.kind === 'cable') {
      const l = links.find((x) => x.id === pick.id)
      const at = (i: string) => devices.features.find((f) => f.properties.id === i)?.geometry.coordinates as Pt | undefined
      const pa = l && at(l.a), pb = l && at(l.b)
      if (!l || !pa || !pb) return
      const path = linkPath(l, pa, pb)
      const m = mPerDeg(base.start[1])
      let best = 0, bd = Infinity
      for (let i = 0; i < path.length - 1; i++) { // segmen terdekat dari titik tekan
        const [p, q] = [path[i], path[i + 1]]
        const dx = (q[0] - p[0]) * m.x, dy = (q[1] - p[1]) * m.y, L = dx * dx + dy * dy
        const ux = (base.start[0] - p[0]) * m.x, uy = (base.start[1] - p[1]) * m.y
        const t = L ? Math.max(0, Math.min(1, (ux * dx + uy * dy) / L)) : 0
        const dist = Math.hypot(ux - t * dx, uy - t * dy)
        if (dist < bd) { bd = dist; best = i }
      }
      grab.current = { ...base, kind: 'link', id: l.id, path, at: best, idx: null, orig: { via: l.via, route: l.route } }
    } else if (pick.kind === 'room') {
      const sel = rooms.features.filter((f) => selectedIds.includes(f.properties.id) && f.properties.building === building.id && f.properties.level === level)
      if (!sel.length || sel.some((f) => f.properties.locked)) return
      grab.current = { ...base, kind: 'room', ids: sel.map((f) => f.properties.id), orig: Object.fromEntries(sel.map((f) => [f.properties.id, open(f.geometry.coordinates[0])])), last: [0, 0] }
    } else return
    mapRef.current?.getMap().dragPan.disable()
  }
  const dragGrab = (e: MapLayerMouseEvent | MapLayerTouchEvent) => {
    const g = grab.current!
    if (!g.moved && Math.hypot(e.point.x - g.x, e.point.y - g.y) < 4) return // masih klik biasa
    if (!g.moved) beginDragUndo() // satu seretan = satu langkah undo
    g.moved = true
    const raw: Pt = [e.lngLat.lng, e.lngLat.lat], zoom = e.target.getZoom()
    g.cur = raw
    if (useEditor.getState().numInput) return // jarak sedang diketik: mouse hanya memberi arah sampai Enter/lepas
    const ds = useDataStore.getState()
    if (g.kind === 'plan') onFrame(() => {
      const cur = useDataStore.getState().data?.buildings.find((b) => b.id === building.id)?.floors.find((f) => f.level === level)?.plan
      if (cur) ds.updateFloor(building.id, level, { plan: shiftPlan({ ...cur, center: g.center, corners: g.corners }, raw[0] - g.start[0], raw[1] - g.start[1]) })
    })
    else if (g.kind === 'dev3d') onFrame(() => drag3dFrame({ layer: twin3dRef.current?.layer, point: e.point, g, building, toLngLat: toLngLat3d, setNotice: useEditor.getState().setNotice, zoom, snap: (p, z, ex, lv) => devicePt(p, z, ex, lv ?? g.level), setSnapLabel: useEditor.getState().setSnapLabel }))
    else if (g.kind === 'dev') onFrame(() => {
      const lead = g.orig[g.ids[0]]
      const s = devicePt([lead[0] + raw[0] - g.start[0], lead[1] + raw[1] - g.start[1]], zoom, g.ids, level)
      const sp = s.label === 'Tembok' ? null : spaceSnap(s.p, g.ids, zoom, s.guides) // magnet tembok menang atas jarak sama
      const dx = s.p[0] + (sp?.dx ?? 0) - lead[0], dy = s.p[1] + (sp?.dy ?? 0) - lead[1]
      setGuides(sp ? [...s.guides, ...sp.guides] : s.guides); setSnap(`${s.label ? `${s.label}, ` : ''}${deltaLabel(dx, dy, lead[1])}`, null)
      if (!ds.moveDevices(g.ids.map((id) => [id, [g.orig[id][0] + dx, g.orig[id][1] + dy]] as [string, Pt]))) useEditor.setState({ notice: 'Perangkat tidak bisa keluar dari denah gedung' }) // semua atau tidak sama sekali
    })
    else if (g.kind === 'room') onFrame(() => {
      const b = bbox(g.ids.flatMap((i) => g.orig[i]))
      let dx = raw[0] - g.start[0], dy = raw[1] - g.start[1]
      const s = snapMove({ minX: b.minX + dx, maxX: b.maxX + dx, minY: b.minY + dy, maxY: b.maxY + dy }, g.ids, zoom)
      dx += s.dx; dy += s.dy
      const sp = spaceSnap({ minX: b.minX + dx, maxX: b.maxX + dx, minY: b.minY + dy, maxY: b.maxY + dy }, g.ids, zoom, s.guides)
      dx += sp.dx; dy += sp.dy
      for (const [mx, my] of [[dx, dy], [dx, 0], [0, dy]]) { // menabrak dinding gedung: coba geser sepanjang dinding
        const entries = g.ids.map((i) => [i, g.orig[i].map((p) => [p[0] + mx, p[1] + my] as Pt)] as [string, Pt[]])
        if (!ds.canPlace(entries)) continue
        const [lx, ly] = g.last
        ds.setPts(entries, (p) => [p[0] + mx - lx, p[1] + my - ly]) // perangkat/pintu ikut, relatif terhadap posisi terakhir
        g.last = [mx, my]
        break
      }
      setGuides([...s.guides, ...sp.guides])
      useEditor.getState().setSnapLabel(deltaLabel(g.last[0], g.last[1], b.minY))
    })
    else onFrame(() => {
      const s = cableSnap(raw, [g.path[g.at], g.path[g.at + 1]], zoom)
      useEditor.setState({ guides: s.guides, snapLabel: s.label })
      const via = g.path.slice(1, -1)
      const pt = s.label ? s.p : gridPt(raw)
      if (g.idx === null) { g.idx = g.at; via.splice(g.at, 0, pt) } else via[g.idx] = pt
      ds.updateLink(g.id, { via, route: 'straight' })
    })
  }
  useEffect(() => {
    // Jarak diketik saat menyeret: geser tepat sejauh itu dari posisi awal, tanpa snap
    const typed = (g: Grab, text: string) => {
      const st = useEditor.getState(), ds = useDataStore.getState()
      const mv = parseMove(text, angleDeg(g.start, g.cur))
      if (!mv) return st.setNotice('Jarak tidak valid')
      const m = mPerDeg(g.start[1]), dx = mv.dx / m.x, dy = mv.dy / m.y
      if (g.kind === 'dev') {
        if (!ds.moveDevices(g.ids.map((id) => [id, [g.orig[id][0] + dx, g.orig[id][1] + dy]] as [string, Pt]))) st.setNotice('Perangkat tidak bisa keluar dari denah gedung')
      } else if (g.kind === 'room') {
        const entries = g.ids.map((i) => [i, g.orig[i].map((p) => [p[0] + dx, p[1] + dy] as Pt)] as [string, Pt[]])
        if (!ds.canPlace(entries)) return st.setNotice('Di luar denah gedung')
        const [lx, ly] = g.last
        ds.setPts(entries, (p) => [p[0] + dx - lx, p[1] + dy - ly])
      }
    }
    // Akhiri seretan. Lepas/Enter/blur = simpan (jarak ketikan dipakai bila ada); Esc = batal lewat undo langkah seretan.
    const end = (cancel: boolean) => {
      const g = grab.current
      if (!g) return
      flushFrame()
      const st = useEditor.getState(), text = st.numInput
      if (!cancel && g.moved && text && (g.kind === 'dev' || g.kind === 'room')) typed(g, text)
      grab.current = null
      mapRef.current?.getMap().dragPan.enable()
      // 3D menulis hanya saat lepas: batal = buang pratinjau, tumpukan undo tidak berubah
      if (g.kind === 'dev3d') drag3dEnd(g, cancel, { layer: twin3dRef.current?.layer, ds: useDataStore.getState(), setNotice: st.setNotice, setLevel: useMapStore.getState().setLevel })
      endDragUndo(cancel)
      if (text) st.setNumInput('')
      if (g.moved) { markDragEnd(); setGuides([]); setSnap('', null) }
      // Kartu sorot masih berjangkar di posisi lama: tutup, muncul lagi di posisi baru saat kursor bergerak
      if (g.moved && g.kind === 'dev3d') { hoverDev.current = null; setHover3dDev(null); twin3dRef.current?.layer.setHoverId(null); labels3dRef.current?.layer.setCard(null) }
    }
    const up = () => end(false)
    const vis = () => { if (document.hidden) end(false) }
    const key = (e: KeyboardEvent) => {
      const g = grab.current
      if (!g?.moved) return
      const st = useEditor.getState()
      if (e.key === 'Escape') { e.stopImmediatePropagation(); end(true); return } // jangan ikut membatalkan pilihan
      // Ketik jarak: angka tidak boleh sampai ke pintasan alat (1–4 = perangkat) selama menyeret
      const ch = /^[0-9.,xXaA-]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey
      if (!ch && !((e.key === 'Backspace' || e.key === 'Enter') && st.numInput)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (g.kind !== 'dev' && g.kind !== 'room') return
      if (e.key === 'Enter') end(false)
      else st.setNumInput(e.key === 'Backspace' ? st.numInput.slice(0, -1) : st.numInput + e.key.toLowerCase())
    }
    window.addEventListener('mouseup', up)
    window.addEventListener('touchend', up)
    window.addEventListener('touchcancel', up)
    window.addEventListener('blur', up)
    document.addEventListener('visibilitychange', vis)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('mouseup', up); window.removeEventListener('touchend', up); window.removeEventListener('touchcancel', up); window.removeEventListener('blur', up)
      document.removeEventListener('visibilitychange', vis)
      window.removeEventListener('keydown', key, true)
      endDragUndo()
    }
  }, [setGuides, setSnap])

  const lastPresence = useRef(0)
  const lastView = useRef(0)
  const hoverDev = useRef<string | null>(null)
  useEffect(() => {
    if (!show3d || twin.rulerActive) {
      if (hoverDev.current || hover3dDev || hover3d) {
        hoverDev.current = null
        setHover3dDev(null)
        setHover3d(false)
        twin3dRef.current?.layer.setHoverId(null)
        labels3dRef.current?.layer.setCard(null)
      }
    }
  }, [show3d, twin.rulerActive]) // eslint-disable-line react-hooks/exhaustive-deps
  const onMouseMove = (e: MapLayerMouseEvent) => {
    if (grab.current) { dragGrab(e); return }
    usePointer.setState({ p: [e.lngLat.lng, e.lngLat.lat] })
    if (editing && Date.now() - lastPresence.current > 80) { lastPresence.current = Date.now(); setPresence({ cursor: [e.lngLat.lng, e.lngLat.lat] }) }
    const feats = ((!show3d && editing && tool === 'select') || (show3d && !twin.rulerActive)) ? hits(e) : []
    if (!show3d && editing && tool === 'select') {
      const h = resolvePick({ ...pickCtx, show3d: false, feats, twin: null, cable: () => null, purpose: 'hover' })
      setHover(h.kind === 'device' || h.kind === 'room' ? h.id : null)
      const ptr = h.kind === 'cable' || h.kind === 'door'
      if (ptr !== hoverPtr) setHoverPtr(ptr)
    } else {
      if (hover) setHover(null)
      if (hoverPtr) setHoverPtr(false)
    }
    if (show3d && !twin.rulerActive) {
      const h3 = resolvePick({
        ...pickCtx,
        show3d: true,
        feats,
        showLinks,
        twin: twin3dRef.current?.layer.pick(e.point) ?? null,
        cable: (fl) => pickCable(e.point, fl),
        purpose: 'hover',
        far: e.target.getZoom() < FLOOR_ZOOM,
      })
      const hd = h3.kind === 'device' ? h3.id : undefined
      if (hd !== hoverDev.current) {
        hoverDev.current = hd ?? null
        setHover3dDev(hd ?? null)
        twin3dRef.current?.layer.setHoverId(hd ?? null)
        const d = hd && hd !== selectedId ? dev3dItems.find((x) => x.id === hd) : undefined
        const p = d ? devices.features.find((f) => f.properties.id === d.id)?.properties ?? null : null
        const st = d && p ? deviceTelemetryStatus(p, live, telemetry) : 'none'
        labels3dRef.current?.layer.setCard(d && p ? { id: d.id, pt: d.at, z0: d.cube.z0, off: Math.min(floorH(d.building, d.level) * 0.78, 2.75), name: p.name, type: TYPE_NAME[p.type] ?? p.type, status: st === 'up' ? 'up' : st === 'warn' ? 'warn' : st === 'down' ? 'down' : 'none', ip: p.ip, floor: floorLabel(buildings, p, true) } : null)
      }
      const hit = h3.kind === 'device' || h3.kind === 'cable'
      if (hit !== hover3d) setHover3d(hit)
    } else {
      if (hover3d) setHover3d(false)
      if (hoverDev.current) {
        hoverDev.current = null
        setHover3dDev(null)
        twin3dRef.current?.layer.setHoverId(null)
        labels3dRef.current?.layer.setCard(null)
      }
    }
    if (linking) return linkFrom ? setCursor([e.lngLat.lng, e.lngLat.lat]) : undefined
    if (!drawing && !(editing && tool === 'door')) return
    const a = aim(e)
    setCursor(a.p)
    setGuides(a.guides)
    setSnap(a.label, a.mark)
  }

  // Zoom ke pilihan (tombol/tekan F); tanpa pilihan: ke denah gedung aktif
  useEffect(() => {
    if (!fit) return
    const pts: Pt[] = editing && selectedIds.length
      ? [...rooms.features.filter((f) => selectedIds.includes(f.properties.id)).flatMap((f) => open(f.geometry.coordinates[0])), ...devices.features.filter((f) => selectedIds.includes(f.properties.id)).map((f) => f.geometry.coordinates as Pt)]
      : (building.outline as Pt[])
    const b = bbox(pts.length ? pts : (building.outline as Pt[]))
    mapRef.current?.fitBounds([[b.minX, b.minY], [b.maxX, b.maxY]], { padding: 140, maxZoom: 21, duration: 600 })
  }, [fit]) // eslint-disable-line react-hooks/exhaustive-deps

  // Pratinjau gambar: garis dari titik-titik yang sudah diklik sampai posisi mouse, ukuran langsung, garis bantu, penanda snap
  const draftData = useMemo<GeoJSON.FeatureCollection>(() => {
    const line = tool === 'ruler' ? (draft.length >= 2 ? draft : cursor ? [...draft, cursor] : []) : tool === 'rect' || tool === 'brect' || tool === 'stair' || tool === 'void' ? (draft[0] && cursor ? [...rectRing(draft[0], cursor), rectRing(draft[0], cursor)[0]] : []) : [...draft, ...(cursor ? [cursor] : [])]
    const dim = (p: Pt, text: string) => ({ type: 'Feature' as const, properties: { k: 'dim', text }, geometry: { type: 'Point' as const, coordinates: p } })
    const dims = []
    if (drawing && draft.length) {
      const last = draft[draft.length - 1]
      if (tool === 'ruler' && draft.length >= 2) dims.push(dim(draft[1], `${unit(distM(draft[0], draft[1]), 'm', 2)}`))
      else if (cursor && (tool === 'rect' || tool === 'brect' || tool === 'stair' || tool === 'void')) dims.push(dim(cursor, `${num(distM(draft[0], [cursor[0], draft[0][1]]), 2)} × ${unit(distM(draft[0], [draft[0][0], cursor[1]]), 'm', 2)}`))
      else if (cursor) dims.push(dim(cursor, `${unit(distM(last, cursor), 'm', 2)}  ∠${num(((angleDeg(last, cursor) + 360) % 360), 0)}°`))
    }
    // Pisau: bagian hasil potongan ditinting selang-seling dengan luasnya
    const cuts = tool === 'split' && draft.length === 1 && cursor
      ? splitPreview(rooms.features.filter((f) => f.properties.building === building.id && f.properties.level === level), draft[0], cursor, selectedIds).flatMap((r, i) => [
        { type: 'Feature' as const, properties: { k: 'cut', alt: i % 2 }, geometry: { type: 'Polygon' as const, coordinates: [close(r)] } },
        { type: 'Feature' as const, properties: { k: 'cut-lbl', text: unit(areaM2(r), 'm', 1) + '²' }, geometry: { type: 'Point' as const, coordinates: center(r) } },
      ])
      : []
    // Ukuran ruangan/gedung terpilih
    if (editing && tool === 'select') {
      const pts: Pt[] = bmode ? (shape === 'floor' ? floorShape(building, level).outline : building.outline as Pt[]) : selectedIds.length === 1 ? (rooms.features.find((f) => f.properties.id === selectedIds[0]) ? open(rooms.features.find((f) => f.properties.id === selectedIds[0])!.geometry.coordinates[0]) : []) : []
      if (pts.length) {
        const b = bbox(pts), sz = sizeM(pts)
        dims.push(dim([(b.minX + b.maxX) / 2, b.maxY], `${unit(sz.w, 'm', 2)}`), dim([b.maxX, (b.minY + b.maxY) / 2], `${unit(sz.h, 'm', 2)}`))
      }
    }
    return {
      type: 'FeatureCollection',
      features: [
        ...(line.length > 1 ? [{ type: 'Feature' as const, properties: { k: 'draft' }, geometry: { type: 'LineString' as const, coordinates: line } }] : []),
        ...(linking && linkFrom && cursor && devices.features.find((f) => f.properties.id === linkFrom) ? [{ type: 'Feature' as const, properties: { k: 'draft' }, geometry: { type: 'LineString' as const, coordinates: [devices.features.find((f) => f.properties.id === linkFrom)!.geometry.coordinates, cursor] } }] : []),
        ...draft.map((p) => ({ type: 'Feature' as const, properties: { k: 'pt' }, geometry: { type: 'Point' as const, coordinates: p } })),
        ...guideFeatures(guides),
        ...(snapMark ? [{ type: 'Feature' as const, properties: { k: 'snap' }, geometry: { type: 'Point' as const, coordinates: snapMark } }] : []),
        ...cuts,
        ...dims,
      ],
    }
  }, [tool, draft, cursor, guides, linking, linkFrom, devices, snapMark, drawing, editing, bmode, shape, selectedIds, rooms, building, level])

  // Mode fokus: peta dasar disembunyikan; kanvas gambar = grid per meter (titik nol di pojok kiri-bawah gedung) + penggaris
  const focusData = useMemo(() => {
    if (!focusOn) return null
    const o = building.outline as Pt[], b = bbox(o), k = mPerDeg((b.minY + b.maxY) / 2)
    const wM = (b.maxX - b.minX) * k.x, hM = (b.maxY - b.minY) * k.y
    const step = Math.max(wM, hM) > 80 ? 5 : 1, margin = 25
    const lines: GeoJSON.Feature[] = []
    const add = (coords: Pt[], major: boolean) => lines.push({ type: 'Feature', properties: { major }, geometry: { type: 'LineString', coordinates: coords } })
    for (let x = Math.ceil(-margin / step) * step; x <= wM + margin; x += step) add([[b.minX + x / k.x, b.minY - margin / k.y], [b.minX + x / k.x, b.minY + (hM + margin) / k.y]], Math.abs(x % (step * 5)) < 1e-9)
    for (let y = Math.ceil(-margin / step) * step; y <= hM + margin; y += step) add([[b.minX - margin / k.x, b.minY + y / k.y], [b.minX + (wM + margin) / k.x, b.minY + y / k.y]], Math.abs(y % (step * 5)) < 1e-9)
    const big = 0.05
    const mask: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[b.minX - big, b.minY - big], [b.maxX + big, b.minY - big], [b.maxX + big, b.maxY + big], [b.minX - big, b.maxY + big], [b.minX - big, b.minY - big]], close(o)] } }, ...(building.holes ?? []).map((h) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [close(h)] } }))] }
    return { mask, grid: { type: 'FeatureCollection', features: lines } as GeoJSON.FeatureCollection }
  }, [focusOn, building])

  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!m) return
    const bg = baseStyle.layers.find((l) => l.type === 'background')
    const apply = () => {
      ensureMapImages(m, pal)
      if (bg && m.getLayer(bg.id)) m.setPaintProperty(bg.id, 'background-color', focusOn ? pal.focusGround : ((bg.paint as Record<string, string> | undefined)?.['background-color'] ?? pal.ground))
      if (focusOn) { const b = bbox(building.outline as Pt[]); m.fitBounds([[b.minX, b.minY], [b.maxX, b.maxY]], { padding: { top: 70, left: 90, right: 70, bottom: 80 }, bearing: 0, pitch: 0, maxZoom: 21, duration: 600 }) }
    }
    if (m.isStyleLoaded()) apply(); else m.once('idle', apply)
    return () => { m.off('idle', apply) }
  }, [focusOn, baseStyle, dark]) // eslint-disable-line react-hooks/exhaustive-deps
  // Visibilitas peta dasar: satu penulis untuk fokus dan 3D (K8). Tema baru memuat ulang style, jadi efek ikut jalan lagi.
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!m || !mapLoaded) return
    const apply = () => baseStyle.layers.forEach((l) => { if (l.type !== 'background' && m.getLayer(l.id)) m.setLayoutProperty(l.id, 'visibility', basemapLayerHidden(l.id, { focus: focusOn, show3d }) ? 'none' : 'visible') })
    if (m.isStyleLoaded()) apply(); else m.once('idle', apply)
    return () => { m.off('idle', apply) }
  }, [focusOn, show3d, baseStyle, dark, mapLoaded]) // eslint-disable-line react-hooks/exhaustive-deps


  // Saat edit, panel Properti menutupi kanan peta: kontrol peta pindah ke kiri panel
  const ctlRight = editing && padRight ? { right: ctlInset ?? padRight } : undefined
  // Edit ponsel: bilah atas + dok editor menutupi pojok kanan atas, kontrol peta jadi satu baris kiri di bawah dok (gaya mobileEdit menggantikan top/right inline, dulu lewat !important)
  const ctlAt = (offset: number) => (mobileEdit ? undefined : ctlRight && ctlTop !== undefined ? { ...ctlRight, top: ctlTop + offset } : ctlRight)
  const hosted = !!ctlHost && !mobileEdit
  const goHome = () => { camOnce.current = false; if (useFollow.getState().id !== null) follow(null); if (!editing && buildingId) { skipFly.current = true; setBuilding('') } mapRef.current?.flyTo({ ...HOME, duration: 1200 }) }
  const goNorth = () => { camOnce.current = false; if (useFollow.getState().id !== null) follow(null); mapRef.current?.easeTo({ bearing: 0, pitch: show3d ? PITCH_3D : 0, duration: 500 }) }
  const toggle3d = () => { set3d((v) => !v); setCablePopup(null); setHover(null); setHoverPtr(false); setHover3d(false); setHover3dDev(null); hoverDev.current = null; labels3dRef.current?.layer.setCard(null); twin.setTraceSel(null) }
  const solo = { className: cn('nm-material nm-float-hover', FLOAT_PILL, CTL_BTN, 'text-body font-emphasis') }
  // Mode lihat desktop: kontrol kamera di kanan bawah (kompas, 2D/3D, tumpukan zoom) dan legenda di kiri bawah.
  // Mode edit desktop: rail tepi kanan (Home, Kompas, 3D, pemilih lantai vertikal) di kanan kartu Properti.
  const viewDesk = !editing && !hosted && !mobileEdit
  const edDeskRail = editing && !hosted && !mobileEdit
  const zoomBy = (d: 1 | -1) => {
    const m = mapRef.current
    if (!m) return
    camOnce.current = false
    if (useFollow.getState().id !== null) follow(null)
    if (d > 0) m.zoomIn({ duration: 250 })
    else {
      if (!editing && buildingId && m.getZoom() - 1 < AUTO_OVERVIEW_ZOOM) { skipFly.current = true; setBuilding('') }
      m.zoomOut({ duration: 250 })
    }
  }
  return (
    <>
    {!preview && !chromeHidden && hosted && createPortal(
      <div role="group" aria-label="Kontrol kamera" className="flex flex-col items-end gap-2">
        {/* native: tombol bulat kontrol peta, masing-masing 44 px dan terpisah (jarak 8) */}
        <button type="button" aria-label="Kembali ke kampus Polines" title="Kembali ke kampus" {...solo} onClick={goHome}>
          <House aria-hidden="true" size={20} className="shrink-0" />
        </button>
        <button type="button" aria-label="Putar peta ke utara" title="Putar ke utara" {...solo} onClick={goNorth}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" style={{ transform: `rotate(${-bearing}deg)`, transition: 'transform 0.1s' }}>
            <path d="M12 3 15 12H9Z" fill={pal.sig.down} />
            <path d="M12 21 9 12h6Z" fill="currentColor" opacity="0.35" />
          </svg>
        </button>
        {can3d && (
          <button type="button" aria-pressed={is3d} aria-label="Tampilan gedung 3D" title={is3d ? 'Tampilan 2D' : 'Tampilan gedung 3D'} className={cn(CTL_BTN, 'text-body font-emphasis', is3d ? 'rounded-pill border border-line shadow-popover bg-surface hover:bg-surface-subtle text-interactive' : cn('nm-material nm-float-hover', FLOAT_PILL))} onClick={toggle3d}>
            {is3d ? '2D' : '3D'}
          </button>
        )}
      </div>,
      ctlHost!,
    )}
    {!preview && !chromeHidden && <>
    {viewDesk && (
      <div className="pointer-events-none absolute top-4 right-4 bottom-12 z-6 flex flex-col items-center justify-end gap-2" style={toastH && !preview ? { bottom: Math.max(48, toastH + 36) } : undefined}>
        {floorRail}
        {/* Kompas selalu tampil agar tidak menyebabkan layout shift saat peta diputar */}
        {/* native: tombol kontrol peta (ukuran 40 dan permukaan sendiri), bukan tombol aksi form */}
        <button type="button" aria-label="Putar peta ke utara" title="Putar ke utara" className={cn(STACK_BTN_BASE, 'pointer-events-auto shrink-0 size-10 coarse:size-11 rounded-panel border border-line bg-surface text-fg shadow-popover hover:bg-surface-subtle active:bg-surface-active')} onClick={goNorth}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" style={{ transform: `rotate(${-bearing}deg)`, transition: 'transform 0.1s' }}>
            <path d="M12 3 15 12H9Z" fill={pal.sig.down} />
            <path d="M12 21 9 12h6Z" fill="currentColor" opacity="0.35" />
          </svg>
        </button>
        {/* Mode 2D/3D: tumpukan vertikal rata kanan sejajar dengan kontrol zoom dan rail lantai (lebar sama w-10) */}
        {can3d && (
          <div role="group" aria-label="Mode tampilan peta" className="pointer-events-auto flex w-10 shrink-0 flex-col overflow-hidden rounded-panel border border-line bg-surface shadow-popover">
            <button type="button" aria-pressed={!is3d} aria-label="Tampilan 2D" title="Tampilan 2D" className={cn(STACK_BTN_BASE, 'h-9 w-full coarse:h-11 text-caption font-emphasis', !is3d ? 'bg-action text-on-action hover:bg-action-hover' : 'bg-transparent text-fg-muted hover:bg-surface-subtle hover:text-fg active:bg-surface-active')} onClick={() => { if (is3d) toggle3d() }}>2D</button>
            <button type="button" aria-pressed={is3d} aria-label="Tampilan gedung 3D" title="Tampilan gedung 3D" className={cn(STACK_BTN_BASE, 'h-9 w-full coarse:h-11 border-t border-line text-caption font-emphasis', is3d ? 'bg-action text-on-action hover:bg-action-hover' : 'bg-transparent text-fg-muted hover:bg-surface-subtle hover:text-fg active:bg-surface-active')} onClick={() => { if (!is3d) toggle3d() }}>3D</button>
          </div>
        )}
        {/* Tumpukan kamera: perbesar, perkecil, pusatkan; lebar w-10, sel tinggi 36, garis rambut antar sel */}
        <div role="group" aria-label="Kontrol kamera" className="pointer-events-auto flex w-10 shrink-0 flex-col overflow-hidden rounded-panel border border-line bg-surface shadow-popover">
          <button type="button" aria-label="Perbesar" title="Perbesar" className={cn(STACK_BTN, 'h-9 w-full coarse:h-11')} onClick={() => zoomBy(1)}>
            <Plus aria-hidden="true" size={16} className="shrink-0" />
          </button>
          <button type="button" aria-label="Perkecil" title="Perkecil" className={cn(STACK_BTN, 'h-9 w-full coarse:h-11 border-t border-line')} onClick={() => zoomBy(-1)}>
            <Minus aria-hidden="true" size={16} className="shrink-0" />
          </button>
          <button type="button" aria-label="Kembali ke kampus Polines" title="Pusatkan ke kampus" className={cn(STACK_BTN, 'h-9 w-full coarse:h-11 border-t border-line')} onClick={goHome}>
            <Crosshair aria-hidden="true" size={16} className="shrink-0" />
          </button>
        </div>
      </div>
    )}
    {viewDesk && (
      // Legenda status ada di TwinLegendDock (kiri bawah); skala di sisi kanan supaya tidak menumpuk
      <div className="pointer-events-none absolute right-17 bottom-4 z-2">
        {mapLoaded && <MapScale mapRef={mapRef} />}
      </div>
    )}
    {/* Mode edit desktop: satu kolom tepi kanan (Home + Kompas, 3D, rail lantai vertikal) di kanan popup Properti */}
    {edDeskRail && (
      <div className={cn('pointer-events-none absolute right-4 bottom-12 z-6 flex flex-col items-center gap-2', focusOn ? 'top-9' : 'top-4')}>
        <div role="group" aria-label="Kontrol kamera" className="pointer-events-auto flex w-10 shrink-0 flex-col overflow-hidden rounded-panel border border-line bg-surface shadow-popover">
          {/* native: tombol kontrol peta (ukuran 40 dan permukaan sendiri), bukan tombol aksi form */}
          <button type="button" aria-label="Kembali ke kampus Polines" title="Kembali ke kampus" className={cn(STACK_BTN, 'h-9 w-full coarse:h-11')} onClick={goHome}>
            <House aria-hidden="true" size={18} className="shrink-0" />
          </button>
          <button type="button" aria-label="Putar peta ke utara" title="Putar ke utara" className={cn(STACK_BTN, 'h-9 w-full coarse:h-11 border-t border-line')} onClick={goNorth}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" style={{ transform: `rotate(${-bearing}deg)`, transition: 'transform 0.1s' }}>
              <path d="M12 3 15 12H9Z" fill={pal.sig.down} />
              <path d="M12 21 9 12h6Z" fill="currentColor" opacity="0.35" />
            </svg>
          </button>
        </div>
        {can3d && (
          <button
            type="button"
            aria-pressed={is3d}
            aria-label="Tampilan gedung 3D"
            title={is3d ? 'Tampilan 2D' : 'Tampilan gedung 3D'}
            className={cn(
              STACK_BTN_BASE,
              'pointer-events-auto shrink-0 size-10 coarse:size-11 rounded-panel border border-line shadow-popover text-caption font-emphasis',
              is3d ? 'bg-action text-on-action hover:bg-action-hover' : 'bg-surface text-fg hover:bg-surface-subtle active:bg-surface-active',
            )}
            onClick={toggle3d}
          >
            {is3d ? '2D' : '3D'}
          </button>
        )}
        {floorRail}
      </div>
    )}
    {/* Kontrol kamera mode edit ponsel: rail vertikal rapi di kanan di bawah pil Snap/Grid, menyisakan kiri atas lega */}
    {!hosted && !viewDesk && !edDeskRail && mobileEdit && (
      <div className="pointer-events-none absolute top-17 right-3 z-2 flex flex-col items-end gap-2">
        <div role="group" aria-label="Kontrol kamera" className={cn('nm-material', FLOAT, 'pointer-events-auto flex flex-col items-center overflow-hidden p-0')}>
          {/* native: tombol bulat kontrol peta (ukuran dan permukaan sendiri), bukan tombol aksi form */}
          <button type="button" aria-label="Kembali ke kampus Polines" title="Kembali ke kampus" className="grid place-items-center p-0 border-0 cursor-pointer w-10 h-10 text-fg bg-transparent transition-colors duration-fast ease-out coarse:w-11 coarse:h-11 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-interactive focus-visible:-outline-offset-3" onClick={goHome}>
            <House aria-hidden="true" size={20} className="shrink-0" />
          </button>
          <span aria-hidden="true" className="mx-2 h-px self-stretch bg-line" />
          <button type="button" aria-label="Putar peta ke utara" title="Putar ke utara" className="grid place-items-center p-0 border-0 cursor-pointer w-10 h-10 text-fg bg-transparent transition-colors duration-fast ease-out coarse:w-11 coarse:h-11 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-interactive focus-visible:-outline-offset-3" onClick={goNorth}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" style={{ transform: `rotate(${-bearing}deg)`, transition: 'transform 0.1s' }}>
              <path d="M12 3 15 12H9Z" fill={pal.sig.down} />
              <path d="M12 21 9 12h6Z" fill="currentColor" opacity="0.35" />
            </svg>
          </button>
        </div>
        {can3d && (
          /* native: sakelar bulat 2D/3D, satu keluarga dengan grup kontrol kamera */
          <button type="button" aria-pressed={is3d} aria-label="Tampilan gedung 3D" title={is3d ? 'Tampilan 2D' : 'Tampilan gedung 3D'} className={cn(CTL_BTN, 'pointer-events-auto text-body font-emphasis', is3d ? 'rounded-pill border border-line shadow-popover bg-surface hover:bg-surface-subtle text-interactive' : cn('nm-material nm-float-hover', FLOAT_PILL))} onClick={toggle3d}>
            {is3d ? '2D' : '3D'}
          </button>
        )}
      </div>
    )}
    {!hosted && !viewDesk && !edDeskRail && !mobileEdit && <div role="group" aria-label="Kontrol kamera" style={ctlAt(0)} className={cn('nm-material', FLOAT, 'absolute z-2 flex flex-col items-center overflow-hidden p-0 right-3 phone:right-4', focusOn ? 'top-9 phone:top-auto' : 'top-3 phone:top-auto', can3d ? 'phone:bottom-17' : 'phone:bottom-4')}>
      {/* native: tombol bulat kontrol peta (ukuran dan permukaan sendiri), bukan tombol aksi form */}
      <button type="button" aria-label="Kembali ke kampus Polines" title="Kembali ke kampus" className="grid place-items-center p-0 border-0 cursor-pointer w-10 h-10 text-fg bg-transparent transition-colors duration-fast ease-out coarse:w-11 coarse:h-11 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-interactive focus-visible:-outline-offset-3" onClick={goHome}>
        <House aria-hidden="true" size={20} className="shrink-0" />
      </button>
      <span aria-hidden="true" className="mx-2 h-px self-stretch bg-line" />
      <button type="button" aria-label="Putar peta ke utara" title="Putar ke utara" className="grid place-items-center p-0 border-0 cursor-pointer w-10 h-10 text-fg bg-transparent transition-colors duration-fast ease-out coarse:w-11 coarse:h-11 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-interactive focus-visible:-outline-offset-3" onClick={goNorth}>
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" style={{ transform: `rotate(${-bearing}deg)`, transition: 'transform 0.1s' }}>
          <path d="M12 3 15 12H9Z" fill={pal.sig.down} />
          <path d="M12 21 9 12h6Z" fill="currentColor" opacity="0.35" />
        </svg>
      </button>
    </div>}
    {can3d && !hosted && !viewDesk && !edDeskRail && !mobileEdit && (
      <span style={ctlAt(92)} className={cn('absolute z-2 right-3 phone:right-4 phone:bottom-4', focusOn ? 'top-32 phone:top-auto' : 'top-26 phone:top-auto')}>
        {/* native: sakelar bulat 2D/3D, satu keluarga dengan grup kontrol kamera */}
        <button type="button" aria-pressed={is3d} aria-label="Tampilan gedung 3D" title={is3d ? 'Tampilan 2D' : 'Tampilan gedung 3D'} className={cn(CTL_BTN, 'text-body font-emphasis', is3d ? 'rounded-pill border border-line shadow-popover bg-surface hover:bg-surface-subtle text-interactive' : cn('nm-material nm-float-hover', FLOAT_PILL))} onClick={toggle3d}>
          {is3d ? '2D' : '3D'}
        </button>
      </span>
    )}
    {show3d && <Twin3dControls className={viewDesk ? 'bottom-24' : 'top-26 right-16'} style={viewDesk ? besideSide : edDeskRail ? { right: 68, translate: `${68 - (ctlInset ?? 68)}px`, transition: glide((ctlInset ?? 68) > 68, 'translate'), top: focusOn ? 124 : 104 } : ctlRight && { right: ctlRight.right + 52, ...(ctlTop !== undefined && { top: ctlTop + 92 }) }} mobileOffsetTop={editing} mode={twin.mode} onMode={twin.setMode} explode={twin.explode} onExplode={(k) => twin.setExplode(k, false)} bookmarks={twin.bookmarks} onSave={twin.saveBookmark} onGo={twin.gotoBookmark} onRemove={twin.removeBookmark} onCapture={twin.captureView} orbiting={twin.orbiting} onOrbit={twin.toggleOrbit} section={twin.section} onSection={twin.setSection} onResetSection={twin.resetSection} rulerActive={twin.rulerActive} onRuler={twin.toggleRuler} tourActive={twin.tour.active} traceSel={twin.traceSel} incidentCount={incidentStops.length} onTour={twin.toggleTour} />}
    {!preview && show3d && twin.hasPrevCam && !twin.tour.active && (
      // native: pil padat melayang di atas peta, bukan tombol aksi form
      <button
        type="button"
        onClick={twin.returnCamera}
        style={editing ? { left: padLeft + 16 } : besideSide}
        className={cn('nm-material nm-float-hover', FLOAT_PILL, 'absolute z-6 inline-flex h-9 cursor-pointer items-center gap-2 px-3 coarse:min-h-11 text-caption font-emphasis focus-visible:outline-2 focus-visible:outline-interactive', viewDesk ? 'wide:bottom-26' : 'wide:bottom-4', editing ? 'phone:top-28' : 'phone:top-16')}
        title="Kembali ke sudut kamera sebelumnya"
      >
        <ArrowLeft aria-hidden="true" size={16} className="shrink-0" />
        <span>Kembali sudut</span>
      </button>
    )}
    {!preview && show3d && twin.tour.active && (() => {
      const stop = twin.tour.stops[twin.tour.index]
      if (!stop) return null
      return (
        <div
          role="region"
          aria-label="Tur insiden 3D"
          className={cn('nm-material', FLOAT_PILL, 'absolute z-8 flex items-center gap-2 px-3 py-2 text-caption bottom-3 phone:bottom-4 left-1/2 phone:left-4 phone:right-17 -translate-x-1/2 phone:translate-x-0')}
          style={{ maxWidth: 'calc(100% - 1.5rem)' }}
        >
          <span aria-hidden="true" className={cn('h-2.5 w-2.5 shrink-0 rounded-pill', stop.status === 'down' ? 'bg-status-danger' : 'bg-status-warn')} />
          <span className="shrink-0 text-fg-muted tabular-nums text-caption">{twin.tour.index + 1}/{twin.tour.stops.length}</span>
          <span className="min-w-0 flex-1 truncate font-emphasis">{stop.name} <span className="font-body text-fg-muted">{stop.buildingName}, {stop.floorName}</span></span>
          <div className="flex shrink-0 items-center gap-1">
            <IconButton label="Insiden sebelumnya" variant="ghost" size="sm" onClick={twin.tourPrev} icon={<ArrowLeft aria-hidden="true" size={16} />} />
            <IconButton label={twin.tour.paused ? 'Lanjutkan tur' : 'Jeda tur'} variant="ghost" size="sm" onClick={twin.tourTogglePause} icon={twin.tour.paused ? <Play aria-hidden="true" size={16} /> : <Pause aria-hidden="true" size={16} />} />
            <IconButton label="Insiden berikutnya" variant="ghost" size="sm" onClick={twin.tourNext} icon={<ArrowRight aria-hidden="true" size={16} />} />
            <IconButton label="Tutup tur insiden" variant="ghost" size="sm" onClick={twin.stopTour} icon={<X aria-hidden="true" size={16} />} />
          </div>
        </div>
      )
    })()}
    {editing && !overview && show3d && tool === 'select' && (() => {
      const fl = building.floors.find((f) => f.level === level)
      return (
        <div className={cn(EDIT_CHIP, 'pointer-events-none absolute z-2')} style={{ left: padLeft + 12, top: padLeft > 0 ? 12 : 56 }}>
          Mengedit: {building.name}{fl ? `, ${fl.name.trim()}` : ''}
        </div>
      )
    })()}
    </>}
    {focusOn && <Ruler mapRef={mapRef} outline={building.outline as Pt[]} />}
    <Map
      ref={mapRef}
      id="netmap"
      attributionControl={{ compact: true }}
      initialViewState={{ padding: { left: padLeft, top: 0, right: padRight, bottom: 0 }, pitch: initialCamera?.pitch ?? (initialTwin?.is3d ? PITCH_3D : 0), bearing: initialCamera?.bearing ?? 0, ...(initialCamera ? { longitude: initialCamera.center[0], latitude: initialCamera.center[1], zoom: initialCamera.zoom ?? building.zoom } : overview ? { longitude: HOME.center[0], latitude: HOME.center[1], zoom: HOME.zoom } : { longitude: building.center[0], latitude: building.center[1], zoom: building.zoom }) }}
      mapStyle={baseStyle}
      minZoom={MIN_ZOOM}
      maxBounds={maxBounds}
      maxZoom={22}
      maxPitch={75}
      interactiveLayerIds={(editing ? (bmode && tool === 'select' ? ['bld-fill', 'bld-fill-near'] : [...(show3d || overview ? [] : ['issues-hit']), 'devices-hit', 'devices', 'riser-dot', 'doors-hit', 'links-hit', 'rooms-fill', 'bld-fill', 'bld-fill-near', ...(show3d ? ['bld-3d-mass'] : [])]) : (sim ? ['devices-hit', 'devices', 'links-hit'] : ['devices-hit', 'devices', 'riser-dot', 'bld-fill', 'bld-fill-near', ...(show3d ? ['bld-3d-mass', 'bld-3d-mass-sel'] : [])])).filter((id) => !editing || pickableLayer(id, lay))}
      boxZoom={false}
      // Panah menggeser pilihan di editor (editorShortcuts); tanpa ini peta ikut menggeser kamera tiap tekan dan render ulang seluruh basemap
      keyboard={!(editing && selectedIds.length > 0)}
      // Pratinjau di dalam halaman yang di-scroll: roda/1 jari menggulir halaman, Ctrl+roda/2 jari menggeser peta
      cooperativeGestures={preview}
      // Pratinjau sering dipasang-lepas (ganti perangkat, pindah halaman): instance WebGL disimpan dan dipakai ulang, bukan remove()+init shader tiap kali
      reuseMaps={preview}
      locale={preview ? GESTURE_ID : undefined}
      dragRotate={!focusOn}
      onLoad={(e) => { setMapLoaded(true); ensureMapImages(e.target, pal); if (PERF_ON) void attachPerfStats(e.target); setNearZoom(e.target.getZoom() >= FLOOR_ZOOM); foldAttribution(e.target.getContainer()); if (show3d) { try { e.target.setGlobalStateProperty(EXPLODE_STATE, explodeRef.current) } catch { /* abaikan */ } setCtxEpoch((n) => n + 1) } }}
      onStyleData={(e) => { if (!e.target.hasImage('dev-router')) ensureMapImages(e.target, pal) }}
      onClick={onClick}
      onMouseDown={onMouseDown}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onMouseMove={onMouseMove}
      onMouseOut={() => { if (hover) setHover(null); if (hoverPtr) setHoverPtr(false); if (hover3d) setHover3d(false); if (hoverDev.current) { hoverDev.current = null; setHover3dDev(null); twin3dRef.current?.layer.setHoverId(null); labels3dRef.current?.layer.setCard(null) } }}
      onMove={(e) => {
        view.center = [e.viewState.longitude, e.viewState.latitude]
        view.zoom = e.viewState.zoom
        const near = e.viewState.zoom >= FLOOR_ZOOM
        if (near !== nearZoom) setNearZoom(near)
        if (e.originalEvent && useFollow.getState().id !== null) follow(null) // geser/zoom manual = berhenti menonton
        if (editing && Date.now() - lastView.current > 100) { lastView.current = Date.now(); setPresence({ view: { c: view.center, z: e.viewState.zoom, b: e.viewState.bearing } }) }
        if (Math.round(e.viewState.bearing) !== Math.round(bearing)) setBearing(e.viewState.bearing)
        // Zoom out manual cukup jauh dari gedung terpilih = otomatis ke ringkasan (kecuali sedang edit)
        if (!editing && buildingId && e.originalEvent && e.viewState.zoom < AUTO_OVERVIEW_ZOOM) { skipFly.current = true; setBuilding('') }
      }}
      onDblClick={onDblClick}
      doubleClickZoom={!(drawing && (poly || tool === 'stair')) && !(overview && !editing)}
      cursor={planMove ? 'move' : drawing || placing || linking || (editing && tool === 'door') || (show3d && twin.rulerActive) ? 'crosshair' : (!show3d && editing && tool === 'select' && hover) || (show3d && editing && tool === 'select' && hover3dDev) ? 'grab' : (!show3d && editing && tool === 'select' && hoverPtr) || (show3d && hover3d) ? 'pointer' : undefined}
      style={{ width: '100%', height: '100%' }}
    >
      {focusData && (
        <>
          <Source id="focus-mask" type="geojson" data={focusData.mask}>
            <Layer id="focus-mask-fill" type="fill" beforeId="bld-fill" paint={{ 'fill-color': pal.focusMask, 'fill-opacity': 1 }} />
          </Source>
          <Source id="focus-grid" type="geojson" data={focusData.grid}>
            <Layer id="focus-grid-minor" type="line" beforeId="bld-fill" minzoom={18} filter={['==', ['get', 'major'], false]} paint={{ 'line-color': pal.grid.minor, 'line-width': 0.6, 'line-opacity': 0.7 }} />
            <Layer id="focus-grid-major" type="line" beforeId="bld-fill" filter={['==', ['get', 'major'], true]} paint={{ 'line-color': pal.grid.major, 'line-width': 1, 'line-opacity': 0.8 }} />
          </Source>
        </>
      )}
      <Source id="buildings" type="geojson" data={buildingsData}>
        <Layer id="bld-fill" type="fill" maxzoom={FLOOR_ZOOM} filter={focusOn ? ['==', ['get', 'sel'], true] : ['has', 'id']} paint={{ 'fill-color': ['case', ['to-boolean', ['get', 'color']], D(['to-color', ['get', 'color']]), ['match', ['get', 'health'], 'warn', pal.bld.fillWarn, 'down', pal.bld.fillDown, 'unknown', pal.bld.fillUnknown, pal.bld.fill]], 'fill-opacity': bldFillOpacityExpr(overview) }} />
        <Layer id="bld-fill-hatch" type="fill" maxzoom={FLOOR_ZOOM} filter={focusOn ? ['all', ['==', ['get', 'sel'], true], ['in', ['get', 'health'], ['literal', ['down', 'unknown']]]] : ['in', ['get', 'health'], ['literal', ['down', 'unknown']]]} paint={{ 'fill-pattern': ['match', ['get', 'health'], 'down', 'hatch-down', 'hatch-unknown'] }} />
      </Source>
      <Source id="void-base" type="geojson" data={buildingsData}>
        <Layer id="void-base-fill" type="fill" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={['==', ['get', 'sel'], true]} paint={{ 'fill-color': pal.room.voidBase, 'fill-opacity': 1 }} />
      </Source>
      <Source id="below" type="geojson" data={belowData}>
        <Layer id="below-fill" type="fill" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} paint={{ 'fill-color': ['case', ['to-boolean', ['get', 'color']], D(['to-color', ['get', 'color']]), ['match', ['get', 'kind'], 'corridor', pal.room.corridorFill, 'stair', pal.room.stairFill, pal.room.belowFill]], 'fill-opacity': 0.55 }} />
        <Layer id="below-line" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} paint={{ 'line-color': pal.room.corridorLine, 'line-width': 1, 'line-opacity': 0.5 }} />
      </Source>
      <Source id="floors" type="geojson" data={floorsData}>
        <Layer id="bld-fill-near" type="fill" minzoom={FLOOR_ZOOM} filter={focusOn ? ['==', ['get', 'sel'], true] : ['has', 'id']} paint={{ 'fill-color': ['case', ['to-boolean', ['get', 'color']], D(['to-color', ['get', 'color']]), ['match', ['get', 'health'], 'warn', pal.bld.fillWarn, 'down', pal.bld.fillDown, 'unknown', pal.bld.fillUnknown, pal.bld.fill]], 'fill-opacity': show3d ? 0 : bldFillOpacityExpr(overview) }} />
        <Layer id="bld-fill-near-hatch" type="fill" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={focusOn ? ['all', ['==', ['get', 'sel'], true], ['==', ['get', 'health'], 'down']] : ['==', ['get', 'health'], 'down']} paint={{ 'fill-pattern': 'hatch-down' }} />
        <Layer id="floor-fill" type="fill" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={['==', ['get', 'sel'], true]} paint={{ 'fill-color': ['case', ['to-boolean', ['get', 'floorColor']], D(['to-color', ['get', 'floorColor']]), pal.floor.fill], 'fill-opacity': 1 }} />
      </Source>
      <Source id="floor-shell" type="geojson" data={shellData}>
        <Layer id="shell-below-fill" type="fill" minzoom={FLOOR_ZOOM} filter={['==', ['get', 'k'], 'below']} layout={{ visibility: show3d ? 'none' : 'visible' }} paint={{ 'fill-color': pal.sig.select, 'fill-opacity': 0.08 }} />
        <Layer id="shell-below-line" type="line" minzoom={FLOOR_ZOOM} filter={['==', ['get', 'k'], 'below']} layout={{ visibility: show3d ? 'none' : 'visible' }} paint={{ 'line-color': pal.room.corridorLine, 'line-width': 1.2, 'line-dasharray': [1, 2], 'line-opacity': 0.8 }} />
        <Layer id="shell-line" type="line" minzoom={FLOOR_ZOOM} filter={['==', ['get', 'k'], 'shell']} layout={{ visibility: show3d ? 'none' : 'visible' }} paint={{ 'line-color': pal.bld.outline, 'line-width': 1.2, 'line-dasharray': [4, 3], 'line-opacity': 0.6 }} />
      </Source>
      <Source id="buildings-top" type="geojson" data={buildingsData} promoteId="id">
        <Layer id="bld-line" type="line" filter={show3d ? ['all', ['!', ['get', 'focus']], ['!=', ['get', 'health'], 'warn']] : focusOn ? ['all', ['==', ['get', 'sel'], true], ['any', ['get', 'focus'], ['!=', ['get', 'health'], 'warn']]] : ['any', ['get', 'focus'], ['!=', ['get', 'health'], 'warn']]} paint={{ 'line-color': ['case', ['get', 'focus'], pal.sig.select, ['match', ['get', 'health'], 'down', pal.bld.outlineDown, 'unknown', pal.bld.outlineUnknown, pal.bld.outline]], 'line-width': ['case', ['get', 'focus'], 3, ['==', ['get', 'health'], 'down'], 3, 1.25], 'line-opacity': ['case', ['boolean', ['get', 'siteDim'], false], 0.25, 1] }} />
        <Layer id="bld-line-warn" type="line" filter={focusOn ? ['all', ['==', ['get', 'sel'], true], ['!', ['get', 'focus']], ['==', ['get', 'health'], 'warn']] : ['all', ['!', ['get', 'focus']], ['==', ['get', 'health'], 'warn']]} paint={{ 'line-color': pal.bld.outlineWarn, 'line-width': 2, 'line-dasharray': [4, 2], 'line-opacity': ['case', ['boolean', ['get', 'siteDim'], false], 0.25, 1] }} />
      </Source>
      <Source id="bld-centroids" type="geojson" data={downCentroids}>
      </Source>

      <Source id="rooms" type="geojson" data={roomsData} promoteId="id">
        <Layer id="rooms-fill" type="fill" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={here}
          paint={{ 'fill-color': ['case', ['to-boolean', ['get', 'color']], D(['to-color', ['get', 'color']]), ['match', ['get', 'kind'], 'corridor', pal.room.corridorFill, 'void', pal.room.voidFill, 'stair', pal.room.stairFill, pal.room.roomFill]], 'fill-opacity': ['case', ['==', ['get', 'kind'], 'void'], 0.12, ['has', 'ghostOf'], 0.55, 0.92] }} />
        <Layer id="rooms-line" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={here} paint={{ 'line-color': ['match', ['get', 'kind'], 'corridor', pal.room.corridorLine, 'stair', pal.room.stairLine, 'void', pal.room.voidHatch, pal.room.roomLine], 'line-width': 1.2 }} />
        <Layer id="rooms-lock" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={['all', here, ['==', ['get', 'locked'], true]]} paint={{ 'line-color': pal.room.lock, 'line-width': 2.5, 'line-dasharray': [1, 1] }} />
        <Layer id="rooms-hover" type="line" minzoom={FLOOR_ZOOM} filter={ids(!show3d && editing && tool === 'select' && hover ? [hover] : [])} paint={{ 'line-color': pal.sig.select, 'line-width': 2, 'line-opacity': 0.7 }} />
        <Layer id="rooms-off" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={ids(offline)} paint={{ 'line-color': pal.room.roomLine, 'line-width': 2.5, 'line-dasharray': [2, 2] }} />
        <Layer id="rooms-rej" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={ids(rejected)} paint={{ 'line-color': pal.sig.down, 'line-width': 3 }} />
        <Layer id="rooms-sel" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={ids(editing ? selectedIds : [])} paint={{ 'line-color': pal.sig.select, 'line-width': 3 }} />
        <Layer id="rooms-label" type="symbol" minzoom={FLOOR_ZOOM} filter={['all', here, ['match', ['get', 'kind'], ['room', 'stair'], true, false]]}
          layout={{ 'text-field': editing && showDims ? ['step', ['zoom'], ['get', 'label'], 19.5, ['format', ['get', 'label'], {}, '\n', {}, ['get', 'dim'], { 'font-scale': 0.8 }]] : ['get', 'label'], 'text-size': 11, 'text-font': ['PlusJakartaSans-Bold'], visibility: showLabels && !show3d ? 'visible' : 'none' }} paint={{ 'text-color': pal.room.text, 'text-halo-color': pal.room.halo, 'text-halo-width': 1.5, 'text-opacity': edgeOpacity }} />
      </Source>

      {planShown && !planShown.hidden && !hid('plan') && (
        <Source id="plan" type="image" url={upl ? upl.file : planUrl(planShown)} coordinates={planCorners(planShown)}>
          <Layer id="plan-img" type="raster" beforeId="rooms-line" paint={{ 'raster-opacity': planShown.opacity, 'raster-fade-duration': 0 }} />
        </Source>
      )}

      {coverage && (
        <Source id="coverage" type="geojson" data={coverage.cells}>
          <Layer id="coverage-fill" type="fill" beforeId="rooms-line" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} paint={{ 'fill-antialias': false, 'fill-opacity': 0.5, 'fill-color': ['step', ['get', 'rssi'], pal.rssi[3], -75, pal.rssi[2], -70, pal.rssi[1], -60, pal.rssi[0]] }} />
        </Source>
      )}

      <Source id="steps" type="geojson" data={stepsData}>
        <Layer id="stairs-steps" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={['all', here, ['has', 'role'], ['!=', ['get', 'role'], 'hidden']]} paint={{ 'line-color': pal.room.stairLine, 'line-width': ['match', ['get', 'role'], ['walk', 'head'], 1.7, 1.2] }} />
        <Layer id="stairs-hidden" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={['all', here, ['==', ['get', 'role'], 'hidden']]} paint={{ 'line-color': pal.room.stairLine, 'line-width': 1, 'line-dasharray': [3, 2] }} />
        <Layer id="stairs-label" type="symbol" minzoom={20.5} filter={['all', here, ['==', ['get', 'kind'], 'stair-label']]}
          layout={{ 'text-field': ['get', 'text'], 'text-font': ['PlusJakartaSans-Bold'], 'text-size': ['interpolate', ['exponential', 2], ['zoom'], 20.5, 6, 22, 16], 'text-rotate': ['get', 'angle'], 'text-rotation-alignment': 'map', 'text-pitch-alignment': 'map', 'text-allow-overlap': true, 'text-ignore-placement': true, visibility: show3d ? 'none' : 'visible' }}
          paint={{ 'text-color': pal.room.stairLine, 'text-halo-color': pal.room.halo, 'text-halo-width': 1 }} />
        <Layer id="void-x" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={['all', here, ['==', ['get', 'kind'], 'void']]} paint={{ 'line-color': pal.room.voidHatch, 'line-width': 1.2 }} />
      </Source>

      <Source id="draft" type="geojson" data={draftData}>
        <Layer id="draft-cut" type="fill" filter={['==', ['get', 'k'], 'cut']} paint={{ 'fill-color': ['case', ['==', ['get', 'alt'], 1], pal.sig.warn, pal.sig.select], 'fill-opacity': 0.3 }} />
        <Layer id="draft-cut-lbl" type="symbol" filter={['==', ['get', 'k'], 'cut-lbl']} layout={{ 'text-field': ['get', 'text'], 'text-size': 12, 'text-font': ['PlusJakartaSans-Bold'], 'text-allow-overlap': true }} paint={{ 'text-color': pal.sig.select, 'text-halo-color': pal.room.halo, 'text-halo-width': 2 }} />
        <Layer id="draft-line" type="line" filter={['==', ['get', 'k'], 'draft']} paint={{ 'line-color': pal.sig.select, 'line-width': 2, 'line-dasharray': [2, 2] }} />
        <Layer id="guide-align" type="line" filter={['==', ['get', 'k'], 'align']} paint={{ 'line-color': pal.sig.select, 'line-width': 1, 'line-dasharray': [4, 3] }} />
        <Layer id="guide-size" type="line" filter={['==', ['get', 'k'], 'size']} paint={{ 'line-color': pal.sig.select, 'line-width': 3 }} />
        <Layer id="snap-mark" type="circle" filter={['==', ['get', 'k'], 'snap']} paint={{ 'circle-radius': 8, 'circle-color': pal.sig.select, 'circle-opacity': 0.15, 'circle-stroke-width': 2, 'circle-stroke-color': pal.sig.select }} />
        <Layer id="draft-dim" type="symbol" filter={['==', ['get', 'k'], 'dim']} layout={{ 'text-field': ['get', 'text'], 'text-size': 12, 'text-font': ['PlusJakartaSans-Bold'], 'text-offset': [0.8, -1], 'text-anchor': 'left', 'text-allow-overlap': true }} paint={{ 'text-color': pal.sig.select, 'text-halo-color': pal.room.halo, 'text-halo-width': 2 }} />
        <Layer id="draft-pt" type="circle" filter={['==', ['get', 'k'], 'pt']} paint={{ 'circle-radius': 5, 'circle-color': pal.sig.select, 'circle-stroke-width': 2, 'circle-stroke-color': pal.surface.bg }} />
      </Source>
      <Source id="links" type="geojson" data={linksData}>
        <Layer id="links-hit" type="line" minzoom={15} layout={{ visibility: showLinks && !show3d ? 'visible' : 'none' }} filter={nearZoom ? ['has', 'id'] : ['==', ['get', 'bb'], true]} paint={{ 'line-width': hitPx.link, 'line-opacity': 0 }} />
        <Layer id="links-rej" type="line" minzoom={15} layout={{ visibility: showLinks && !show3d ? 'visible' : 'none' }} filter={nearZoom ? ids(rejected) : ['all', ['==', ['get', 'bb'], true], ids(rejected)]} paint={{ 'line-width': 9, 'line-color': pal.sig.down, 'line-opacity': 0.6 }} />
        <Layer id="links-off" type="line" minzoom={15} layout={{ visibility: showLinks && !show3d ? 'visible' : 'none' }} filter={nearZoom ? ids(offline) : ['all', ['==', ['get', 'bb'], true], ids(offline)]} paint={{ 'line-color': pal.room.roomLine, 'line-width': 3, 'line-dasharray': [2, 2] }} />
        <Layer id="links-hl" type="line" minzoom={15} layout={{ visibility: showLinks && !show3d ? 'visible' : 'none' }} filter={nearZoom ? hlIds(hl?.links) : ['all', ['==', ['get', 'bb'], true], hlIds(hl?.links)]} paint={{ 'line-width': 9, 'line-color': hlColor, 'line-opacity': 0.55 }} />
        <Layer id="links-sel" type="line" minzoom={15} layout={{ visibility: showLinks && !show3d ? 'visible' : 'none' }} filter={nearZoom ? ids(editing ? selectedIds : []) : ['all', ['==', ['get', 'bb'], true], ids(editing ? selectedIds : [])]} paint={{ 'line-width': 7, 'line-color': pal.sig.select, 'line-opacity': 0.5 }} />
        <Layer id="links-bb-casing" type="line" minzoom={15} layout={{ visibility: showLinks && !show3d ? 'visible' : 'none' }} filter={['==', ['get', 'bb'], true]} paint={{ 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 4.5, FLOOR_ZOOM, 8], 'line-color': ['case', ['get', 'down'], pal.link.downCasing, pal.link.casing], 'line-opacity': ['case', ['boolean', ['get', 'vlanDim'], false], 0.15, 0.85] }} />
        <Layer id="links-bb" type="line" minzoom={15} layout={{ visibility: showLinks && !show3d ? 'visible' : 'none' }} filter={['==', ['get', 'bb'], true]} paint={{ 'line-width': ['interpolate', ['linear'], ['zoom'], 15, ['*', 2.5, ['coalesce', ['get', 'widthScale'], 1]], FLOOR_ZOOM, ['*', 4.5, ['coalesce', ['get', 'widthScale'], 1]]], 'line-color': ['coalesce', ['get', 'color'], ['case', ['get', 'down'], pal.sig.down, pal.link.backbone]], 'line-opacity': ['case', ['boolean', ['get', 'vlanDim'], false], 0.15, 1] }} />
        <Layer id="links-wired" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: showLinks && !show3d ? 'visible' : 'none' }} filter={['all', ['!', ['in', ['get', 'kind'], ['literal', ['fiber', 'wireless']]]], ['!=', ['get', 'bb'], true]]} paint={{ 'line-width': ['*', 2, ['coalesce', ['get', 'widthScale'], 1]], 'line-color': ['coalesce', ['get', 'color'], ['case', ['get', 'down'], pal.sig.down, pal.link.utp]], 'line-opacity': ['case', ['boolean', ['get', 'vlanDim'], false], 0.15, 1] }} />
        <Layer id="links-fiber" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: showLinks && !show3d ? 'visible' : 'none' }} filter={['all', ['==', ['get', 'kind'], 'fiber'], ['!=', ['get', 'bb'], true]]} paint={{ 'line-width': ['*', 1.2, ['coalesce', ['get', 'widthScale'], 1]], 'line-gap-width': 1.5, 'line-color': ['coalesce', ['get', 'color'], ['case', ['get', 'down'], pal.sig.down, pal.link.fiber]], 'line-opacity': ['case', ['boolean', ['get', 'vlanDim'], false], 0.15, 1] }} />
        <Layer id="links-wireless" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: showLinks && !show3d ? 'visible' : 'none' }} filter={['all', ['==', ['get', 'kind'], 'wireless'], ['!=', ['get', 'bb'], true]]} paint={{ 'line-width': ['*', 2, ['coalesce', ['get', 'widthScale'], 1]], 'line-color': ['coalesce', ['get', 'color'], ['case', ['get', 'down'], pal.sig.down, pal.link.wireless]], 'line-dasharray': [2, 2], 'line-opacity': ['case', ['boolean', ['get', 'vlanDim'], false], 0.15, 1] }} />
        <Layer id="links-label" type="symbol" minzoom={18.5} layout={{ 'symbol-placement': 'line', 'text-field': ['get', 'text'], 'text-size': 10, 'text-offset': [0, -0.9], 'text-padding': 4, 'text-font': ['PlusJakartaSans-Bold'], visibility: showLabels && showLinks && !show3d ? 'visible' : 'none' }} paint={{ 'text-color': pal.surface.muted, 'text-halo-color': pal.room.halo, 'text-halo-width': 2.5 }} />
      </Source>
      <Source id="risers" type="geojson" data={risersData}>
        <Layer id="riser-dot" type="circle" minzoom={FLOOR_ZOOM} layout={{ visibility: showLinks && !show3d ? 'visible' : 'none' }} paint={{ 'circle-radius': 10, 'circle-color': pal.link.riserFill, 'circle-opacity': 0.9, 'circle-stroke-width': 2.5, 'circle-stroke-color': ['coalesce', ['get', 'color'], ['case', ['get', 'down'], pal.sig.down, pal.link.fiber]] }} />
        <Layer id="riser-label" type="symbol" minzoom={18.5} layout={{ 'text-field': ['get', 'text'], 'text-size': 10, 'text-anchor': 'left', 'text-offset': [1.4, 0], 'text-font': ['PlusJakartaSans-Bold'], 'text-padding': 3, visibility: showLabels && showLinks && !show3d ? 'visible' : 'none' }} paint={{ 'text-color': pal.surface.fg, 'text-halo-color': pal.room.halo, 'text-halo-width': 2 }} />
      </Source>
      {editing && !overview && !show3d && (
        <Source id="issues" type="geojson" data={issuesData}>
          <Layer
            id="issues"
            type="circle"
            layout={{ 'circle-sort-key': ['match', ['get', 'severity'], 'err', 1, 0] }}
            paint={{
              'circle-radius': ['match', ['get', 'severity'], 'err', issueRadius('err'), issueRadius('warn')],
              'circle-color': ['match', ['get', 'severity'], 'err', pal.sig.down, pal.sig.warn],
              'circle-stroke-width': 1.5,
              'circle-stroke-color': pal.surface.bg,
            }}
          />
          <Layer id="issues-hit" type="circle" paint={{ 'circle-radius': hitPx.device, 'circle-opacity': 0 }} />
        </Source>
      )}
      {!show3d && <EditorLayer />}
      <UnderlayLayer />
      {!show3d && <OnionLayer />}
      <ApPlannerLayer buildingId={building.id} level={level} visible={editing && !overview && !show3d} />
      {!show3d && <LinkLayer />}
      {(editing || followId !== null) && <Collaborators />}
      <Marquee />

      <Source id="doors" type="geojson" data={doorsData}>
        <Layer id="doors-hit" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} paint={{ 'line-width': 22, 'line-opacity': 0 }} />
        <Layer id="doors-sel" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={ids(editing ? selectedIds : [])} paint={{ 'line-width': 10, 'line-color': pal.sig.select, 'line-opacity': 0.5 }} />
        <Layer id="doors-line" type="line" minzoom={FLOOR_ZOOM} layout={{ 'line-cap': 'butt', visibility: show3d ? 'none' : 'visible' }} paint={{ 'line-width': 5, 'line-color': pal.room.door }} />
      </Source>

      <Source id="door-swing" type="geojson" data={swingData}>
        <Layer id="door-arc" type="fill" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={['==', ['get', 'k'], 'arc']} paint={{ 'fill-color': pal.room.door, 'fill-opacity': 0.14 }} />
        <Layer id="door-arc-line" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={['==', ['get', 'k'], 'arc']} paint={{ 'line-color': pal.room.door, 'line-width': 0.8, 'line-dasharray': [2, 2] }} />
        <Layer id="door-leaf" type="line" minzoom={FLOOR_ZOOM} layout={{ 'line-cap': 'butt', visibility: show3d ? 'none' : 'visible' }} filter={['==', ['get', 'k'], 'leaf']} paint={{ 'line-color': pal.room.door, 'line-width': 3 }} />
      </Source>

      <Source id="devices" type="geojson" data={shownDevices} promoteId="id">
        <Layer id="devices-hit" type="circle" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} paint={{ 'circle-radius': hitPx.device, 'circle-opacity': 0 }} />
        <Layer id="devices-down-ring" type="circle" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={['==', ['get', 'status'], 'down']} paint={{
          'circle-radius': 13,
          'circle-color': pal.sig.down,
          'circle-opacity': 0.18,
          'circle-stroke-width': 2,
          'circle-stroke-color': pal.sig.down,
        }} />
        <Layer id="devices-hl" type="circle" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={hlIds(hl?.devices)} paint={{ 'circle-radius': 16, 'circle-color': hlColor, 'circle-opacity': 0.35, 'circle-stroke-width': 2, 'circle-stroke-color': hlColor }} />
        <Layer id="devices-rej" type="circle" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={ids(rejected)} paint={{ 'circle-radius': 18, 'circle-opacity': 0, 'circle-stroke-width': 3, 'circle-stroke-color': pal.sig.down }} />
        <Layer id="devices-sel" type="circle" minzoom={FLOOR_ZOOM} layout={{ visibility: show3d ? 'none' : 'visible' }} filter={ids(editing ? selectedIds : selectedId ? [selectedId] : [])} paint={{ 'circle-radius': ['case', ['==', ['get', 'status'], 'down'], 14, ['==', ['get', 'status'], 'warn'], 13, 12], 'circle-opacity': 0, 'circle-stroke-width': 3, 'circle-stroke-color': pal.sig.select }} />
        <Layer id="devices" type="symbol" minzoom={FLOOR_ZOOM}
          layout={{
            'icon-image': ['concat', 'dev-', ['match', ['get', 'type'], ['router', 'switch', 'ap', 'server'], ['get', 'type'], 'other'], ['match', ['get', 'status'], 'none', '-hollow', 'warn', '-notch', '']],
            'icon-size': ['*', ['case', ['==', ['get', 'status'], 'down'], 0.804, ['==', ['get', 'status'], 'warn'], 0.714, 0.625], ['case', ['==', ['get', 'type'], 'ap'], 1.15, 1]],
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            visibility: show3d ? 'none' : 'visible',
          }}
          paint={{
            'icon-color': ['coalesce', ['get', 'color'], ['match', ['get', 'status'], 'down', pal.sig.down, 'warn', pal.sig.warn, 'none', pal.sig.unknown, pal.sig.normal]],
            'icon-opacity': ['case', ['boolean', ['get', 'vlanDim'], false], 0.22, 1],
            'icon-halo-color': pal.room.halo,
            'icon-halo-width': 1.5,
          }} />
        <Layer id="devices-label" type="symbol" minzoom={18.5} layout={{ 'text-field': ['get', 'name'], 'text-size': 11, 'text-offset': [0, 1.4], 'text-font': ['PlusJakartaSans-Bold'], visibility: !show3d && showLabels ? 'visible' : 'none' }} paint={{ 'text-color': pal.surface.fg, 'text-halo-color': pal.room.halo, 'text-halo-width': 1.5, 'text-opacity': ['case', ['boolean', ['get', 'vlanDim'], false], 0.22, edgeOpacity] }} />
      </Source>

      {diffSession && diffLookupMap && !show3d && (
        <DiffLayer2d
          curData={curData}
          oldData={diffSession.oldData}
          lookup={diffLookupMap}
          pal={pal}
          buildingId={building.id}
          level={level}
          levels={levels}
          overview={overview}
          showOthers={showOthers}
          visible
        />
      )}

      {editing && !overview && (
        // Gedung yang sedang diedit: gedung lain diredupkan, gedung aktif diberi bingkai tebal + label nama & lantai
        <Source id="edit-focus" type="geojson" data={buildingsData}>
          <Layer id="edit-dim" type="fill" filter={['!=', ['get', 'focus'], true]} paint={{ 'fill-color': pal.focusMask, 'fill-opacity': 0.6 }} />
          <Layer id="edit-ring" type="line" layout={{ visibility: show3d ? 'none' : 'visible' }} filter={['==', ['get', 'focus'], true]} paint={{ 'line-color': pal.sig.select, 'line-width': 3 }} />
        </Source>
      )}
      {editing && !overview && !show3d && (() => {
        const ob = bbox(building.outline as Pt[])
        const fl = building.floors.find((f) => f.level === level)
        return (
          <Marker longitude={(ob.minX + ob.maxX) / 2} latitude={ob.maxY} anchor="bottom" offset={[0, -8]} style={{ pointerEvents: 'none' }}>
            <div className={EDIT_CHIP}>
              Mengedit: {building.name}{fl ? `, ${fl.name.trim()}` : ''}
            </div>
          </Marker>
        )
      })()}

      {!noPopup && selected && !show3d && selected.properties.building === building.id && selected.properties.level === level && (() => {
        const st = deviceTelemetryStatus(selected.properties, live, telemetry)
        const ctaDisplay = detailCta === 'desktop' ? 'inline-flex phone:hidden' : detailCta === 'mobile' ? 'hidden phone:inline-flex' : 'inline-flex'
        return (
          <Popup longitude={selected.geometry.coordinates[0]} latitude={selected.geometry.coordinates[1]} anchor={!editing && window.matchMedia('(width < 700px)').matches ? 'bottom' : undefined} onClose={() => select(null)} closeOnClick={false} closeButton={false} focusAfterOpen={false} maxWidth="230px" className="nm-popup">
            {/* native: tombol tutup popup MapLibre (label Indonesia, 44 px di layar sentuh) */}
            <button type="button" aria-label="Tutup" title="Tutup" className={POP_CLOSE} onClick={() => select(null)}><X aria-hidden="true" size={16} className="shrink-0" /></button>
            <div className="mb-1 pr-6 coarse:pr-8 flex items-center gap-2">
              <DeviceIcon type={selected.properties.type} />
              <b className="truncate min-w-0 text-caption font-emphasis text-fg">{selected.properties.name}</b>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 text-caption" style={{ rowGap: 2 }}>
              <span className={cn(st === 'up' && 'font-emphasis text-status-ok', !(st === 'up') && st === 'warn' && 'font-emphasis text-status-warn', !(st === 'up') && !(st === 'warn') && st === 'down' && 'font-emphasis text-status-danger', !(st === 'up') && !(st === 'warn') && !(st === 'down') && 'text-fg-muted')}>{st === 'up' ? STATUS_LABEL.up : st === 'warn' ? STATUS_LABEL.warning : st === 'down' ? STATUS_LABEL.down : STATUS_LABEL.unknown}</span>
              {selected.properties.sim ? <span className="text-fg-muted">(sim)</span> : null}
              {selected.properties.ip && <span className="text-fg-muted tabular-nums slashed-zero">{selected.properties.ip}</span>}
            </div>
            {onOpenDetail && detailCta !== 'none' && (
              // native: tautan-tombol kecil di dalam popup peta (MapLibre), responsif lewat gaya tampilan
              <button type="button" className={cn('mt-1 cursor-pointer items-center gap-1 text-interactive p-0 border-0 bg-transparent text-start coarse:min-h-11 hover:underline text-caption font-emphasis', ctaDisplay)} onClick={onOpenDetail}>
                Lihat detail <ChevronRight aria-hidden size={16} className="shrink-0" />
              </button>
            )}
            {onDeviceDetail && (
              <a href={`/perangkat/${encodeURIComponent(selected.properties.id)}`} onClick={(e) => { if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onDeviceDetail(selected.properties.id) }} className="mt-1 cursor-pointer items-center gap-1 text-interactive p-0 border-0 bg-transparent text-start coarse:min-h-11 hover:underline text-caption font-emphasis flex">
                Buka halaman perangkat <ChevronRight aria-hidden size={16} className="shrink-0" />
              </a>
            )}
          </Popup>
        )
      })()}
      {show3d && cablePopup && (
        <Popup longitude={cablePopup.lng} latitude={cablePopup.lat} onClose={() => setCablePopup(null)} closeOnClick={false} closeButton={false} focusAfterOpen={false} maxWidth="230px" className="nm-popup">
          <button type="button" aria-label="Tutup" title="Tutup" className={POP_CLOSE} onClick={() => setCablePopup(null)}><X aria-hidden="true" size={16} className="shrink-0" /></button>
          <div className="mb-1 pr-6 coarse:pr-8">
            <b className="truncate block text-caption font-emphasis text-fg">{cablePopup.label}</b>
          </div>
          <div className="text-caption">
            <span className={cn(cablePopup.down && 'font-emphasis text-status-danger', !cablePopup.down && cablePopup.warn && 'font-emphasis text-status-warn', !cablePopup.down && !cablePopup.warn && 'font-emphasis text-status-ok')}>{cablePopup.down ? STATUS_LABEL.down : cablePopup.warn ? STATUS_LABEL.warning : STATUS_LABEL.up}</span>
          </div>
        </Popup>
      )}
      {/* Massing fill-extrusion (gedung lain, ringkasan, gedung terpilih di zoom jauh) = target klik saja, opacity 0; gambarnya layer three.js massing-3d (massing3d.ts). Opaque dulu, transparan sesudahnya, karena fill-extrusion transparan tetap menulis depth.
          Gedung terpilih di zoom ≥ LOD_ZOOM + perangkat = layer three.js twin-3d (twin3dScene.ts), disisipkan sebelum coverage-3d. Tinggi dari ekspresi z0/off (slider terurai lewat global-state, tanpa setData). */}
      <Source id="bld-3d" type="geojson" data={floors3d}>
        <Layer id="bld-3d-mass-sel" type="fill-extrusion" maxzoom={LOD_ZOOM} filter={['all', ['==', ['get', 'kind'], 'mass'], ['get', 'sel']]} layout={{ visibility: show3d ? 'visible' : 'none' }} paint={{ 'fill-extrusion-color': pal.b3d.massSel, 'fill-extrusion-base': BASE_EXPR, 'fill-extrusion-height': TOP_EXPR, 'fill-extrusion-opacity': 0, 'fill-extrusion-vertical-gradient': true }} />
        <Layer id="bld-3d-cap-sel" maxzoom={LOD_ZOOM} type="fill-extrusion" filter={['all', ['==', ['get', 'kind'], 'cap'], ['get', 'sel'], ['match', ['get', 'health'], ['warn', 'down'], true, false]]} layout={{ visibility: 'none' /* status atap digambar massing3d */ }} paint={{ 'fill-extrusion-color': ['match', ['get', 'health'], 'down', pal.bld.outlineDown, pal.bld.outlineWarn], 'fill-extrusion-base': BASE_EXPR, 'fill-extrusion-height': TOP_EXPR, 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': false }} />
      </Source>
      <Layer id="bld-3d-mass" source="bld-3d" type="fill-extrusion" filter={['all', ['==', ['get', 'kind'], 'mass'], ['!', ['get', 'sel']]]} layout={{ visibility: show3d ? 'visible' : 'none' }} paint={{ 'fill-extrusion-color': pal.b3d.mass, 'fill-extrusion-base': BASE_EXPR, 'fill-extrusion-height': TOP_EXPR, 'fill-extrusion-opacity': 0, 'fill-extrusion-vertical-gradient': true }} />
      <Layer id="bld-3d-cap" source="bld-3d" type="fill-extrusion" filter={['all', ['==', ['get', 'kind'], 'cap'], ['!', ['get', 'sel']], ['match', ['get', 'health'], ['warn', 'down'], true, false]]} layout={{ visibility: 'none' /* status atap digambar massing3d */ }} paint={{ 'fill-extrusion-color': ['match', ['get', 'health'], 'down', pal.bld.outlineDown, pal.bld.outlineWarn], 'fill-extrusion-base': BASE_EXPR, 'fill-extrusion-height': TOP_EXPR, 'fill-extrusion-opacity': overview ? 1 : 0.4, 'fill-extrusion-vertical-gradient': false }} />
      {/* Label gedung terakhir: simbol di bawah fill-extrusion tertimpa massing 3D. */}
      <Layer id="bld-label" source="buildings-top" type="symbol" filter={focusOn ? ['==', ['get', 'sel'], true] : ['has', 'id']} minzoom={LABEL_BANDS[0]} maxzoom={FLOOR_ZOOM} layout={{ visibility: campus3d ? 'none' : 'visible', 'text-field': labelField, 'text-size': ['interpolate', ['linear'], ['zoom'], 16, 11, 18, 14], 'text-max-width': 7, 'text-padding': 4, 'text-font': ['PlusJakartaSans-Bold'], 'symbol-sort-key': ['match', ['get', 'health'], 'down', 0, 'warn', 1, 2], 'text-variable-anchor-offset': labelAnchors, 'text-justify': 'auto', 'icon-image': labelPlate, 'icon-text-fit': 'both', 'icon-text-fit-padding': [1, 4, 1, 4] }} paint={{ 'text-color': pal.room.text, 'text-halo-color': pal.room.halo, 'text-halo-width': 2.5, 'text-opacity': ['case', ['boolean', ['get', 'siteDim'], false], 0.25, edgeOpacity], 'icon-opacity': ['case', ['boolean', ['get', 'siteDim'], false], 0.25, edgeOpacity] }} />
      <Layer id="bld-down-chip" source="bld-centroids" type="symbol" minzoom={MIN_ZOOM} maxzoom={FLOOR_ZOOM} filter={focusOn ? ['==', ['get', 'id'], building.id] : ['has', 'id']} layout={{ visibility: campus3d ? 'none' : 'visible', 'text-field': ['concat', '! ', ['to-string', ['get', 'count']]], 'text-size': 11, 'text-offset': [0, 1.4], 'text-font': ['PlusJakartaSans-Bold'], 'text-allow-overlap': true }} paint={{ 'text-color': pal.surface.onFill, 'text-halo-color': pal.surface.errorFill, 'text-halo-width': 2.5 }} />
    </Map>
    <ContextMenu mapRef={mapRef} />
    </>
  )
}

// Tombol bulat kontrol peta (kamera, 3D): 40 px, 44 px di layar sentuh; permukaan dari FLOAT/FLOAT_PILL
// Sel tumpukan kontrol peta mode lihat (44x36, garis rambut antar sel)
const STACK_BTN_BASE = 'grid place-items-center p-0 border-0 cursor-pointer transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:outline-interactive focus-visible:-outline-offset-3'
const STACK_BTN = cn(STACK_BTN_BASE, 'text-fg bg-transparent hover:bg-surface-subtle active:bg-surface-active')

// Skala peta (hi-fi "Skala 1 : 200 · 10 m"): dihitung dari zoom dan lintang tengah, dibulatkan ke 1-2-5.
// Berlangganan 'move' sendiri agar MapView tidak dirender ulang tiap langkah zoom.
const nice125 = (v: number) => { const e = 10 ** Math.floor(Math.log10(v)); const f = v / e; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * e }
export function mapScale(zoom: number, lat: number): { ratio: number; meters: number } {
  const mPerPx = (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom)
  return { ratio: nice125(mPerPx / 0.000_264_583_3), meters: nice125(mPerPx * 96) }
}
function MapScale({ mapRef }: { mapRef: RefObject<MapRef | null> }) {
  const [txt, setTxt] = useState('')
  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!m) return
    const upd = () => {
      const { ratio, meters } = mapScale(m.getZoom(), m.getCenter().lat)
      const t = `Skala 1 : ${ratio.toLocaleString('id-ID')}, ${meters >= 1000 ? `${(meters / 1000).toLocaleString('id-ID')} km` : `${meters.toLocaleString('id-ID')} m`}`
      setTxt((p) => (p === t ? p : t))
    }
    upd()
    m.on('move', upd)
    return () => { m.off('move', upd) }
  }, [mapRef])
  if (!txt) return null
  return <div className="flex h-8 items-center rounded-pill border border-line bg-surface px-3 text-caption text-fg-muted tabular-nums slashed-zero">{txt}</div>
}

const CTL_BTN = 'grid place-items-center p-0 cursor-pointer w-10 h-10 coarse:w-11 coarse:h-11 transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:outline-interactive focus-visible:-outline-offset-3'
const EDIT_CHIP = 'rounded-pill bg-action px-3 py-1 whitespace-nowrap text-on-action text-caption font-emphasis ring-2 ring-canvas shadow-popover'
const POP_CLOSE = 'absolute top-0 right-0 grid place-items-center p-0 border-0 cursor-pointer w-7 h-7 coarse:w-11 coarse:h-11 rounded-pill text-fg-muted hover:text-fg bg-transparent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive'
