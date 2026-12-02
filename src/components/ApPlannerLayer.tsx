import { useMemo } from 'react'
import { Layer, Source } from 'react-map-gl/maplibre'
import { apPlanPreviewGeoJson, useApPlanner } from '../apPlanner'
import { MAP } from '../mapPalette'
import { useTheme } from '../theme'

// Pratinjau posisi AP rencana di peta: lingkaran putus-putus bernomor
export default function ApPlannerLayer({ buildingId, level, visible }: { buildingId: string; level: number; visible: boolean }) {
  const preview = useApPlanner((s) => s.preview)
  const dark = useTheme((s) => s.dark)
  const pal = dark ? MAP.dark : MAP.light
  const active = visible && preview && preview.buildingId === buildingId && preview.level === level && preview.items.length > 0 ? preview : null
  const data = useMemo(() => (active ? apPlanPreviewGeoJson(active.items) : null), [active])
  if (!data) return null
  return (
    <Source id="ap-plan-preview" type="geojson" data={data}>
      <Layer
        id="ap-plan-fill"
        type="circle"
        filter={['==', ['get', 'k'], 'pt']}
        paint={{ 'circle-radius': 11, 'circle-color': pal.sig.select, 'circle-opacity': 0.16 }}
      />
      <Layer
        id="ap-plan-ring"
        type="line"
        filter={['==', ['get', 'k'], 'ring']}
        paint={{ 'line-color': pal.sig.select, 'line-width': 2, 'line-dasharray': [2, 1.5], 'line-opacity': 0.95 }}
      />
      <Layer
        id="ap-plan-num"
        type="symbol"
        filter={['==', ['get', 'k'], 'pt']}
        layout={{
          'text-field': ['to-string', ['get', 'n']],
          'text-size': 11,
          'text-font': ['PlusJakartaSans-Bold'],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        }}
        paint={{ 'text-color': pal.sig.select, 'text-halo-color': pal.room.halo, 'text-halo-width': 2 }}
      />
    </Source>
  )
}
