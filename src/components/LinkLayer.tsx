import { useEffect } from 'react'
import { Marker, useMap } from 'react-map-gl/maplibre'
import { linkPath, type Pt } from '../geo'
import { useDataStore } from '../dataStore'
import { HANDLE_MID, HANDLE_VERTEX } from './mapHandle'
import { cableSnap, flushFrame, gridPt, markDragEnd, onFrame, useEditor, useEditorStable } from '../editorStore'
import { beginDragUndo, dragUndoOpen, endDragUndo } from '../dragAssist'

let waypointDrag = false

// Handle kabel terpilih: seret titik belok, klik titik kecil = tambah belokan, klik dua kali belokan = hapus.
// Mengubah jalur secara manual mematikan rute otomatis kabel itu.
export default function LinkLayer() {
  const { editing, tool, selectedIds } = useEditorStable()
  const data = useDataStore((s) => s.data)
  const updateLink = useDataStore((s) => s.updateLink)
  const map = useMap().current
  const link = data?.links.find((l) => selectedIds.length === 1 && l.id === selectedIds[0])
  const at = (id?: string) => data?.devices.features.find((f) => f.properties.id === id)?.geometry.coordinates as Pt | undefined
  const a = at(link?.a), b = at(link?.b)
  const shown = editing && (tool === 'select' || tool === 'link') && !!link && !!a && !!b
  useEffect(() => () => { if (waypointDrag) { waypointDrag = false; endDragUndo() } }, [])
  useEffect(() => { if (!shown && waypointDrag) { waypointDrag = false; endDragUndo() } }, [shown])
  if (!shown || !link || !a || !b) return null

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
            <div data-nograb className={HANDLE_MID} title="Klik: tambah belokan" />
          </Marker>
        )
      })}
      {path.slice(1, -1).map((p, i) => (
        <Marker key={`lv${i}`} longitude={p[0]} latitude={p[1]} draggable onClick={stop}
          onDragStart={() => { waypointDrag = true; beginDragUndo() }}
          onDragEnd={() => { flushFrame(); endDragUndo(); waypointDrag = false; markDragEnd(); useEditor.setState({ guides: [], snapLabel: '' }) }}
          onDrag={(e) => {
            // Bantuan lurus: tempel ke sumbu/45° terhadap titik tetangga (Alt = matikan, F3 = snap on/off)
            const raw: Pt = [e.lngLat.lng, e.lngLat.lat]
            if (!Number.isFinite(raw[0]) || !Number.isFinite(raw[1])) return
            onFrame(() => {
              if (!dragUndoOpen()) return
              const s = cableSnap(raw, [path[i], path[i + 2]], map?.getZoom() ?? 19)
              useEditor.setState({ guides: s.guides, snapLabel: s.label })
              set(path.slice(1, -1).map((q, j) => (j === i ? (s.label ? s.p : gridPt(raw)) : q)))
            })
          }}>
          <div data-nograb className={HANDLE_VERTEX} title="Seret: pindah belokan. Klik dua kali: hapus" onDoubleClick={(e) => { e.stopPropagation(); set(path.slice(1, -1).filter((_, j) => j !== i)) }} />
        </Marker>
      ))}
    </>
  )
}
