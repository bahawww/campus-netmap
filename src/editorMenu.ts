import { redo, undo } from './collab'
import type { Data } from './dataStore'
import type { EditorAction } from './editorActions'
import { actionKbd } from './editorKeys'
import { Cable, Layers, MoreHorizontal, Redo2, RotateCw, Undo2, type Icon } from './icons'

// Isi menu klik-kanan editor (2D dan 3D) per jenis pilihan
export type MenuKind = 'room' | 'device' | 'link' | 'door' | 'multi' | 'empty'
export interface MenuItem { id: string; label: string; icon?: Icon; kbd?: string; danger?: boolean; disabled?: boolean; group: string; run: () => void; items?: MenuItem[] }
export interface FloorTarget { level: number; name: string; current: boolean; kbd?: string; run: () => void }

export function menuKind(ids: string[], d: Data | null): MenuKind {
  if (ids.length > 1) return 'multi'
  const id = ids[0]
  if (!id || !d) return 'empty'
  if (d.links.some((l) => l.id === id)) return 'link'
  if (d.doors.features.some((f) => f.properties.id === id)) return 'door'
  if (d.devices.features.some((f) => f.properties.id === id)) return 'device'
  return d.rooms.features.some((f) => f.properties.id === id) ? 'room' : 'empty'
}

// Isi menu (Popup R): paling banyak 11 baris dengan urutan tetap; aksi registry hanya yang berlaku;
// sisanya masuk "Lainnya" supaya tidak ada yang hilang. Hapus paling akhir.
export function menuItems(kind: MenuKind, actions: EditorAction[], can: { undo: boolean; redo: boolean }, floors: FloorTarget[] = []): MenuItem[] {
  const live = actions.filter((a) => a.surfaces.includes('menu') && a.enabled())
  const rest = new Map(live.map((a) => [a.id, a]))
  const row = (a: EditorAction, group: string): MenuItem => ({ id: a.id, label: a.label, icon: a.icon, kbd: actionKbd(a), group, run: a.run })
  const take = (ids: string[], group: string) => ids.flatMap((id) => { const a = rest.get(id); rest.delete(id); return a ? [row(a, group)] : [] })
  const sub = (id: string, label: string, icon: Icon, group: string, items: MenuItem[]): MenuItem[] => (items.length ? [{ id, label, icon, group, run: () => {}, items }] : [])
  const history: MenuItem[] = [
    { id: 'undo', label: 'Urungkan', icon: Undo2, kbd: 'ctrl+z', group: 'riwayat', disabled: !can.undo, run: () => undo() },
    { id: 'redo', label: 'Ulangi', icon: Redo2, kbd: 'ctrl+y', group: 'riwayat', disabled: !can.redo, run: () => redo() },
  ]
  const del = take(['delete'], 'hapus').map((a) => ({ ...a, danger: true }))
  const head = kind === 'empty' ? [...history, ...take(['paste', 'select-all'], 'ubah')] : take(['insp-rename', 'duplicate', 'copy', 'paste'], 'ubah')
  // lantai tujuan hanya berarti bila registry mengizinkan memindahkan pilihan
  const canMove = take(['floor-move-up', 'floor-move-down'], 'pindah').length > 0
  const floor = canMove && kind !== 'empty' ? sub('floor', 'Pindahkan ke lantai', Layers, 'pindah', floors.map((f) => ({ id: `floor-${f.level}`, label: f.name, kbd: f.kbd, disabled: f.current, group: 'lantai', run: f.run }))) : []
  const rotate = sub('rotate', 'Putar dan balik', RotateCw, 'pindah', take(['rotate-cw', 'rotate-ccw', 'flip-h', 'flip-v'], 'putar'))
  const cable = kind === 'empty' ? [] : sub('cable', 'Kabel', Cable, 'pindah', take([...rest.values()].filter((a) => a.group === 'Jaringan').map((a) => a.id), 'kabel'))
  const view = take(['zoom-selection', 'select-matching'], 'lihat')
  const others = [...rest.values()].map((a) => row(a, a.group))
  const more = sub('more', 'Lainnya', MoreHorizontal, 'lihat', kind === 'empty' ? others : [...history, ...others])
  return [...head, ...floor, ...rotate, ...cable, ...view, ...more, ...del]
}
