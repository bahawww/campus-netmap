import type { EditorAction } from './editorActions'
import { useEditor } from './editorStore'
import { moveSelectionFloor, neighborLevel, selectedItems, stepFloor, useOnion } from './floorOps'

// Aksi antar lantai untuk registry editor (menu, palette, pintasan). Bekerja juga di 3D karena lewat dispatcher keys.
const live = () => useEditor.getState().editing
const has = (dir: 1 | -1) => live() && neighborLevel(dir) !== undefined
const anySel = () => { const s = selectedItems(); return s.rooms.length + s.devices.length > 0 }

export const floorActions: EditorAction[] = [
  { id: 'floor-up', label: 'Ke lantai atas', group: 'Tampilan', shortcut: 'PageUp', keys: ['PageUp'], surfaces: ['palette'], keywords: 'lantai naik floor up', enabled: () => has(1), run: () => { stepFloor(1) } },
  { id: 'floor-down', label: 'Ke lantai bawah', group: 'Tampilan', shortcut: 'PageDown', keys: ['PageDown'], surfaces: ['palette'], keywords: 'lantai turun floor down', enabled: () => has(-1), run: () => { stepFloor(-1) } },
  { id: 'floor-move-up', label: 'Pindahkan pilihan ke lantai atas', group: 'Ubah', shortcut: 'Alt+PageUp', keys: ['Alt+PageUp'], keywords: 'pindah lantai move floor', surfaces: ['menu', 'palette'], enabled: () => has(1) && anySel(), run: () => { moveSelectionFloor(1) } },
  { id: 'floor-move-down', label: 'Pindahkan pilihan ke lantai bawah', group: 'Ubah', shortcut: 'Alt+PageDown', keys: ['Alt+PageDown'], keywords: 'pindah lantai move floor', surfaces: ['menu', 'palette'], enabled: () => has(-1) && anySel(), run: () => { moveSelectionFloor(-1) } },
  { id: 'floor-onion', label: 'Bayangan lantai bawah (onion skin)', group: 'Tampilan', surfaces: ['palette'], keywords: 'onion skin lantai bawah bayangan jiplak', enabled: live, run: () => useOnion.getState().toggle() },
]
