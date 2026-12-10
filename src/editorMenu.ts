import { redo, undo } from './collab'
import type { Data } from './dataStore'
import type { ActionGroup, EditorAction } from './editorActions'
import { actionKbd } from './editorKeys'
import { Redo2, Undo2, type Icon } from './icons'

// Isi menu klik-kanan editor (2D dan 3D) per jenis pilihan
export type MenuKind = 'room' | 'device' | 'link' | 'door' | 'multi' | 'empty'
// Urutan grup = urutan bagian di Properti untuk jenis itu; grup yang tak disebut menyusul di belakang
const ORDER: Record<MenuKind, ActionGroup[]> = {
  room: ['Jaringan', 'Ruangan', 'Susun', 'Ubah', 'Pilih', 'Tampilan'],
  device: ['Jaringan', 'Susun', 'Ubah', 'Pilih', 'Tampilan'],
  link: ['Jaringan', 'Ubah', 'Pilih', 'Tampilan'],
  door: ['Ubah', 'Pilih', 'Tampilan'],
  multi: ['Susun', 'Ruangan', 'Jaringan', 'Ubah', 'Pilih', 'Tampilan'],
  empty: ['Ubah', 'Pilih', 'Jaringan', 'Ruangan', 'Susun', 'Tampilan'],
}
export interface MenuItem { id: string; label: string; icon?: Icon; kbd?: string; danger?: boolean; disabled?: boolean; group: string; run: () => void }

export function menuKind(ids: string[], d: Data | null): MenuKind {
  if (ids.length > 1) return 'multi'
  const id = ids[0]
  if (!id || !d) return 'empty'
  if (d.links.some((l) => l.id === id)) return 'link'
  if (d.doors.features.some((f) => f.properties.id === id)) return 'door'
  if (d.devices.features.some((f) => f.properties.id === id)) return 'device'
  return d.rooms.features.some((f) => f.properties.id === id) ? 'room' : 'empty'
}

// Isi menu: urungkan/ulangi selalu ada (nonaktif bila kosong); aksi registry hanya yang berlaku; Hapus paling akhir
export function menuItems(kind: MenuKind, actions: EditorAction[], can: { undo: boolean; redo: boolean }): MenuItem[] {
  const rank = (g: ActionGroup) => { const i = ORDER[kind].indexOf(g); return i < 0 ? ORDER[kind].length : i }
  const live = actions.filter((a) => a.surfaces.includes('menu') && a.enabled()).sort((a, b) => rank(a.group) - rank(b.group)) // sort stabil: urutan registry terjaga per grup
  const row = (a: EditorAction, danger = false): MenuItem => ({ id: a.id, label: a.label, icon: a.icon, kbd: actionKbd(a), group: danger ? 'hapus' : a.group, danger, run: a.run })
  return [
    { id: 'undo', label: 'Urungkan', icon: Undo2, kbd: 'ctrl+z', group: 'riwayat', disabled: !can.undo, run: () => undo() },
    { id: 'redo', label: 'Ulangi', icon: Redo2, kbd: 'ctrl+y', group: 'riwayat', disabled: !can.redo, run: () => redo() },
    ...live.filter((a) => a.id !== 'delete').map((a) => row(a)),
    ...live.filter((a) => a.id === 'delete').map((a) => row(a, true)),
  ]
}

