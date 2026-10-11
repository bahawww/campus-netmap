import { useEffect, useMemo, useRef, useState } from 'react'
import Map, { Layer, Popup, Source, type MapLayerMouseEvent, type MapRef } from 'react-map-gl/maplibre'
import type { FilterSpecification, StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useMapStore } from '../store'
import { useEditor, justDragged, snapPoint, gridPt, view, usePointer } from '../editorStore'
import { angleDeg, bbox, close, distM, linkPath, open, orthoPt, pathM, rectRing, sizeM, squarePt, type Guide, type Pt } from '../geo'
import type { Building, Devices, Link, Rooms } from '../types'
import EditorLayer from './EditorLayer'
import Marquee from './Marquee'
import LinkLayer from './LinkLayer'

// Basemap OSM tipis supaya denah indoor tetap jadi fokus
const baseStyle: StyleSpecification = {
  version: 8,
  glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
  sources: {
    osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© OpenStreetMap' },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#eef1f5' } },
    { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-opacity': 0.35 } },
  ],
}

const deviceColor = ['match', ['get', 'type'], 'router', '#d9480f', 'switch', '#1971c2', 'ap', '#2f9e44', 'server', '#7048e8', '#868e96'] as const
// Di bawah zoom ini yang tampil gedung; makin dekat, lantai/ruangan/perangkat muncul
const FLOOR_ZOOM = 17.5
// Peta dikunci dalam radius 1 km dari Politeknik Negeri Semarang (110.43417, -7.05281); batas ini juga membatasi zoom out
const MAX_BOUNDS: [number, number, number, number] = [110.425116, -7.061854, 110.443224, -7.043766]
const MIN_ZOOM = 14
const HOME = { center: [110.43417, -7.05281] as [number, number], zoom: 17 } // tampilan awal: kampus Polines
const ids = (a: string[]): FilterSpecification => ['in', ['get', 'id'], ['literal', a]]

