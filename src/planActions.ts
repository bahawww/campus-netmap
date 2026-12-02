import type { Pt } from './geo'
import { useDataStore } from './dataStore'
import { fitPlan, uploadPlan } from './plan'
import { useMapStore } from './store'
import type { Building } from './types'

// Pasang gambar ke lantai: posisi lama dipertahankan saat mengganti gambar, selain itu pas ke denah gedung
export async function importPlan(b: Building, level: number, file: File) {
  const up = await uploadPlan(file)
  const old = b.floors.find((f) => f.level === level)?.plan
  const pos = old ? { center: old.center, width: old.width, rot: old.rot } : fitPlan(b.outline as Pt[], up.ratio)
  useDataStore.getState().updateFloor(b.id, level, { plan: { ...up, ...pos, opacity: old?.opacity ?? 0.6 } })
}

// Pintasan U: tampil/sembunyikan denah latar lantai aktif
export function togglePlanHidden() {
  const { buildingId, level } = useMapStore.getState()
  const plan = useDataStore.getState().data?.buildings.find((b) => b.id === buildingId)?.floors.find((f) => f.level === level)?.plan
  if (plan) useDataStore.getState().updateFloor(buildingId, level, { plan: { ...plan, hidden: !plan.hidden } })
}
