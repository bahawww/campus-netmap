// Aksi registry untuk stamp (F08) dan larik (F09); panelnya di components/editor/StampsSection.tsx & ArraySection.tsx
import { create } from 'zustand'
import { useDataStore } from './dataStore'
import type { EditorAction } from './editorActions'
import { addCorridorAps, repeatSelection } from './editorArray'
import { devicesHere, roomsHere, useEditor, usePointer, view } from './editorStore'
import type { Pt } from './geo'
import { armedStamp, placeMany, stampFromSelection, useStamps } from './stamps'
import { useMapStore } from './store'
import { getTwinPicker } from './components/twin3dEdit'

const ed = () => useEditor.getState()
const here = () => { const { buildingId, level } = useMapStore.getState(); return { bid: buildingId, level } }
const live = () => ed().editing && ed().mode === 'rooms'
const selIds = () => new Set(ed().selectedIds)
export const selRoomsHere = () => { const s = selIds(); return roomsHere().filter((f) => s.has(f.properties.id)) }
export const selDevicesHere = () => { const s = selIds(); return devicesHere().filter((f) => s.has(f.properties.id)) }
const canCopy = () => selRoomsHere().some((f) => f.properties.kind !== 'stair') || selDevicesHere().length > 0
export const selCorridor = () => { const r = selRoomsHere(); return ed().selectedIds.length === 1 && r[0]?.properties.kind === 'corridor' ? r[0] : null }

// Parameter larik terakhir: dipakai panel dan aksi palette (tanpa isian)
export const useArrayParams = create<{ n: number; dx: number; dy: number; apStep: number; set: (p: Partial<{ n: number; dx: number; dy: number; apStep: number }>) => void }>((set) => ({
  n: 3, dx: 5, dy: 0, apStep: 10,
  set: (p) => set(p),
}))

export function placeArmedAt(at: Pt) {
  const st = armedStamp()
  if (!st || !live()) return
  const { bid, level } = here()
  const r = placeMany(bid, level, [{ stamp: st, at }])
  if (!r.ids.length) return ed().setNotice(`Stamp "${st.name}" tidak muat di bentuk lantai ini`)
  ed().select(r.ids)
  ed().setNotice('')
}

export function saveSelectionAsStamp(name: string) {
  const d = useDataStore.getState().data
  const st = d && stampFromSelection(d, [...selRoomsHere(), ...selDevicesHere()].map((f) => f.properties.id), name || `Stamp ${useStamps.getState().custom.length + 1}`)
  if (!st) return null
  useStamps.getState().add(st)
  useStamps.getState().arm(st.id)
  if (selRoomsHere().some((f) => f.properties.kind === 'stair')) ed().setNotice('Tangga tidak ikut disimpan ke stamp')
  return st
}

export function runRepeat() {
  const { n, dx, dy } = useArrayParams.getState(), { bid, level } = here()
  // hanya item lantai ini: pilihan bisa memuat id lantai/gedung lain (mis. klik penanda isu IP ganda)
  const r = repeatSelection(bid, level, [...selRoomsHere(), ...selDevicesHere()].map((f) => f.properties.id), n, dx, dy)
  if (!r.placed) return ed().setNotice('Semua salinan di luar bentuk lantai')
  ed().select(r.ids)
  ed().setNotice(r.skipped ? `${r.skipped} dari ${r.placed + r.skipped} salinan di luar bentuk lantai dan dilewati` : '')
}

export function runCorridorAps() {
  const c = selCorridor()
  if (!c) return
  const { bid, level } = here()
  const ids = addCorridorAps(bid, level, c.properties.id, useArrayParams.getState().apStep)
  if (!ids.length) return ed().setNotice('Tidak ada AP baru: koridor terlalu pendek atau sudah ada AP di tiap titik')
  ed().select(ids)
  ed().setNotice('')
}

export const stampActions: EditorAction[] = [
  { id: 'stamp-place', label: 'Taruh stamp di kursor', group: 'Ruangan', shortcut: 'G', keys: ['g'], keywords: 'stamp cap templat ruangan kelas', surfaces: ['palette'], enabled: () => live() && !!armedStamp() && !!usePointer.getState().p, run: () => {
    // kursor 3D di lantai atas tidak sama dengan titik peta 2D: taruh di 2D atau lewat kartu (tengah tampilan)
    if (getTwinPicker()) return ed().setNotice('G hanya di 2D; di 3D klik kartu stamp lagi untuk menaruh di tengah tampilan')
    const p = usePointer.getState().p; if (p) placeArmedAt(p)
  } },
  { id: 'stamp-place-center', label: 'Taruh stamp di tengah tampilan', group: 'Ruangan', keywords: 'stamp cap templat', surfaces: ['palette'], enabled: () => live() && !!armedStamp(), run: () => placeArmedAt(view.center) },
  { id: 'stamp-save', label: 'Simpan pilihan sebagai stamp', group: 'Ruangan', keywords: 'stamp cap templat simpan', surfaces: ['menu', 'palette'], enabled: () => live() && canCopy(), run: () => { saveSelectionAsStamp('') } },
  { id: 'stamp-disarm', label: 'Lepas stamp', group: 'Ruangan', keywords: 'stamp batal', surfaces: ['palette'], enabled: () => !!useStamps.getState().armed, run: () => useStamps.getState().arm(null) },
]

export const arrayActions: EditorAction[] = [
  { id: 'stamp-array', label: 'Ulangi pilihan (larik)', group: 'Susun', keywords: 'array larik ulangi deret salin berulang', surfaces: ['menu', 'palette'], enabled: () => live() && canCopy(), run: runRepeat },
  { id: 'stamp-corridor-aps', label: 'AP berjarak tetap di koridor', group: 'Jaringan', keywords: 'ap koridor wifi deret jarak', surfaces: ['menu', 'palette'], enabled: () => live() && !!selCorridor(), run: runCorridorAps },
]
