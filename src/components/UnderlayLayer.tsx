import { useEffect, useState } from 'react'
import { Marker, useMap } from 'react-map-gl/maplibre'
import { useDataStore } from '../dataStore'
import { useEditorStable } from '../editorStore'
import { isPickable, useEditorLayers } from '../editorLayers'
import { dragCorner, dropPlanUpload, planCorners } from '../plan'
import { importPlan } from '../planActions'
import { useMapStore } from '../store'
import { toast } from './ui/Toast'
import { handle } from '../ui'
import type { Pt } from '../geo'

const IMG = /^image\/(png|jpeg|webp)$/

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

  useEffect(() => () => dropPlanUpload(), []) // keluar dari peta: pratinjau lokal dilepas (object URL tidak bocor)

  useEffect(() => {
    const el = map?.getCanvasContainer()
    if (!el || !on || !building) return
    const files = (e: DragEvent) => [...(e.dataTransfer?.items ?? [])].some((i) => i.kind === 'file')
    const enter = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setOver(true) } }
    const leave = () => setOver(false)
    const drop = (e: DragEvent) => {
      if (!files(e)) return
      e.preventDefault(); setOver(false)
      const f = [...(e.dataTransfer?.files ?? [])].find((x) => IMG.test(x.type))
      if (!f) return void toast.error('Seret gambar PNG, JPG, atau WebP')
      const run = () => importPlan(building, level, f).then(() => toast.success('Denah latar dipasang'), (err) => toast.error(err instanceof Error ? err.message : String(err), { action: { label: 'Coba lagi', onClick: run } }))
      void run()
    }
    el.addEventListener('dragenter', enter); el.addEventListener('dragover', enter); el.addEventListener('dragleave', leave); el.addEventListener('drop', drop)
    return () => { el.removeEventListener('dragenter', enter); el.removeEventListener('dragover', enter); el.removeEventListener('dragleave', leave); el.removeEventListener('drop', drop) }
  }, [map, on, building, level])

  const pickable = isPickable('plan', lay)
  const handles = on && plan && !plan.hidden && !plan.locked && pickable
  return (
    <>
      {over && <div data-testid="underlay-drop" className="pointer-events-none absolute inset-2 z-10 grid place-items-center rounded-ctl border-2 border-dashed border-(--color-sig-select) bg-(--color-bg)/60 text-body text-(--color-fg)">Lepas gambar untuk jadi denah latar {building?.floors.find((f) => f.level === level)?.name}</div>}
      {handles && planCorners(plan).map((p, i) => (
        <Marker key={i} longitude={p[0]} latitude={p[1]} draggable onClick={(e) => e.originalEvent.stopPropagation()}
          onDrag={(e) => {
            const cur = useDataStore.getState().data?.buildings.find((b) => b.id === bid)?.floors.find((f) => f.level === level)?.plan
            if (cur) updateFloor(bid, level, { plan: dragCorner(cur, i, [e.lngLat.lng, e.lngLat.lat] as Pt) })
          }}>
          <div data-testid={`underlay-corner-${i}`} className={handle.resize} title="Seret: pin sudut denah latar" />
        </Marker>
      ))}
    </>
  )
}
