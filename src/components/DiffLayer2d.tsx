import { useMemo } from 'react'
import { Layer, Source } from 'react-map-gl/maplibre'
import type { Data } from '../dataStore'
import type { DiffLookup, DiffStatus } from '../diff'
import { close, linkPath, type Pt } from '../geo'
import type { MapPalette } from '../mapPalette'

const FLOOR_ZOOM = 17.5

interface DiffLayer2dProps {
  curData: Data
  oldData: Data
  lookup: DiffLookup
  pal: MapPalette
  buildingId: string
  level: number
  levels: Record<string, number>
  overview: boolean
  showOthers: boolean
  visible: boolean
}

export default function DiffLayer2d({
  curData, oldData, lookup, pal, buildingId, level, levels, overview, showOthers, visible,
}: DiffLayer2dProps) {
  const fc = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!visible) return { type: 'FeatureCollection', features: [] }
    const activeBid = buildingId || curData.buildings[0]?.id || ''
    const levelOf = (bid: string) => {
      if (overview) return 0
      if (!showOthers || bid === activeBid) return level
      const l = levels[bid] ?? 0
      const b = curData.buildings.find((x) => x.id === bid) ?? oldData.buildings.find((x) => x.id === bid)
      return b?.floors.some((f) => f.level === l) ? l : 0
    }
    const onFloor = (p: { building: string; level: number }) =>
      p.level === levelOf(p.building) && (overview || showOthers || p.building === activeBid)

    const features: GeoJSON.Feature[] = []
    const pushBld = (b: Data['buildings'][number], status: DiffStatus) => {
      features.push({
        type: 'Feature',
        properties: { kind: 'building', status, label: b.name },
        geometry: { type: 'Polygon', coordinates: [close(b.outline), ...(b.holes ?? []).map(close)] },
      })
    }
    for (const b of curData.buildings) {
      const st = lookup.buildings.get(b.id)
      if (st === 'added' || st === 'modified') pushBld(b, st)
    }
    for (const b of oldData.buildings) {
      if (lookup.buildings.get(b.id) === 'removed') pushBld(b, 'removed')
    }

    for (const r of curData.rooms.features) {
      const st = lookup.rooms.get(r.properties.id)
      if ((st === 'added' || st === 'modified') && onFloor(r.properties)) {
        features.push({ type: 'Feature', properties: { kind: 'room', status: st, label: r.properties.name }, geometry: r.geometry })
      }
    }
    for (const r of oldData.rooms.features) {
      if (lookup.rooms.get(r.properties.id) === 'removed' && onFloor(r.properties)) {
        features.push({ type: 'Feature', properties: { kind: 'room', status: 'removed', label: r.properties.name }, geometry: r.geometry })
      }
    }

    for (const d of curData.doors.features) {
      const st = lookup.doors.get(d.properties.id)
      if ((st === 'added' || st === 'modified') && onFloor(d.properties)) {
        features.push({ type: 'Feature', properties: { kind: 'door', status: st }, geometry: d.geometry })
      }
    }
    for (const d of oldData.doors.features) {
      if (lookup.doors.get(d.properties.id) === 'removed' && onFloor(d.properties)) {
        features.push({ type: 'Feature', properties: { kind: 'door', status: 'removed' }, geometry: d.geometry })
      }
    }

    const curDevById = new Map(curData.devices.features.map((f) => [f.properties.id, f]))
    const oldDevById = new Map(oldData.devices.features.map((f) => [f.properties.id, f]))
    for (const l of curData.links) {
      const st = lookup.links.get(l.id)
      if (st !== 'added' && st !== 'modified') continue
      const a = curDevById.get(l.a), b = curDevById.get(l.b)
      if (!a || !b || (!onFloor(a.properties) && !onFloor(b.properties))) continue
      if (a.properties.building === b.properties.building && a.properties.level !== b.properties.level) continue
      features.push({
        type: 'Feature',
        properties: { kind: 'link', status: st },
        geometry: { type: 'LineString', coordinates: linkPath(l, a.geometry.coordinates as Pt, b.geometry.coordinates as Pt) },
      })
    }
    for (const l of oldData.links) {
      if (lookup.links.get(l.id) !== 'removed') continue
      const a = oldDevById.get(l.a), b = oldDevById.get(l.b)
      if (!a || !b || (!onFloor(a.properties) && !onFloor(b.properties))) continue
      if (a.properties.building === b.properties.building && a.properties.level !== b.properties.level) continue
      features.push({
        type: 'Feature',
        properties: { kind: 'link', status: 'removed' },
        geometry: { type: 'LineString', coordinates: linkPath(l, a.geometry.coordinates as Pt, b.geometry.coordinates as Pt) },
      })
    }

    for (const d of curData.devices.features) {
      const st = lookup.devices.get(d.properties.id)
      if ((st === 'added' || st === 'modified') && onFloor(d.properties)) {
        features.push({ type: 'Feature', properties: { kind: 'device', status: st, label: d.properties.name }, geometry: d.geometry })
      }
    }
    for (const d of oldData.devices.features) {
      if (lookup.devices.get(d.properties.id) === 'removed' && onFloor(d.properties)) {
        features.push({ type: 'Feature', properties: { kind: 'device', status: 'removed', label: d.properties.name }, geometry: d.geometry })
      }
    }

    return { type: 'FeatureCollection', features }
  }, [visible, curData, oldData, lookup, buildingId, level, levels, overview, showOthers])

  if (!visible) return null

  return (
    <Source id="diff-2d" type="geojson" data={fc}>
      <Layer
        id="diff-bld-fill"
        type="fill"
        maxzoom={FLOOR_ZOOM}
        filter={['==', ['get', 'kind'], 'building']}
        paint={{
          'fill-color': ['match', ['get', 'status'], 'added', pal.diff.addedFill, 'modified', pal.diff.modifiedFill, pal.diff.removedFill],
          'fill-opacity': ['case', ['==', ['get', 'status'], 'removed'], 0.28, 0.2],
        }}
      />
      <Layer
        id="diff-bld-line"
        type="line"
        maxzoom={FLOOR_ZOOM}
        filter={['all', ['==', ['get', 'kind'], 'building'], ['!=', ['get', 'status'], 'removed']]}
        paint={{
          'line-color': ['match', ['get', 'status'], 'added', pal.diff.added, pal.diff.modified],
          'line-width': 3,
        }}
      />
      <Layer
        id="diff-bld-removed"
        type="line"
        maxzoom={FLOOR_ZOOM}
        filter={['all', ['==', ['get', 'kind'], 'building'], ['==', ['get', 'status'], 'removed']]}
        paint={{
          'line-color': pal.diff.removed,
          'line-width': 2.5,
          'line-dasharray': [4, 3],
        }}
      />
      <Layer
        id="diff-room-fill"
        type="fill"
        minzoom={FLOOR_ZOOM}
        filter={['==', ['get', 'kind'], 'room']}
        paint={{
          'fill-color': ['match', ['get', 'status'], 'added', pal.diff.addedFill, 'modified', pal.diff.modifiedFill, pal.diff.removedFill],
          'fill-opacity': ['case', ['==', ['get', 'status'], 'removed'], 0.24, 0.34],
        }}
      />
      <Layer
        id="diff-room-line"
        type="line"
        minzoom={FLOOR_ZOOM}
        filter={['all', ['==', ['get', 'kind'], 'room'], ['!=', ['get', 'status'], 'removed']]}
        paint={{
          'line-color': ['match', ['get', 'status'], 'added', pal.diff.added, pal.diff.modified],
          'line-width': 2.5,
        }}
      />
      <Layer
        id="diff-room-removed"
        type="line"
        minzoom={FLOOR_ZOOM}
        filter={['all', ['==', ['get', 'kind'], 'room'], ['==', ['get', 'status'], 'removed']]}
        paint={{
          'line-color': pal.diff.removed,
          'line-width': 2.2,
          'line-dasharray': [4, 3],
        }}
      />
      <Layer
        id="diff-door-line"
        type="line"
        minzoom={FLOOR_ZOOM}
        filter={['all', ['==', ['get', 'kind'], 'door'], ['!=', ['get', 'status'], 'removed']]}
        paint={{
          'line-color': ['match', ['get', 'status'], 'added', pal.diff.added, pal.diff.modified],
          'line-width': 6,
        }}
      />
      <Layer
        id="diff-door-removed"
        type="line"
        minzoom={FLOOR_ZOOM}
        filter={['all', ['==', ['get', 'kind'], 'door'], ['==', ['get', 'status'], 'removed']]}
        paint={{
          'line-color': pal.diff.removed,
          'line-width': 5,
          'line-dasharray': [2, 2],
        }}
      />
      <Layer
        id="diff-link-line"
        type="line"
        minzoom={FLOOR_ZOOM}
        filter={['all', ['==', ['get', 'kind'], 'link'], ['!=', ['get', 'status'], 'removed']]}
        paint={{
          'line-color': ['match', ['get', 'status'], 'added', pal.diff.added, pal.diff.modified],
          'line-width': 4,
          'line-opacity': 0.9,
        }}
      />
      <Layer
        id="diff-link-removed"
        type="line"
        minzoom={FLOOR_ZOOM}
        filter={['all', ['==', ['get', 'kind'], 'link'], ['==', ['get', 'status'], 'removed']]}
        paint={{
          'line-color': pal.diff.removed,
          'line-width': 3.5,
          'line-dasharray': [3, 2],
          'line-opacity': 0.9,
        }}
      />
      <Layer
        id="diff-dev-ring"
        type="circle"
        minzoom={FLOOR_ZOOM}
        filter={['all', ['==', ['get', 'kind'], 'device'], ['!=', ['get', 'status'], 'removed']]}
        paint={{
          'circle-radius': 15,
          'circle-color': ['match', ['get', 'status'], 'added', pal.diff.added, pal.diff.modified],
          'circle-opacity': 0.24,
          'circle-stroke-width': 2.5,
          'circle-stroke-color': ['match', ['get', 'status'], 'added', pal.diff.added, pal.diff.modified],
        }}
      />
      <Layer
        id="diff-dev-removed"
        type="circle"
        minzoom={FLOOR_ZOOM}
        filter={['all', ['==', ['get', 'kind'], 'device'], ['==', ['get', 'status'], 'removed']]}
        paint={{
          'circle-radius': 13,
          'circle-color': pal.diff.removedFill,
          'circle-opacity': 0.55,
          'circle-stroke-width': 2.5,
          'circle-stroke-color': pal.diff.removed,
        }}
      />
      <Layer
        id="diff-removed-label"
        type="symbol"
        minzoom={18}
        filter={['all', ['==', ['get', 'status'], 'removed'], ['in', ['get', 'kind'], ['literal', ['device', 'room']]]]}
        layout={{
          'text-field': ['get', 'label'],
          'text-size': 11,
          'text-offset': [0, 1.5],
          'text-font': ['PlusJakartaSans-Bold'],
        }}
        paint={{
          'text-color': pal.diff.removed,
          'text-halo-color': pal.room.halo,
          'text-halo-width': 1.5,
        }}
      />
    </Source>
  )
}
