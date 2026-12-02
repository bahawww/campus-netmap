import { useDataStore } from './dataStore'
import { matchingIds } from './editorSimilar'
import { useEditor, type Arrange } from './editorStore'
import type { EditorAction } from './editorActions'
import { useMapStore } from './store'

// Pembungkus operasi useEditor yang sudah ada. enabled() meniru prasyarat asli operasinya
// supaya menu/palette tidak menawarkan aksi yang diam-diam tidak berbuat apa-apa.
const ed = () => useEditor.getState()
const floor = () => {
  const { buildingId, level } = useMapStore.getState()
  const d = useDataStore.getState().data
  const inF = (p: { building: string; level: number }) => p.building === buildingId && p.level === level
  const ids = new Set(ed().selectedIds)
  return {
    buildingId, level, d,
    rooms: (d?.rooms.features ?? []).filter((f) => inF(f.properties) && ids.has(f.properties.id)),
    devices: (d?.devices.features ?? []).filter((f) => inF(f.properties) && ids.has(f.properties.id)),
  }
}
const nRooms = () => floor().rooms.length
const anySel = () => { const f = floor(); return f.rooms.length + f.devices.length > 0 }
const live = () => ed().editing

const act = (a: Omit<EditorAction, 'menu'> & { menu?: boolean }): EditorAction => ({ menu: true, ...a })
const arrange = (id: string, label: string, k: Arrange, min = 2): EditorAction =>
  act({ id: `arrange-${id}`, label, group: 'Susun', keywords: 'rata sejajar align distribute sebar', enabled: () => live() && nRooms() >= min, run: () => ed().arrange(k) })

export const coreActions: EditorAction[] = [
  act({ id: 'copy', label: 'Salin', group: 'Ubah', shortcut: 'Ctrl+C', keywords: 'copy', enabled: () => live() && anySel(), run: () => ed().copy() }),
  act({ id: 'paste', label: 'Tempel', group: 'Ubah', shortcut: 'Ctrl+V', keywords: 'paste', enabled: () => { const c = ed().clipboard; return live() && c.rooms.length + c.devices.length > 0 }, run: () => ed().paste() }),
  act({ id: 'duplicate', label: 'Duplikat', group: 'Ubah', shortcut: 'Ctrl+D', keywords: 'gandakan klon', enabled: () => live() && anySel(), run: () => ed().duplicate() }),
  act({ id: 'delete', label: 'Hapus', group: 'Ubah', shortcut: 'Delete', keywords: 'buang remove', enabled: () => live() && ed().selectedIds.length > 0, run: () => ed().deleteSelected() }),
  act({ id: 'rotate-cw', label: 'Putar 90° searah jarum jam', group: 'Ubah', shortcut: 'R', keywords: 'rotate putar', enabled: () => live() && anySel(), run: () => ed().rotate(90) }),
  act({ id: 'rotate-ccw', label: 'Putar 90° berlawanan jarum jam', group: 'Ubah', shortcut: 'Shift+R', keywords: 'rotate putar', enabled: () => live() && anySel(), run: () => ed().rotate(-90) }),
  act({ id: 'flip-h', label: 'Balik horizontal', group: 'Ubah', keywords: 'flip mirror cermin', enabled: () => live() && anySel(), run: () => ed().flip('h') }),
  act({ id: 'flip-v', label: 'Balik vertikal', group: 'Ubah', keywords: 'flip mirror cermin', enabled: () => live() && anySel(), run: () => ed().flip('v') }),
  act({ id: 'lock', label: 'Kunci / buka kunci ruangan', group: 'Ubah', shortcut: 'L', keywords: 'lock unlock kunci', enabled: () => live() && nRooms() > 0, run: () => ed().toggleLock() }),
  act({ id: 'merge-rooms', label: 'Gabungkan ruangan', group: 'Ruangan', shortcut: 'Ctrl+J', keywords: 'merge gabung satukan', enabled: () => live() && nRooms() >= 2, run: () => ed().mergeRooms() }),
  act({ id: 'select-all', label: 'Pilih semua di lantai ini', group: 'Pilih', shortcut: 'Ctrl+A', keywords: 'select all', enabled: live, run: () => ed().selectAll() }),
  act({
    id: 'select-matching', label: 'Pilih yang serupa', group: 'Pilih', shortcut: 'Ctrl+Shift+A', keywords: 'select matching sama jenis tipe serupa',
    enabled: () => live() && ed().selectedIds.length > 0,
    run: () => {
      const { d, buildingId, level } = floor()
      if (!d) return
      ed().select(matchingIds(ed().selectedIds, d.rooms.features, d.devices.features, d.links, buildingId, level))
    },
  }),
  act({ id: 'zoom-selection', label: 'Zoom ke pilihan', group: 'Tampilan', shortcut: 'F', keywords: 'fit zoom sorot', enabled: live, run: () => ed().requestFit() }),
  arrange('left', 'Rata kiri', 'left'),
  arrange('cx', 'Rata tengah horizontal', 'cx'),
  arrange('right', 'Rata kanan', 'right'),
  arrange('top', 'Rata atas', 'top'),
  arrange('cy', 'Rata tengah vertikal', 'cy'),
  arrange('bottom', 'Rata bawah', 'bottom'),
  arrange('dist-h', 'Sebar horizontal', 'distH', 3),
  arrange('dist-v', 'Sebar vertikal', 'distV', 3),
  act({ id: 'match-w', label: 'Samakan lebar', group: 'Susun', keywords: 'match width ukuran', enabled: () => live() && nRooms() >= 2, run: () => ed().matchSize('w') }),
  act({ id: 'match-h', label: 'Samakan tinggi', group: 'Susun', keywords: 'match height ukuran', enabled: () => live() && nRooms() >= 2, run: () => ed().matchSize('h') }),
]
