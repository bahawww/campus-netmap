import { useEffect, useMemo, useRef, useState } from 'react'
import Map, { Layer, Popup, Source, type MapLayerMouseEvent, type MapRef } from 'react-map-gl/maplibre'
import type { FilterSpecification, StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useMapStore } from '../store'
import { useEditor, justDragged, snapPoint, devicePt, doorTarget, view, usePointer } from '../editorStore'
import { angleDeg, bbox, close, doorSwing, mPerDeg, distM, linkPath, open, orthoPt, pathM, rectRing, sizeM, squarePt, stairSteps, type Guide, type Pt } from '../geo'
import type { Building, Devices, Doors, Link, Rooms } from '../types'
import EditorLayer from './EditorLayer'
import Marquee from './Marquee'
import LinkLayer from './LinkLayer'
import Collaborators from './Collaborators'
import Ruler from './Ruler'
import { setPresence } from '../collab'

// Cadangan kalau style vektor gagal dimuat: raster OSM tipis
const fallbackStyle: StyleSpecification = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© OpenStreetMap' },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#eef1f5' } },
    { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-opacity': 0.35 } },
  ],
}

// Basemap vektor OpenFreeMap: semua label dibuang (nama jalan, nama bangunan, POI, ikon, label lain) dan bangunan 3D dibuang
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'
const KEEP_LABELS: string[] = [] // semua nama jalan disembunyikan; isi id layer (mis. 'highway-name-major') untuk menampilkan lagi
function useBaseStyle() {
  const [style, setStyle] = useState<StyleSpecification | null>(null)
  useEffect(() => {
    fetch(STYLE_URL)
      .then((r) => r.json() as Promise<StyleSpecification>)
      // Bangunan 3D (fill-extrusion) dibuang; bangunan 2D dipertahankan di semua zoom (aslinya hanya sampai zoom 14)
      .then((st) => setStyle({
        ...st,
        layers: st.layers
          .filter((l) => l.type !== 'fill-extrusion' && (l.type !== 'symbol' || KEEP_LABELS.includes(l.id)))
          .map((l) => (l.id === 'building' ? ({ ...l, maxzoom: 24, paint: { ...l.paint, 'fill-outline-color': 'hsl(35,6%,79%)' } } as typeof l) : l)),
      }))
      .catch(() => setStyle(fallbackStyle))
  }, [])
  return style
}

const deviceColor = ['match', ['get', 'type'], 'router', '#d9480f', 'switch', '#1971c2', 'ap', '#2f9e44', 'server', '#7048e8', '#868e96'] as const
// Di bawah zoom ini yang tampil gedung; makin dekat, lantai/ruangan/perangkat muncul
const FLOOR_ZOOM = 17.5
// Peta dikunci dalam radius 800 m dari Politeknik Negeri Semarang (110.43417, -7.05281); batas ini juga membatasi zoom out
const MAX_BOUNDS: [number, number, number, number] = [110.426927, -7.060045, 110.441413, -7.045575]
const MIN_ZOOM = 14
const AUTO_OVERVIEW_ZOOM = 17.2 // zoom out di bawah ini (oleh pengguna, bukan saat edit) = kembali ke ringkasan semua gedung
const HOME = { center: [110.43417, -7.05281] as [number, number], zoom: 17 } // tampilan awal: kampus Polines
const ids = (a: string[]): FilterSpecification => ['in', ['get', 'id'], ['literal', a]]

