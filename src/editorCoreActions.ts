import { useDataStore } from './dataStore'
import { matchingIds } from './editorSimilar'
import { arrangeItems, devicesHere, roomsHere, useEditor, type Arrange } from './editorStore'
import type { EditorAction } from './editorActions'
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceAround, ArrowUpDown, Clipboard, Copy, FlipHorizontal2, FlipVertical2, Focus, Lock, Merge, MousePointer2, MoveHorizontal, RotateCcw, RotateCw, Scissors, Trash, type Icon } from './icons'
import { useMapStore } from './store'

// Pembungkus operasi useEditor yang sudah ada. enabled() meniru prasyarat asli operasinya
// supaya menu/palette tidak menawarkan aksi yang diam-diam tidak berbuat apa-apa.
const ed = () => useEditor.getState()
const sel = () => {
  const ids = new Set(ed().selectedIds)
  return { rooms: roomsHere().filter((f) => ids.has(f.properties.id)), devices: devicesHere().filter((f) => ids.has(f.properties.id)) }
}
const nRooms = () => sel().rooms.length
const anySel = () => { const f = sel(); return f.rooms.length + f.devices.length > 0 }
const live = () => ed().editing
// Item susun independen: ruangan + perangkat yang tidak di dalam ruangan terpilih
const nArrange = () => { const a = arrangeItems(ed().selectedIds); return a.rooms.length + a.devices.length }

const act = (a: Omit<EditorAction, 'surfaces'> & Partial<Pick<EditorAction, 'surfaces'>>): EditorAction => ({ surfaces: ['menu', 'palette'], ...a })
const arrange = (id: string, label: string, k: Arrange, icon: Icon, min = 2): EditorAction =>
  act({ id: `arrange-${id}`, label, group: 'Susun', icon, keywords: 'rata sejajar align distribute sebar', enabled: () => live() && nArrange() >= min, run: () => ed().arrange(k) })

