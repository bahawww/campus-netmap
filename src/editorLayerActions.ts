import type { EditorAction } from './editorActions'
import { useEditor } from './editorStore'
import { useDataStore } from './dataStore'
import { categoryOf, useEditorLayers, type LayerCat, type LayerState } from './editorLayers'

// Ubah satu layer; objek kategori yang jadi tersembunyi/terkunci dilepas dari pilihan
export function setLayer(c: LayerCat, p: Partial<LayerState>) {
  useEditorLayers.getState().set(c, p)
  if (p.visible !== false && !p.locked) return
  const d = useDataStore.getState().data
  const ids = useEditor.getState().selectedIds
  if (!d || !ids.length) return
  const cat = new Map<string, LayerCat>([...d.rooms.features, ...d.devices.features, ...d.doors.features].map((f) => [f.properties.id, categoryOf(f)]))
  d.links.forEach((l) => cat.set(l.id, 'link'))
  const keep = ids.filter((id) => cat.get(id) !== c)
  if (keep.length !== ids.length) useEditor.getState().select(keep)
}

export function resetLayers() { useEditorLayers.getState().reset() }

const lay = () => useEditorLayers.getState().layers
const ROOM_CATS: LayerCat[] = ['room', 'corridor', 'stair', 'void']

export const layerActions: EditorAction[] = [
  { id: 'layers-show-all', label: 'Tampilkan & buka semua layer', group: 'Tampilan', keywords: 'layer buka kunci reset tampil', surfaces: ['menu', 'palette'], enabled: () => Object.values(lay()).some((s) => !s.visible || s.locked), run: resetLayers },
  {
    id: 'layers-hide-links', get label() { return lay().link.visible ? 'Sembunyikan kabel' : 'Tampilkan kabel' }, group: 'Tampilan', keywords: 'layer kabel link sembunyi',
    surfaces: ['palette'], enabled: () => useEditor.getState().editing, run: () => setLayer('link', { visible: !lay().link.visible }),
  },
  {
    id: 'layers-lock-rooms', get label() { return ROOM_CATS.every((c) => lay()[c].locked) ? 'Buka layer ruangan' : 'Kunci layer ruangan' }, group: 'Tampilan', keywords: 'layer ruangan kunci',
    surfaces: ['palette'], enabled: () => useEditor.getState().editing, run: () => { const lock = !ROOM_CATS.every((c) => lay()[c].locked); ROOM_CATS.forEach((c) => setLayer(c, { locked: lock })) },
  },
]