export default function MapView({ buildings, rooms, devices, links }: { buildings: Building[]; rooms: Rooms; devices: Devices; links: Link[] }) {
  const { level, buildingId, selectedId, types, select, setBuilding, showLinks, showLabels } = useMapStore()
  const building = buildings.find((b) => b.id === buildingId) ?? buildings[0]
  const { editing, mode, tool, draft, cursor, selectedIds, guides, select: selectRooms, toggle, mapClick, setCursor, setGuides, finishPoly, linkFrom, linkClick, snapMark, fit, setSnap } = useEditor()
  const [hover, setHover] = useState<string | null>(null)
  const drawing = editing && (tool === 'rect' || tool === 'poly' || tool === 'brect' || tool === 'bpoly' || tool === 'ruler')
  const poly = tool === 'poly' || tool === 'bpoly'
  const bmode = editing && mode === 'building'
  const placing = editing && tool === 'device'
  const linking = editing && tool === 'link'
  const mapRef = useRef<MapRef>(null)

  // Pindah gedung: terbang ke gedung itu
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; view.center = building.center; return }
    mapRef.current?.flyTo({ center: building.center, zoom: building.zoom })
  }, [building.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const here: FilterSpecification = ['all', ['==', ['get', 'building'], building.id], ['==', ['get', 'level'], level]]

  // Filter sisi klien per gedung + lantai + jenis, sama seperti peta indoor yang hanya menampilkan 1 lantai aktif
  const visibleDevices = useMemo<Devices>(
    () => ({ ...devices, features: devices.features.filter((f) => f.properties.building === building.id && f.properties.level === level && (editing || types[f.properties.type])) }),
    [devices, building.id, level, types, editing],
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
  const buildingsData = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: buildings.map((b) => ({ type: 'Feature' as const, properties: { id: b.id, name: b.name, active: b.id === building.id }, geometry: { type: 'Polygon' as const, coordinates: [close(b.outline)] } })),
  }), [buildings, building.id])
  const selected = devices.features.find((f) => f.properties.id === selectedId)

  // Titik bidik kursor: OSNAP/garis bantu/grid, atau dikunci ortho (Shift/F8) dan persegi (Shift saat kotak)
  const aim = (e: MapLayerMouseEvent): { p: Pt; guides: Guide[]; label: string; mark: Pt | null } => {
    const raw: Pt = [e.lngLat.lng, e.lngLat.lat]
    const st = useEditor.getState()
    const shift = e.originalEvent.shiftKey
    if (drawing && st.draft.length) {
      if (st.tool === 'rect' || st.tool === 'brect') { if (shift) return { p: squarePt(st.draft[0], raw), guides: [], label: 'Persegi', mark: null } }
      else if ((st.ortho || shift) && !(st.tool === 'ruler' && st.draft.length !== 1)) return { p: orthoPt(st.draft[st.draft.length - 1], raw), guides: [], label: 'Ortho', mark: null }
    }
    if (placing) return { p: gridPt(raw), guides: [], label: '', mark: null }
    return snapPoint(raw, e.target.getZoom())
  }

  const onClick = (e: MapLayerMouseEvent) => {
    const feats = e.features ?? []
    const dev = feats.find((x) => x.layer.id === 'devices')
    const bf = feats.find((x) => x.layer.id === 'bld-fill')
    const f = dev ?? feats.find((x) => x.layer.id === 'links-hit') ?? feats.find((x) => x.layer.id === 'rooms-fill')
    const id = f?.properties?.id as string | undefined
    if (!editing) {
      if (dev) return select(id ?? null)
      if (bf && e.target.getZoom() < FLOOR_ZOOM) return setBuilding(bf.properties?.id as string) // klik gedung dari jauh = zoom ke gedung itu
      return select(null)
    }
    if (justDragged()) return
    if (bmode && tool === 'select') return bf && bf.properties?.id !== building.id ? setBuilding(bf.properties?.id as string) : undefined
    if (linking) return dev ? linkClick(dev.properties?.id as string) : undefined
    if (tool === 'select') {
      if (!id && bf && bf.properties?.id !== building.id) return setBuilding(bf.properties?.id as string) // klik gedung lain = pindah ke gedung itu
      if (e.originalEvent.shiftKey && id) toggle(id)
      else selectRooms(id ? [id] : [])
    } else mapClick(aim(e).p)
  }

  const onMouseMove = (e: MapLayerMouseEvent) => {
    usePointer.setState({ p: [e.lngLat.lng, e.lngLat.lat] })
    if (editing && tool === 'select') {
      const feats = e.features ?? []
      const h = feats.find((x) => x.layer.id === 'devices') ?? feats.find((x) => x.layer.id === 'rooms-fill')
      setHover((h?.properties?.id as string | undefined) ?? null)
    } else if (hover) setHover(null)
    if (linking) return linkFrom ? setCursor([e.lngLat.lng, e.lngLat.lat]) : undefined
    if (!drawing) return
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
    const line = tool === 'ruler' ? (draft.length >= 2 ? draft : cursor ? [...draft, cursor] : []) : tool === 'rect' || tool === 'brect' ? (draft[0] && cursor ? [...rectRing(draft[0], cursor), rectRing(draft[0], cursor)[0]] : []) : [...draft, ...(cursor ? [cursor] : [])]
    const dim = (p: Pt, text: string) => ({ type: 'Feature' as const, properties: { k: 'dim', text }, geometry: { type: 'Point' as const, coordinates: p } })
    const dims = []
    if (drawing && draft.length) {
      const last = draft[draft.length - 1]
      if (tool === 'ruler' && draft.length >= 2) dims.push(dim(draft[1], `${distM(draft[0], draft[1]).toFixed(2)} m`))
      else if (cursor && (tool === 'rect' || tool === 'brect')) dims.push(dim(cursor, `${distM(draft[0], [cursor[0], draft[0][1]]).toFixed(2)} × ${distM(draft[0], [draft[0][0], cursor[1]]).toFixed(2)} m`))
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

  return (
    <>
    <button className="home-btn" title="Kembali ke kampus Polines" onClick={() => mapRef.current?.flyTo({ ...HOME, duration: 1200 })}>⌂ Polines</button>
    <Map
      ref={mapRef}
      initialViewState={{ longitude: building.center[0], latitude: building.center[1], zoom: building.zoom }}
      mapStyle={baseStyle}
      minZoom={MIN_ZOOM}
      maxBounds={MAX_BOUNDS}
      maxZoom={22}
      interactiveLayerIds={editing ? (bmode && tool === 'select' ? ['bld-fill'] : ['devices', 'links-hit', 'rooms-fill', 'bld-fill']) : ['devices', 'bld-fill']}
      boxZoom={false}
      onClick={onClick}
      onMouseMove={onMouseMove}
      onMove={(e) => { view.center = [e.viewState.longitude, e.viewState.latitude] }}
      onDblClick={drawing && poly ? (e) => { e.preventDefault(); finishPoly() } : undefined}
      doubleClickZoom={!(drawing && poly)}
      cursor={drawing || placing || linking ? 'crosshair' : hover ? 'pointer' : undefined}
      style={{ width: '100%', height: '100%' }}
    >
      <Source id="buildings" type="geojson" data={buildingsData}>
        <Layer id="bld-fill" type="fill" paint={{ 'fill-color': ['case', ['get', 'active'], '#bac8ff', '#ced4da'], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 17, 0.9, 18.5, 0.3] }} />
        <Layer id="bld-line" type="line" paint={{ 'line-color': ['case', ['get', 'active'], '#364fc7', '#868e96'], 'line-width': ['case', ['get', 'active'], 2.5, 1.5], 'line-dasharray': [3, 2] }} />
        <Layer id="bld-label" type="symbol" maxzoom={FLOOR_ZOOM} layout={{ 'text-field': ['get', 'name'], 'text-size': 14, 'text-font': ['Open Sans Semibold'] }} paint={{ 'text-color': '#1c2b6b', 'text-halo-color': '#fff', 'text-halo-width': 1.5 }} />
      </Source>

      <Source id="rooms" type="geojson" data={rooms}>
        <Layer id="rooms-fill" type="fill" minzoom={FLOOR_ZOOM} filter={here}
          paint={{ 'fill-color': ['match', ['get', 'kind'], 'corridor', '#ffffff', '#dbe4ff'], 'fill-opacity': 0.9 }} />
        <Layer id="rooms-line" type="line" minzoom={FLOOR_ZOOM} filter={here} paint={{ 'line-color': '#5c7cfa', 'line-width': 1 }} />
        <Layer id="rooms-lock" type="line" minzoom={FLOOR_ZOOM} filter={['all', here, ['==', ['get', 'locked'], true]]} paint={{ 'line-color': '#495057', 'line-width': 2.5, 'line-dasharray': [1, 1] }} />
        <Layer id="rooms-hover" type="line" minzoom={FLOOR_ZOOM} filter={ids(hover ? [hover] : [])} paint={{ 'line-color': '#e8590c', 'line-width': 2, 'line-opacity': 0.7 }} />
        <Layer id="rooms-sel" type="line" minzoom={FLOOR_ZOOM} filter={ids(editing ? selectedIds : [])} paint={{ 'line-color': '#e8590c', 'line-width': 3 }} />
        <Layer id="rooms-label" type="symbol" minzoom={FLOOR_ZOOM} filter={['all', here, ['==', ['get', 'kind'], 'room']]}
          layout={{ 'text-field': ['get', 'name'], 'text-size': 11, 'text-font': ['Open Sans Semibold'], visibility: showLabels ? 'visible' : 'none' }} paint={{ 'text-color': '#364fc7' }} />
      </Source>

      <Source id="draft" type="geojson" data={draftData}>
        <Layer id="draft-line" type="line" filter={['==', ['get', 'k'], 'draft']} paint={{ 'line-color': '#e8590c', 'line-width': 2, 'line-dasharray': [2, 2] }} />
        <Layer id="guide-align" type="line" filter={['==', ['get', 'k'], 'align']} paint={{ 'line-color': '#e8590c', 'line-width': 1, 'line-dasharray': [4, 3] }} />
        <Layer id="guide-size" type="line" filter={['==', ['get', 'k'], 'size']} paint={{ 'line-color': '#ae3ec9', 'line-width': 3 }} />
        <Layer id="snap-mark" type="circle" filter={['==', ['get', 'k'], 'snap']} paint={{ 'circle-radius': 8, 'circle-color': '#12b886', 'circle-opacity': 0.15, 'circle-stroke-width': 2, 'circle-stroke-color': '#12b886' }} />
        <Layer id="draft-dim" type="symbol" filter={['==', ['get', 'k'], 'dim']} layout={{ 'text-field': ['get', 'text'], 'text-size': 12, 'text-font': ['Open Sans Semibold'], 'text-offset': [0.8, -1], 'text-anchor': 'left', 'text-allow-overlap': true }} paint={{ 'text-color': '#d9480f', 'text-halo-color': '#fff', 'text-halo-width': 2 }} />
        <Layer id="draft-pt" type="circle" filter={['==', ['get', 'k'], 'pt']} paint={{ 'circle-radius': 5, 'circle-color': '#e8590c', 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' }} />
      </Source>
      <Source id="links" type="geojson" data={linksData}>
        <Layer id="links-hit" type="line" paint={{ 'line-width': 14, 'line-opacity': 0 }} />
        <Layer id="links-label" type="symbol" minzoom={18.5} layout={{ 'symbol-placement': 'line', 'text-field': ['get', 'text'], 'text-size': 10, 'text-font': ['Open Sans Semibold'], visibility: showLabels && showLinks ? 'visible' : 'none' }} paint={{ 'text-color': '#495057', 'text-halo-color': '#fff', 'text-halo-width': 1.5 }} />
        <Layer id="links-sel" type="line" filter={ids(editing ? selectedIds : [])} paint={{ 'line-width': 7, 'line-color': '#e8590c', 'line-opacity': 0.5 }} />
        <Layer id="links-wired" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: showLinks ? 'visible' : 'none' }} filter={['!=', ['get', 'kind'], 'wireless']} paint={{ 'line-width': 2.5, 'line-color': ['match', ['get', 'kind'], 'fiber', '#f08c00', '#495057'] }} />
        <Layer id="links-wireless" type="line" minzoom={FLOOR_ZOOM} layout={{ visibility: showLinks ? 'visible' : 'none' }} filter={['==', ['get', 'kind'], 'wireless']} paint={{ 'line-width': 2.5, 'line-color': '#1c7ed6', 'line-dasharray': [2, 2] }} />
      </Source>
      <EditorLayer />
      <LinkLayer />
      <Marquee />

      <Source id="devices" type="geojson" data={visibleDevices}>
        <Layer id="devices" type="circle" minzoom={FLOOR_ZOOM} paint={{
          'circle-radius': ['case', ['==', ['get', 'id'], selectedId ?? ''], 10, 7],
          'circle-color': deviceColor as unknown as string,
          'circle-stroke-width': 2,
          'circle-stroke-color': ['case', ['==', ['get', 'status'], 'down'], '#e03131', '#ffffff'],
        }} />
        <Layer id="devices-sel" type="circle" filter={ids(editing ? selectedIds : [])} paint={{ 'circle-radius': 13, 'circle-color': '#ffffff', 'circle-opacity': 0, 'circle-stroke-width': 3, 'circle-stroke-color': '#e8590c' }} />
        <Layer id="devices-label" type="symbol" minzoom={18.5} layout={{ 'text-field': ['get', 'name'], 'text-size': 10, 'text-offset': [0, 1.4], 'text-font': ['Open Sans Semibold'], visibility: showLabels ? 'visible' : 'none' }} paint={{ 'text-color': '#343a40', 'text-halo-color': '#fff', 'text-halo-width': 1.5 }} />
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