export const coreActions: EditorAction[] = [
  act({ id: 'copy', label: 'Salin', group: 'Ubah', icon: Copy, shortcut: 'Ctrl+C', keywords: 'copy', enabled: () => live() && anySel(), run: () => ed().copy() }),
  act({ id: 'paste', label: 'Tempel', group: 'Ubah', icon: Clipboard, shortcut: 'Ctrl+V', keywords: 'paste', enabled: () => { const c = ed().clipboard; return live() && c.rooms.length + c.devices.length > 0 }, run: () => ed().paste() }),
  act({ id: 'duplicate', label: 'Duplikat', group: 'Ubah', icon: Copy, shortcut: 'Ctrl+D', keywords: 'gandakan klon', enabled: () => live() && anySel(), run: () => ed().duplicate() }),
  act({ id: 'delete', label: 'Hapus', group: 'Ubah', icon: Trash, shortcut: 'Delete', keywords: 'buang remove', enabled: () => live() && ed().selectedIds.length > 0, run: () => ed().deleteSelected() }),
  act({ id: 'rotate-cw', label: 'Putar 90° searah jarum jam', group: 'Ubah', icon: RotateCw, shortcut: 'R', keywords: 'rotate putar', enabled: () => live() && anySel(), run: () => ed().rotate(90) }),
  act({ id: 'rotate-ccw', label: 'Putar 90° berlawanan jarum jam', group: 'Ubah', icon: RotateCcw, shortcut: 'Shift+R', keywords: 'rotate putar', enabled: () => live() && anySel(), run: () => ed().rotate(-90) }),
  act({ id: 'flip-h', label: 'Balik horizontal', group: 'Ubah', icon: FlipHorizontal2, keywords: 'flip mirror cermin', enabled: () => live() && anySel(), run: () => ed().flip('h') }),
  act({ id: 'flip-v', label: 'Balik vertikal', group: 'Ubah', icon: FlipVertical2, keywords: 'flip mirror cermin', enabled: () => live() && anySel(), run: () => ed().flip('v') }),
  act({ id: 'lock', label: 'Kunci / buka kunci ruangan', group: 'Ubah', shortcut: 'L', keys: ['l', 'Shift+l'], icon: Lock, when: 'both', surfaces: ['props', 'menu', 'palette'], keywords: 'lock unlock kunci', enabled: () => live() && nRooms() > 0, run: () => ed().toggleLock() }),
  act({ id: 'merge-rooms', label: 'Gabungkan ruangan', group: 'Ruangan', icon: Merge, shortcut: 'Ctrl+J', keywords: 'merge gabung satukan', enabled: () => live() && nRooms() >= 2, run: () => ed().mergeRooms() }),
  act({ id: 'select-all', label: 'Pilih semua di lantai ini', group: 'Pilih', icon: MousePointer2, shortcut: 'Ctrl+A', keywords: 'select all', enabled: live, run: () => ed().selectAll() }),
  act({
    id: 'select-matching', label: 'Pilih yang serupa', group: 'Pilih', icon: MousePointer2, shortcut: 'Ctrl+Shift+A', keywords: 'select matching sama jenis tipe serupa',
    enabled: () => live() && ed().selectedIds.length > 0,
    run: () => {
      const d = useDataStore.getState().data
      const { buildingId, level } = useMapStore.getState()
      if (!d) return
      ed().select(matchingIds(ed().selectedIds, d.rooms.features, d.devices.features, d.links, buildingId, level))
    },
  }),
  act({ id: 'zoom-selection', label: 'Zoom ke pilihan', group: 'Tampilan', shortcut: 'F', keys: ['f', 'Shift+f'], icon: Focus, when: 'both', surfaces: ['status', 'menu', 'palette'], keywords: 'fit zoom sorot', enabled: live, run: () => ed().requestFit() }),
  arrange('left', 'Rata kiri', 'left', AlignStartVertical),
  arrange('cx', 'Rata tengah horizontal', 'cx', AlignCenterVertical),
  arrange('right', 'Rata kanan', 'right', AlignEndVertical),
  arrange('top', 'Rata atas', 'top', AlignStartHorizontal),
  arrange('cy', 'Rata tengah vertikal', 'cy', AlignCenterHorizontal),
  arrange('bottom', 'Rata bawah', 'bottom', AlignEndHorizontal),
  arrange('dist-h', 'Sebar horizontal', 'distH', AlignHorizontalSpaceAround, 3),
  arrange('dist-v', 'Sebar vertikal', 'distV', AlignVerticalSpaceAround, 3),
  act({ id: 'match-w', label: 'Samakan lebar', group: 'Susun', icon: MoveHorizontal, keywords: 'match width ukuran', enabled: () => live() && nRooms() >= 2, run: () => ed().matchSize('w') }),
  act({ id: 'match-h', label: 'Samakan panjang', group: 'Susun', icon: ArrowUpDown, keywords: 'match height tinggi ukuran', enabled: () => live() && nRooms() >= 2, run: () => ed().matchSize('h') }),
]

// Slice S3: pilihan, papan klip, keyboard. Didaftarkan di ALL (src/editorActions.ts) oleh integrasi.
export const selActions: EditorAction[] = [
  act({ id: 'sel-tool-lock', label: 'Tahan alat', group: 'Alat', shortcut: 'Q', keys: ['q'], icon: Lock, when: 'both', hint: 'Alat gambar tetap aktif sesudah tiap bentuk', surfaces: ['options', 'palette'], keywords: 'tool lock kunci alat ulang terus tahan', enabled: live, run: () => ed().toggleToolLock() }),
  act({ id: 'sel-cut', label: 'Potong', group: 'Ubah', icon: Scissors, shortcut: 'Ctrl+X', keys: ['Mod+x'], keywords: 'cut gunting pindah', enabled: () => live() && anySel(), run: () => ed().cut() }),
  act({ id: 'sel-paste-in-place', label: 'Tempel di tempat', group: 'Ubah', icon: Clipboard, shortcut: 'Ctrl+Shift+V', keys: ['Mod+Shift+v'], keywords: 'paste in place tempel posisi sama', enabled: () => { const c = ed().clipboard; return live() && c.rooms.length + c.devices.length > 0 }, run: () => ed().pasteInPlace() }),
  // Mod+i juga Page Info di Firefox: dispatcher hanya preventDefault bila enabled, jadi hanya saat mengedit
  act({ id: 'sel-invert', label: 'Balik pilihan', group: 'Pilih', shortcut: 'Ctrl+I', keys: ['Mod+i'], keywords: 'invert selection kebalikan', enabled: live, run: () => ed().invertSelection() }),
  act({ id: 'sel-room-contents', label: 'Pilih isi ruangan', group: 'Pilih', keywords: 'select contents perangkat pintu di dalam', enabled: () => live() && nRooms() > 0, run: () => ed().selectRoomContents() }),
]
