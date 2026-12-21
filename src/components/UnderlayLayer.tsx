import { useEffect, useState } from 'react'
import { Marker, useMap } from 'react-map-gl/maplibre'
import { useDataStore } from '../dataStore'
import { flushFrame, markDragEnd, onFrame, useEditorStable } from '../editorStore'
import { beginDragUndo, dragUndoOpen, endDragUndo } from '../dragAssist'
import { isPickable, useEditorLayers } from '../editorLayers'
import { dragCorner, dropPlanUpload, planCorners } from '../plan'
import { importPlan } from '../planActions'
import { useMapStore } from '../store'
import { toast } from '../toast'
import { HANDLE_RESIZE } from './mapHandle'
import { segsCross } from '../../shared/geo'
import type { Pt } from '../geo'

const IMG = /^image\/(png|jpeg|webp)$/
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
const clampPlanWidth = (w: number) => (Number.isFinite(w) ? Math.min(100_000, Math.max(0.01, w)) : 0.01)
const quadOk = (q: readonly Pt[]) => {
  if (q.length !== 4 || !q.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90)) return false
  const area = Math.abs(q.reduce((a, p, i) => a + p[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * p[1], 0)) / 2
  return area > 1e-14 && !segsCross(q[0], q[1], q[2], q[3]) && !segsCross(q[1], q[2], q[3], q[0])
}
let cornerDrag = false

// Denah latar di peta: empat handle sudut (pin sudut) + seret-lepas berkas gambar ke peta (mode edit).
// Gambarnya sendiri dirender MapView (sumber image di bawah ruangan); data per lantai: Building.floors[].plan.
export default function UnderlayLayer() {
  const { editing } = useEditorStable()
  const bid = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  const building = useDataStore((s) => s.data?.buildings.find((b) => b.id === bid))
  const updateFloor = useDataStore((s) => s.updateFloor)
  const lay = useEditorLayers((s) => s.layers)
  const { current: map } = useMap()
  const [over, setOver] = useState(false)
  const plan = building?.floors.find((f) => f.level === level)?.plan
  const on = editing && !!building

  useEffect(() => () => {
    if (cornerDrag) { cornerDrag = false; endDragUndo() }
    dropPlanUpload()
  }, []) // keluar dari peta: tutup undo bila masih terbuka dan lepas pratinjau lokal

  useEffect(() => {
    const el = map?.getCanvasContainer()
    if (!el || !on || !building) return
    const files = (e: DragEvent) => [...(e.dataTransfer?.items ?? [])].some((i) => i.kind === 'file')
    const enter = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setOver(true) } }
    const leave = () => setOver(false)
    const drop = (e: DragEvent) => {
      if (!files(e)) return
      e.preventDefault(); setOver(false)
      const list = [...(e.dataTransfer?.files ?? [])]
      const f = list.find((x) => IMG.test(x.type))
      if (!f) {
        const pdf = list.some(isPdf)
        return void toast.error(pdf ? 'File PDF belum didukung langsung. Ekspor halaman PDF ke PNG, JPG, atau WebP lalu seret ke peta.' : 'Seret gambar PNG, JPG, atau WebP')
      }
      const run = () => importPlan(building, level, f).then(() => toast.success('Denah latar dipasang'), (err) => toast.error(err instanceof Error ? err.message : String(err), { action: { label: 'Coba lagi', onClick: run } }))
      void run()
    }
    el.addEventListener('dragenter', enter); el.addEventListener('dragover', enter); el.addEventListener('dragleave', leave); el.addEventListener('drop', drop)
    return () => { el.removeEventListener('dragenter', enter); el.removeEventListener('dragover', enter); el.removeEventListener('dragleave', leave); el.removeEventListener('drop', drop) }
  }, [map, on, building, level])

  const pickable = isPickable('plan', lay)
  const handles = on && plan && !plan.hidden && !plan.locked && pickable
  useEffect(() => { if (!handles && cornerDrag) { cornerDrag = false; endDragUndo() } }, [handles])
  return (
    <>
      {over && <div data-testid="underlay-drop" className="pointer-events-none absolute inset-2 z-10 grid place-items-center rounded-control border-2 border-dashed border-sig-select bg-canvas/60 text-fg text-body">Lepas gambar untuk jadi denah latar {building?.floors.find((f) => f.level === level)?.name}</div>}
      {handles && planCorners(plan).map((p, i) => (
        <Marker key={i} longitude={p[0]} latitude={p[1]} draggable onClick={(e) => e.originalEvent.stopPropagation()}
          onDragStart={() => { cornerDrag = true; beginDragUndo() }}
          onDragEnd={() => { flushFrame(); endDragUndo(); cornerDrag = false; markDragEnd() }}
          onDrag={(e) => {
            const to: Pt = [e.lngLat.lng, e.lngLat.lat]
            onFrame(() => {
              if (!dragUndoOpen()) return
              const cur = useDataStore.getState().data?.buildings.find((b) => b.id === bid)?.floors.find((f) => f.level === level)?.plan
              if (!cur) return
              const next = dragCorner(cur, i, to)
              if (!next.corners || !quadOk(next.corners)) return
              updateFloor(bid, level, { plan: { ...next, width: clampPlanWidth(next.width) } })
            })
          }}>
          <div data-nograb data-testid={`underlay-corner-${i}`} className={HANDLE_RESIZE} title="Seret: pin sudut denah latar" />
        </Marker>
      ))}
    </>
  )
}
