import type { Pt } from './geo'
import { useDataStore } from './dataStore'
import { dropPlanUpload, fitPlan, imageRatio, showPlanUpload, uploadPlan, usePlanUpload } from './plan'
import { useMapStore } from './store'
import type { Building } from './types'

// Pasang gambar ke lantai: pratinjau lokal tampil seketika, lalu ditukar ke file server. Gagal = pratinjau dilepas + alasan inline (throw juga untuk toast)
export async function importPlan(b: Building, level: number, file: File) {
  const old = b.floors.find((f) => f.level === level)?.plan
  let url = ''
  try {
    if (old?.locked) throw new Error('Denah terkunci. Buka kunci dulu sebelum mengganti gambar.')
    const ratio = await imageRatio(file)
    const pos = old ? { center: old.center, width: old.width, rot: old.rot } : fitPlan(b.outline as Pt[], ratio)
    // Pin sudut sengaja dipertahankan; hanya dilepas bila rasio gambar baru beda (kalau tidak, gambar akan melar)
    const keepCorners = !!old?.corners && Math.abs(ratio / old.ratio - 1) < 0.01
    const keep = { opacity: old?.opacity ?? 0.6, ...(old?.hidden ? { hidden: true } : {}), ...(keepCorners ? { corners: old!.corners } : {}) }
    url = URL.createObjectURL(file)
    showPlanUpload(b.id, level, url, { file: url, ratio, ...pos, ...keep })
    const up = await uploadPlan(file)
    useDataStore.getState().updateFloor(b.id, level, { plan: { ...up, ...pos, ...keep } })
    dropPlanUpload(url) // swap selesai: pratinjau lokal dilepas
  } catch (e) {
    if (url) dropPlanUpload(url)
    usePlanUpload.setState({ bid: b.id, level, error: e instanceof Error ? e.message : String(e) })
    throw e
  }
}

// Pintasan U: tampil/sembunyikan denah latar lantai aktif
export function togglePlanHidden() {
  const { buildingId, level } = useMapStore.getState()
  const plan = useDataStore.getState().data?.buildings.find((b) => b.id === buildingId)?.floors.find((f) => f.level === level)?.plan
  if (plan) useDataStore.getState().updateFloor(buildingId, level, { plan: { ...plan, hidden: !plan.hidden } })
}
