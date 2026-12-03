import { useMemo } from 'react'
import { Layer, Source } from 'react-map-gl/maplibre'
import { useDataStore } from '../dataStore'
import { useEditor } from '../editorStore'
import { onionOutline, onionRooms, useOnion } from '../floorOps'
import { close } from '../geo'
import { MAP } from '../mapPalette'
import { useMapStore } from '../store'
import { useTheme } from '../theme'

// Onion skin: ruangan + bentuk lantai di bawah sebagai garis putus-putus saat mengedit ruangan di 2D (patokan menjiplak denah)
export default function OnionLayer() {
  const on = useOnion((s) => s.on)
  const editing = useEditor((s) => s.editing)
  const mode = useEditor((s) => s.mode)
  const data = useDataStore((s) => s.data)
  const bid = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  const dark = useTheme((s) => s.dark)
  const pal = dark ? MAP.dark : MAP.light
  const fc = useMemo<GeoJSON.FeatureCollection | null>(() => {
    const outline = onionOutline() // null bila mati / bukan mode ruangan / 3D / tanpa lantai bawah
    if (!outline) return null
    const rings = onionRooms()
    return { type: 'FeatureCollection', features: [...rings, outline].map((r) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: close(r) } })) }
  }, [on, editing, mode, data, bid, level]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!fc) return null
  return (
    <Source id="onion" type="geojson" data={fc}>
      <Layer id="onion-line" type="line" paint={{ 'line-color': pal.sig.select, 'line-width': 1.2, 'line-dasharray': [2, 2], 'line-opacity': 0.55 }} />
    </Source>
  )
}
