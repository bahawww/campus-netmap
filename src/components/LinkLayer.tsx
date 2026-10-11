import { Marker } from 'react-map-gl/maplibre'
import { linkPath, type Pt } from '../geo'
import { useDataStore } from '../dataStore'
import { gridPt, markDragEnd, useEditor } from '../editorStore'

// Handle kabel terpilih: seret titik belok, klik titik kecil = tambah belokan, klik dua kali belokan = hapus.
// Mengubah jalur secara manual mematikan rute otomatis kabel itu.
export default function LinkLayer() {
  const { editing, tool, selectedIds } = useEditor()
  const data = useDataStore((s) => s.data)
  const updateLink = useDataStore((s) => s.updateLink)
  const link = data?.links.find((l) => selectedIds.length === 1 && l.id === selectedIds[0])
  const at = (id?: string) => data?.devices.features.find((f) => f.properties.id === id)?.geometry.coordinates as Pt | undefined
  const a = at(link?.a), b = at(link?.b)
  if (!editing || (tool !== 'select' && tool !== 'link') || !link || !a || !b) return null

  const path = linkPath(link, a, b)
  const set = (via: Pt[]) => updateLink(link.id, { via, route: 'straight' })
  const stop = (e: { originalEvent: { stopPropagation: () => void } }) => e.originalEvent.stopPropagation()

  return (
    <>
      {path.slice(0, -1).map((p, i) => {
        const q = path[i + 1]
        const mid: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
        return (
          <Marker key={`lm${i}/${path.length}`} longitude={mid[0]} latitude={mid[1]} onClick={(e) => { stop(e); set([...path.slice(1, i + 1), mid, ...path.slice(i + 1, -1)]) }}>
            <div className="h-mid" title="Klik: tambah belokan" />
          </Marker>
        )
      })}
      {path.slice(1, -1).map((p, i) => (
        <Marker key={`lv${i}`} longitude={p[0]} latitude={p[1]} draggable onClick={stop} onDragEnd={markDragEnd}
          onDrag={(e) => set(path.slice(1, -1).map((q, j) => (j === i ? gridPt([e.lngLat.lng, e.lngLat.lat]) : q)))}>
          <div className="h-vertex" title="Seret: pindah belokan. Klik dua kali: hapus" onDoubleClick={(e) => { e.stopPropagation(); set(path.slice(1, -1).filter((_, j) => j !== i)) }} />
        </Marker>
      ))}
    </>
  )
}