export default function MapView({ buildings, rooms, devices, links, doors }: { buildings: Building[]; rooms: Rooms; devices: Devices; links: Link[]; doors: Doors }) {
  const { level, buildingId, selectedId, types, select, setBuilding, showLinks, showLabels } = useMapStore()
  const building = buildings.find((b) => b.id === buildingId) ?? buildings[0]
  const overview = !buildingId // ringkasan: semua gedung disorot, belum ada yang dipilih
  const { editing, mode, tool, draft, cursor, selectedIds, guides, select: selectRooms, toggle, mapClick, setCursor, setGuides, finishPoly, linkFrom, linkClick, snapMark, fit, setSnap } = useEditor()
  const [hover, setHover] = useState<string | null>(null)
  const [bearing, setBearing] = useState(0)
  const focus = useEditor((st) => st.focus)
  const focusOn = editing && focus && !overview
  const drawing = editing && (tool === 'rect' || tool === 'void' || tool === 'stair' || tool === 'poly' || tool === 'brect' || tool === 'bpoly' || tool === 'ruler')
  const poly = tool === 'poly' || tool === 'bpoly'
  const bmode = editing && mode === 'building'
  const placing = editing && tool === 'device'
  const linking = editing && tool === 'link'
  const mapRef = useRef<MapRef>(null)
  const baseStyle = useBaseStyle()

  // Pindah gedung: terbang ke gedung itu
  const first = useRef(true)
  const skipFly = useRef(false) // perpindahan ke ringkasan karena zoom out manual: jangan terbangkan peta lagi
  useEffect(() => {
    if (first.current) { first.current = false; view.center = building.center; return }
    if (skipFly.current) { skipFly.current = false; return }
    mapRef.current?.flyTo(overview ? { ...HOME, duration: 1200 } : { center: building.center, zoom: building.zoom })
  }, [buildingId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Ringkasan: zoom dekat langsung "tembus" ke isi lantai dasar (level 0) semua gedung; zoom jauh kembali ke gedung
  const here: FilterSpecification = overview ? ['==', ['get', 'level'], 0] : ['all', ['==', ['get', 'building'], building.id], ['==', ['get', 'level'], level]]

  // Filter sisi klien per gedung + lantai + jenis, sama seperti peta indoor yang hanya menampilkan 1 lantai aktif
  const visibleDevices = useMemo<Devices>(
    () => ({ ...devices, features: devices.features.filter((f) => (overview ? f.properties.level === 0 : f.properties.building === building.id && f.properties.level === level) && (editing || types[f.properties.type])) }),
    [devices, building.id, level, types, editing, overview],
  )
  // Kabel digambar sebagai garis antar dua perangkat di lantai yang sedang tampil
  const linksData = useMemo<GeoJSON.FeatureCollection>(() => {
    const byId: Record<string, GeoJSON.Position> = Object.fromEntries(visibleDevices.features.map((f) => [f.properties.id, f.geometry.coordinates]))
    return {
      type: 'FeatureCollection',
      features: links.flatMap((l) => {
        const a = byId[l.a], b = byId[l.b]
        if (!a || !b) return []
        const path = linkPath(l, a as Pt, b as Pt)
        const text = `${l.label ? `${l.label} · ` : ''}${pathM(path).toFixed(1)} m`
        return [{ type: 'Feature' as const, properties: { id: l.id, kind: l.kind, text }, geometry: { type: 'LineString' as const, coordinates: path } }]
      }),
    }
  }, [links, visibleDevices])
  // Void = bukaan tanpa lantai: dilubangkan dari pelat lantai (cincin dalam, berlawanan arah)
  const voidRings = (bid: string, lv: number) => rooms.features.filter((f) => f.properties.kind === 'void' && f.properties.building === bid && f.properties.level === lv).map((f) => [...f.geometry.coordinates[0]].reverse())
  const buildingsData = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: buildings.map((b) => ({ type: 'Feature' as const, properties: { id: b.id, name: b.name, active: overview || b.id === building.id, sel: overview || b.id === building.id, focus: !overview && b.id === building.id, color: b.color ?? null, floorColor: b.floors.find((f) => f.level === (overview ? 0 : level))?.color ?? null }, geometry: { type: 'Polygon' as const, coordinates: [close(b.outline), ...voidRings(b.id, overview ? 0 : level)] } })),
  }), [buildings, building.id, overview, level, rooms]) // eslint-disable-line react-hooks/exhaustive-deps
  // Tangga tampil di kedua lantai: salinan "hantu" di lantai tujuan (klik = pindah ke lantai asal). Plus garis anak tangga.
  const dirOf = (p: { level: number; toLevel?: number; ghostOf?: number }) => ((p.ghostOf ?? p.toLevel) === undefined ? 'none' : (p.ghostOf ?? p.toLevel)! > p.level ? 'up' : 'down')
  const { roomsData, stepsData } = useMemo(() => {
    const floorName = (f: Rooms['features'][number], lv: number) => buildings.find((b) => b.id === f.properties.building)?.floors.find((x) => x.level === lv)?.name ?? lv
    const stairs = rooms.features.filter((f) => f.properties.kind === 'stair')
    const ids = new Set(rooms.features.map((f) => f.properties.id))
    const ghosts = stairs.filter((f) => f.properties.toLevel !== undefined && !f.properties.links?.some((x) => ids.has(x))).map((f) => ({ ...f, properties: { ...f.properties, id: `${f.properties.id}~g`, level: f.properties.toLevel!, ghostOf: f.properties.level, name: `Tangga dari ${floorName(f, f.properties.level)}`, locked: true } }))
    const xs: GeoJSON.Feature[] = rooms.features.filter((f) => f.properties.kind === 'void').flatMap((f) => { const r = open(f.geometry.coordinates[0]), b = bbox(r), p = { building: f.properties.building, level: f.properties.level, kind: 'void' }; return [[[b.minX, b.minY], [b.maxX, b.maxY]], [[b.minX, b.maxY], [b.maxX, b.minY]]].map((c) => ({ type: 'Feature' as const, properties: p, geometry: { type: 'LineString' as const, coordinates: c } })) }) // kotak ber-X
    const steps: GeoJSON.Feature[] = [...xs, ...[...stairs, ...ghosts].flatMap((f) => stairSteps(open(f.geometry.coordinates[0]), f.properties.ramp, f.properties.flat).map((line) => ({ type: 'Feature' as const, properties: { building: f.properties.building, level: f.properties.level, dir: dirOf(f.properties) }, geometry: { type: 'LineString' as const, coordinates: line } })))]
    // Arah tangga dari lantai ini: naik (lantai tujuan di atas) / turun; bayangan (ghost) = kebalikan lantai asalnya
    const withDir = (f: Rooms['features'][number]) => (f.properties.kind === 'stair' && !f.properties.flat ? { ...f, properties: { ...f.properties, dir: dirOf(f.properties) } } : f)
    return { roomsData: { ...rooms, features: [...rooms.features.map(withDir), ...ghosts.map(withDir)] } as Rooms, stepsData: { type: 'FeatureCollection', features: steps } as GeoJSON.FeatureCollection }
  }, [rooms, buildings])
  const doorsData = useMemo<Doors>(() => ({ ...doors, features: doors.features.filter((f) => (overview ? f.properties.level === 0 : f.properties.building === building.id && f.properties.level === level)) }), [doors, building.id, level, overview])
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
  const selected = devices.features.find((f) => f.properties.id === selectedId)

  // Titik bidik kursor: OSNAP/garis bantu/grid, atau dikunci ortho (Shift/F8) dan persegi (Shift saat kotak)
  const aim = (e: MapLayerMouseEvent): { p: Pt; guides: Guide[]; label: string; mark: Pt | null } => {
    const raw: Pt = [e.lngLat.lng, e.lngLat.lat]
    const st = useEditor.getState()
    const shift = e.originalEvent.shiftKey
    if (drawing && st.draft.length) {
      if (st.tool === 'rect' || st.tool === 'brect' || st.tool === 'stair' || st.tool === 'void') { if (shift) return { p: squarePt(st.draft[0], raw), guides: [], label: 'Persegi', mark: null } }
      else if ((st.ortho || shift) && !(st.tool === 'ruler' && st.draft.length !== 1)) return { p: orthoPt(st.draft[st.draft.length - 1], raw), guides: [], label: 'Ortho', mark: null }
    }
    if (placing) { const s = devicePt(raw, e.target.getZoom()); return { p: s.p, guides: s.guides, label: s.label, mark: null } }
    if (editing && tool === 'door') { const t = doorTarget(raw, e.target.getZoom()); return { p: t?.pt ?? raw, guides: [], label: t ? 'Sisi ruangan' : '', mark: t?.pt ?? null } }
    return snapPoint(raw, e.target.getZoom())
  }

  const onClick = (e: MapLayerMouseEvent) => {
    const feats = e.features ?? []
    const dev = feats.find((x) => x.layer.id === 'devices')
    const bf = feats.find((x) => x.layer.id === 'bld-fill')
    const f = dev ?? feats.find((x) => x.layer.id === 'doors-hit') ?? feats.find((x) => x.layer.id === 'links-hit') ?? feats.find((x) => x.layer.id === 'rooms-fill')
    const id = f?.properties?.id as string | undefined
    if (!editing) {
      if (dev) return select(id ?? null, dev.properties?.level as number, dev.properties?.building as string) // dari ringkasan: masuk ke gedung + lantai perangkat itu
      if (bf && (overview || bf.properties?.id !== building.id)) return setBuilding(bf.properties?.id as string) // klik gedung (dari ringkasan, atau gedung lain) = pindah ke gedung itu
      return select(null)
    }
    if (justDragged()) return
    if (id?.endsWith('~g')) return useMapStore.getState().setLevel(f?.properties?.ghostOf as number) // klik tangga di lantai tujuan = ke lantai asalnya
    if (bmode && tool === 'select') return bf && bf.properties?.id !== building.id ? setBuilding(bf.properties?.id as string) : undefined
    if (linking) return dev ? linkClick(dev.properties?.id as string) : undefined
    if (tool === 'select') {
      if (!id && bf && bf.properties?.id !== building.id) return setBuilding(bf.properties?.id as string) // klik gedung lain = pindah ke gedung itu
      if (e.originalEvent.shiftKey && id) toggle(id)
      else selectRooms(id ? [id] : [])
    } else mapClick(aim(e).p)
  }

  const lastPresence = useRef(0)
  const onMouseMove = (e: MapLayerMouseEvent) => {
    usePointer.setState({ p: [e.lngLat.lng, e.lngLat.lat] })
    if (editing && Date.now() - lastPresence.current > 80) { lastPresence.current = Date.now(); setPresence({ cursor: [e.lngLat.lng, e.lngLat.lat] }) }
    if (editing && tool === 'select') {
      const feats = e.features ?? []
      const h = feats.find((x) => x.layer.id === 'devices') ?? feats.find((x) => x.layer.id === 'rooms-fill')
      setHover((h?.properties?.id as string | undefined) ?? null)
    } else if (hover) setHover(null)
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
      if (tool === 'ruler' && draft.length >= 2) dims.push(dim(draft[1], `${distM(draft[0], draft[1]).toFixed(2)} m`))
      else if (cursor && (tool === 'rect' || tool === 'brect' || tool === 'stair' || tool === 'void')) dims.push(dim(cursor, `${distM(draft[0], [cursor[0], draft[0][1]]).toFixed(2)} × ${distM(draft[0], [draft[0][0], cursor[1]]).toFixed(2)} m`))
      else if (cursor) dims.push(dim(cursor, `${distM(last, cursor).toFixed(2)} m  ∠${((angleDeg(last, cursor) + 360) % 360).toFixed(0)}°`))
    }
    // Ukuran ruangan/gedung terpilih
    if (editing && tool === 'select') {
      const pts: Pt[] = bmode ? (building.outline as Pt[]) : selectedIds.length === 1 ? (rooms.features.find((f) => f.properties.id === selectedIds[0]) ? open(rooms.features.find((f) => f.properties.id === selectedIds[0])!.geometry.coordinates[0]) : []) : []
      if (pts.length) {
        const b = bbox(pts), sz = sizeM(pts)
        dims.push(dim([(b.minX + b.maxX) / 2, b.maxY], `${sz.w.toFixed(2)} m`), dim([b.maxX, (b.minY + b.maxY) / 2], `${sz.h.toFixed(2)} m`))
      }
    }
    return {
      type: 'FeatureCollection',
      features: [
        ...(line.length > 1 ? [{ type: 'Feature' as const, properties: { k: 'draft' }, geometry: { type: 'LineString' as const, coordinates: line } }] : []),
        ...(linking && linkFrom && cursor && devices.features.find((f) => f.properties.id === linkFrom) ? [{ type: 'Feature' as const, properties: { k: 'draft' }, geometry: { type: 'LineString' as const, coordinates: [devices.features.find((f) => f.properties.id === linkFrom)!.geometry.coordinates, cursor] } }] : []),
        ...draft.map((p) => ({ type: 'Feature' as const, properties: { k: 'pt' }, geometry: { type: 'Point' as const, coordinates: p } })),
        ...guides.map((g) => ({ type: 'Feature' as const, properties: { k: g.kind }, geometry: { type: 'LineString' as const, coordinates: g.line } })),
        ...(snapMark ? [{ type: 'Feature' as const, properties: { k: 'snap' }, geometry: { type: 'Point' as const, coordinates: snapMark } }] : []),
        ...dims,
      ],
    }
  }, [tool, draft, cursor, guides, linking, linkFrom, devices, snapMark, drawing, editing, bmode, selectedIds, rooms, building])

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
    const mask: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[b.minX - big, b.minY - big], [b.maxX + big, b.minY - big], [b.maxX + big, b.maxY + big], [b.minX - big, b.maxY + big], [b.minX - big, b.minY - big]], close(o)] } }] }
    return { mask, grid: { type: 'FeatureCollection', features: lines } as GeoJSON.FeatureCollection }
  }, [focusOn, building])

  useEffect(() => {
    const m = mapRef.current?.getMap()
    if (!m || !baseStyle) return
    const bg = baseStyle.layers.find((l) => l.type === 'background')
    const apply = () => {
      baseStyle.layers.forEach((l) => { if (l.type !== 'background' && m.getLayer(l.id)) m.setLayoutProperty(l.id, 'visibility', focusOn ? 'none' : 'visible') })
      if (bg && m.getLayer(bg.id)) m.setPaintProperty(bg.id, 'background-color', focusOn ? '#ffffff' : ((bg.paint as Record<string, string> | undefined)?.['background-color'] ?? '#f8f4f0'))
      if (focusOn) { const b = bbox(building.outline as Pt[]); m.fitBounds([[b.minX, b.minY], [b.maxX, b.maxY]], { padding: { top: 70, left: 90, right: 70, bottom: 80 }, bearing: 0, pitch: 0, maxZoom: 21, duration: 600 }) }
    }
    if (m.isStyleLoaded()) apply(); else m.once('idle', apply)
  }, [focusOn, baseStyle]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!baseStyle) return <p style={{ padding: 16 }}>Memuat peta...</p>

  return (
    <>
    <button className={`map-ctl home-btn${focusOn ? " low" : ""}`} title="Kembali ke kampus Polines" aria-label="Kembali ke kampus Polines" onClick={() => { if (!editing && buildingId) { skipFly.current = true; setBuilding('') } mapRef.current?.flyTo({ ...HOME, duration: 1200 }) }}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 10v9.5h5v-6h3v6h5V10" /></svg>
    </button>
    <button className={`map-ctl north-btn${focusOn ? " low" : ""}`} title="Putar peta ke utara" aria-label="Putar peta ke utara" onClick={() => mapRef.current?.easeTo({ bearing: 0, pitch: 0, duration: 500 })}>
      <svg viewBox="0 0 24 24" width="26" height="26" style={{ transform: `rotate(${-bearing}deg)`, transition: 'transform 0.1s' }}>
        <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.35" />
        <path d="M12 3.5 15.2 12H8.8Z" fill="#e03131" />
        <path d="M12 20.5 8.8 12h6.4Z" fill="#868e96" />
        <circle cx="12" cy="12" r="1.2" fill="#fff" />
        <text x="12" y="2.9" textAnchor="middle" fontSize="5" fontWeight="700" fill="currentColor" stroke="#fff" strokeWidth="0.8" paintOrder="stroke">N</text>
      </svg>
    </button>
    {focusOn && <Ruler mapRef={mapRef} outline={building.outline as Pt[]} />}
    <Map
      ref={mapRef}
      initialViewState={overview ? { longitude: HOME.center[0], latitude: HOME.center[1], zoom: HOME.zoom } : { longitude: building.center[0], latitude: building.center[1], zoom: building.zoom }}
      mapStyle={baseStyle}
      minZoom={MIN_ZOOM}
      maxBounds={MAX_BOUNDS}
      maxZoom={22}
      interactiveLayerIds={editing ? (bmode && tool === 'select' ? ['bld-fill'] : ['devices', 'doors-hit', 'links-hit', 'rooms-fill', 'bld-fill']) : ['devices', 'bld-fill']}
      boxZoom={false}
      dragRotate={!focusOn}
      onClick={onClick}
      onMouseMove={onMouseMove}
      onMove={(e) => {
        view.center = [e.viewState.longitude, e.viewState.latitude]
        setBearing(e.viewState.bearing)
        // Zoom out manual cukup jauh dari gedung terpilih = otomatis ke ringkasan (kecuali sedang edit)
        if (!editing && buildingId && e.originalEvent && e.viewState.zoom < AUTO_OVERVIEW_ZOOM) { skipFly.current = true; setBuilding('') }
      }}
      onDblClick={drawing && poly ? (e) => { e.preventDefault(); finishPoly() } : undefined}
      doubleClickZoom={!(drawing && poly)}
      cursor={drawing || placing || linking || (editing && tool === 'door') ? 'crosshair' : hover ? 'pointer' : undefined}
      style={{ width: '100%', height: '100%' }}
    >
      {focusData && (
        <>
          <Source id="focus-mask" type="geojson" data={focusData.mask}>
            <Layer id="focus-mask-fill" type="fill" beforeId="bld-fill" paint={{ 'fill-color': '#dee2e6', 'fill-opacity': 1 }} />
          </Source>
          <Source id="focus-grid" type="geojson" data={focusData.grid}>
            <Layer id="focus-grid-minor" type="line" beforeId="bld-fill" minzoom={18} filter={['==', ['get', 'major'], false]} paint={{ 'line-color': '#adb5bd', 'line-width': 0.6, 'line-opacity': 0.7 }} />
            <Layer id="focus-grid-major" type="line" beforeId="bld-fill" filter={['==', ['get', 'major'], true]} paint={{ 'line-color': '#6c757d', 'line-width': 1, 'line-opacity': 0.8 }} />
          </Source>
        </>
      )}
      <Source id="buildings" type="geojson" data={buildingsData}>
        <Layer id="bld-fill" type="fill" filter={focusOn ? ['==', ['get', 'sel'], true] : ['has', 'id']} paint={{ 'fill-color': ['coalesce', ['get', 'color'], '#adb5bd'], 'fill-opacity': overview ? 0.85 : ['interpolate', ['linear'], ['zoom'], 17, 0.9, 18.5, 0.4] }} />
        <Layer id="floor-fill" type="fill" minzoom={FLOOR_ZOOM} filter={['==', ['get', 'sel'], true]} paint={{ 'fill-color': ['coalesce', ['get', 'floorColor'], '#ffec99'], 'fill-opacity': 0.95 }} />
        <Layer id="bld-line" type="line" filter={focusOn ? ['==', ['get', 'sel'], true] : ['has', 'id']} paint={{ 'line-color': ['case', ['get', 'focus'], '#e67700', '#495057'], 'line-width': ['case', ['get', 'active'], 2.5, 1.5], 'line-dasharray': [3, 2] }} />
        <Layer id="bld-label" type="symbol" filter={focusOn ? ['==', ['get', 'sel'], true] : ['has', 'id']} maxzoom={FLOOR_ZOOM} layout={{ 'text-field': ['get', 'name'], 'text-size': 14, 'text-font': ['Noto Sans Bold'] }} paint={{ 'text-color': '#212529', 'text-halo-color': '#fff', 'text-halo-width': 1.5 }} />
      </Source>

      <Source id="rooms" type="geojson" data={roomsData}>
        <Layer id="rooms-fill" type="fill" minzoom={FLOOR_ZOOM} filter={here}
          paint={{ 'fill-color': ['coalesce', ['get', 'color'], ['match', ['get', 'kind'], 'corridor', '#f1f3f5', 'stair', ['case', ['==', ['get', 'flat'], true], '#ffe8cc', ['==', ['get', 'dir'], 'down'], '#d0bfff', '#ffd8a8'], '#a5d8ff']], 'fill-opacity': ['case', ['==', ['get', 'kind'], 'void'], 0, ['has', 'ghostOf'], 0.55, 0.92] }} />
        <Layer id="rooms-line" type="line" minzoom={FLOOR_ZOOM} filter={here} paint={{ 'line-color': ['match', ['get', 'kind'], 'corridor', '#868e96', 'stair', ['case', ['==', ['get', 'dir'], 'down'], '#7048e8', '#d9480f'], 'void', '#495057', '#1971c2'], 'line-width': 1.2 }} />
        <Layer id="rooms-lock" type="line" minzoom={FLOOR_ZOOM} filter={['all', here, ['==', ['get', 'locked'], true]]} paint={{ 'line-color': '#495057', 'line-width': 2.5, 'line-dasharray': [1, 1] }} />
        <Layer id="rooms-hover" type="line" minzoom={FLOOR_ZOOM} filter={ids(hover ? [hover] : [])} paint={{ 'line-color': '#e8590c', 'line-width': 2, 'line-opacity': 0.7 }} />
        <Layer id="rooms-sel" type="line" minzoom={FLOOR_ZOOM} filter={ids(editing ? selectedIds : [])} paint={{ 'line-color': '#e8590c', 'line-width': 3 }} />
        <Layer id="rooms-label" type="symbol" minzoom={FLOOR_ZOOM} filter={['all', here, ['match', ['get', 'kind'], ['room', 'stair'], true, false]]}
          layout={{ 'text-field': ['get', 'name'], 'text-size': 11, 'text-font': ['Noto Sans Bold'], visibility: showLabels ? 'visible' : 'none' }} paint={{ 'text-color': '#0b4a8f' }} />
      </Source>

      <Source id="steps" type="geojson" data={stepsData}>
        <Layer id="stairs-steps" type="line" minzoom={FLOOR_ZOOM} filter={['all', here, ['!=', ['get', 'kind'], 'void']]} paint={{ 'line-color': ['case', ['==', ['get', 'dir'], 'down'], '#7048e8', '#d9480f'], 'line-width': 1.2 }} />
        <Layer id="void-x" type="line" minzoom={FLOOR_ZOOM} filter={['all', here, ['==', ['get', 'kind'], 'void']]} paint={{ 'line-color': '#495057', 'line-width': 1.2 }} />
      </Source>

      <Source id="draft" type="geojson" data={draftData}>
        <Layer id="draft-line" type="line" filter={['==', ['get', 'k'], 'draft']} paint={{ 'line-color': '#e8590c', 'line-width': 2, 'line-dasharray': [2, 2] }} />
        <Layer id="guide-align" type="line" filter={['==', ['get', 'k'], 'align']} paint={{ 'line-color': '#e8590c', 'line-width': 1, 'line-dasharray': [4, 3] }} />
        <Layer id="guide-size" type="line" filter={['==', ['get', 'k'], 'size']} paint={{ 'line-color': '#ae3ec9', 'line-width': 3 }} />
        <Layer id="snap-mark" type="circle" filter={['==', ['get', 'k'], 'snap']} paint={{ 'circle-radius': 8, 'circle-color': '#12b886', 'circle-opacity': 0.15, 'circle-stroke-width': 2, 'circle-stroke-color': '#12b886' }} />
        <Layer id="draft-dim" type="symbol" filter={['==', ['get', 'k'], 'dim']} layout={{ 'text-field': ['get', 'text'], 'text-size': 12, 'text-font': ['Noto Sans Bold'], 'text-offset': [0.8, -1], 'text-anchor': 'left', 'text-allow-overlap': true }} paint={{ 'text-color': '#d9480f', 'text-halo-color': '#fff', 'text-halo-width': 2 }} />
        <Layer id="draft-pt" type="circle" filter={['==', ['get', 'k'], 'pt']} paint={{ 'circle-radius': 5, 'circle-color': '#e8590c', 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' }} />
      </Source>
      <Source id="links" type="geojson" data={linksData}>
        <Layer id="links-hit" type="line" paint={{ 'line-width': 14, 'line-opacity': 0 }} />
        <Layer id="links-sel" type="line" filter={ids(editing ? selectedIds : [])} paint={{ 'line-width': 7, 'line-color': '#e8590c', 'line-opacity': 0.5 }} />
        <Layer id="links-wired" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: showLinks ? 'visible' : 'none' }} filter={['!=', ['get', 'kind'], 'wireless']} paint={{ 'line-width': 2.5, 'line-color': ['match', ['get', 'kind'], 'fiber', '#f08c00', '#495057'] }} />
        <Layer id="links-wireless" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: showLinks ? 'visible' : 'none' }} filter={['==', ['get', 'kind'], 'wireless']} paint={{ 'line-width': 2.5, 'line-color': '#1c7ed6', 'line-dasharray': [2, 2] }} />
        <Layer id="links-label" type="symbol" minzoom={18.5} layout={{ 'symbol-placement': 'line', 'text-field': ['get', 'text'], 'text-size': 10, 'text-offset': [0, -0.9], 'text-padding': 4, 'text-font': ['Noto Sans Bold'], visibility: showLabels && showLinks ? 'visible' : 'none' }} paint={{ 'text-color': '#495057', 'text-halo-color': '#fff', 'text-halo-width': 2.5 }} />
      </Source>
      <EditorLayer />
      <LinkLayer />
      {editing && <Collaborators />}
      <Marquee />

      <Source id="doors" type="geojson" data={doorsData}>
        <Layer id="doors-hit" type="line" minzoom={FLOOR_ZOOM} paint={{ 'line-width': 16, 'line-opacity': 0 }} />
        <Layer id="doors-sel" type="line" minzoom={FLOOR_ZOOM} filter={ids(editing ? selectedIds : [])} paint={{ 'line-width': 10, 'line-color': '#e8590c', 'line-opacity': 0.5 }} />
        <Layer id="doors-line" type="line" minzoom={FLOOR_ZOOM} layout={{ 'line-cap': 'butt' }} paint={{ 'line-width': 5, 'line-color': '#8d5524' }} />
      </Source>

      <Source id="door-swing" type="geojson" data={swingData}>
        <Layer id="door-arc" type="fill" minzoom={FLOOR_ZOOM} filter={['==', ['get', 'k'], 'arc']} paint={{ 'fill-color': '#8d5524', 'fill-opacity': 0.12 }} />
        <Layer id="door-arc-line" type="line" minzoom={FLOOR_ZOOM} filter={['==', ['get', 'k'], 'arc']} paint={{ 'line-color': '#8d5524', 'line-width': 0.8, 'line-dasharray': [2, 2] }} />
        <Layer id="door-leaf" type="line" minzoom={FLOOR_ZOOM} filter={['==', ['get', 'k'], 'leaf']} layout={{ 'line-cap': 'butt' }} paint={{ 'line-color': '#8d5524', 'line-width': 3 }} />
      </Source>

      <Source id="devices" type="geojson" data={visibleDevices}>
        <Layer id="devices" type="circle" minzoom={FLOOR_ZOOM} paint={{
          'circle-radius': ['case', ['==', ['get', 'id'], selectedId ?? ''], 10, 7],
          'circle-color': deviceColor as unknown as string,
          'circle-stroke-width': 2,
          'circle-stroke-color': ['case', ['==', ['get', 'status'], 'down'], '#e03131', '#ffffff'],
        }} />
        <Layer id="devices-sel" type="circle" filter={ids(editing ? selectedIds : [])} paint={{ 'circle-radius': 13, 'circle-color': '#ffffff', 'circle-opacity': 0, 'circle-stroke-width': 3, 'circle-stroke-color': '#e8590c' }} />
        <Layer id="devices-label" type="symbol" minzoom={18.5} layout={{ 'text-field': ['get', 'name'], 'text-size': 10, 'text-offset': [0, 1.4], 'text-font': ['Noto Sans Bold'], visibility: showLabels ? 'visible' : 'none' }} paint={{ 'text-color': '#343a40', 'text-halo-color': '#fff', 'text-halo-width': 1.5 }} />
      </Source>

      {selected && selected.properties.building === building.id && selected.properties.level === level && (
        <Popup longitude={selected.geometry.coordinates[0]} latitude={selected.geometry.coordinates[1]} onClose={() => select(null)} closeOnClick={false}>
          <b>{selected.properties.name}</b>
          <div>Jenis: {selected.properties.type}</div>
          <div>IP: {selected.properties.ip}</div>
          <div>Ruang: {selected.properties.room}</div>
          <div>Status: {selected.properties.status}</div>
          {selected.properties.model && <div>Model: {selected.properties.model}</div>}
          {selected.properties.mac && <div>MAC: {selected.properties.mac}</div>}
          {selected.properties.notes && <div>{selected.properties.notes}</div>}
        </Popup>
      )}
    </Map>
    </>
  )
}
