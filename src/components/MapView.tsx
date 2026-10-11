import { useMemo } from 'react'
import Map, { Layer, Popup, Source, type MapLayerMouseEvent } from 'react-map-gl/maplibre'
import type { StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useMapStore } from '../store'
import type { Building, Devices, Rooms } from '../types'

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

const deviceColor = ['match', ['get', 'type'], 'router', '#d9480f', 'switch', '#1971c2', 'ap', '#2f9e44', '#868e96'] as const

export default function MapView({ building, rooms, devices }: { building: Building; rooms: Rooms; devices: Devices }) {
  const { level, selectedId, types, select } = useMapStore()

  // Filter sisi klien per lantai + jenis, sama seperti peta indoor yang hanya menampilkan 1 lantai aktif
  const visibleDevices = useMemo<Devices>(
    () => ({ ...devices, features: devices.features.filter((f) => f.properties.level === level && types[f.properties.type]) }),
    [devices, level, types],
  )
  const selected = devices.features.find((f) => f.properties.id === selectedId)

  const onClick = (e: MapLayerMouseEvent) => {
    const f = e.features?.[0]
    select(f ? (f.properties?.id as string) : null)
  }

  return (
    <Map
      initialViewState={{ longitude: building.center[0], latitude: building.center[1], zoom: building.zoom }}
      mapStyle={baseStyle}
      maxZoom={22}
      interactiveLayerIds={['devices']}
      onClick={onClick}
      style={{ width: '100%', height: '100%' }}
    >
      <Source id="rooms" type="geojson" data={rooms}>
        <Layer id="rooms-fill" type="fill" filter={['==', ['get', 'level'], level]}
          paint={{ 'fill-color': ['match', ['get', 'kind'], 'corridor', '#ffffff', '#dbe4ff'], 'fill-opacity': 0.9 }} />
        <Layer id="rooms-line" type="line" filter={['==', ['get', 'level'], level]} paint={{ 'line-color': '#5c7cfa', 'line-width': 1 }} />
        <Layer id="rooms-label" type="symbol" filter={['all', ['==', ['get', 'level'], level], ['==', ['get', 'kind'], 'room']]}
          layout={{ 'text-field': ['get', 'name'], 'text-size': 11, 'text-font': ['Open Sans Semibold'] }} paint={{ 'text-color': '#364fc7' }} />
      </Source>

      <Source id="devices" type="geojson" data={visibleDevices}>
        <Layer id="devices" type="circle" paint={{
          'circle-radius': ['case', ['==', ['get', 'id'], selectedId ?? ''], 10, 7],
          'circle-color': deviceColor as unknown as string,
          'circle-stroke-width': 2,
          'circle-stroke-color': ['case', ['==', ['get', 'status'], 'down'], '#e03131', '#ffffff'],
        }} />
      </Source>

      {selected && selected.properties.level === level && (
        <Popup longitude={selected.geometry.coordinates[0]} latitude={selected.geometry.coordinates[1]} onClose={() => select(null)} closeOnClick={false}>
          <b>{selected.properties.name}</b>
          <div>Jenis: {selected.properties.type}</div>
          <div>IP: {selected.properties.ip}</div>
          <div>Ruang: {selected.properties.room}</div>
          <div>Status: {selected.properties.status}</div>
        </Popup>
      )}
    </Map>
  )
}
