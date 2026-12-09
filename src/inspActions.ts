// Aksi inspektor untuk registry editor (F2 ganti nama); isian nama ditandai [data-rename] di SelectionInspector/inspectors
import { create } from 'zustand'
import { useDataStore } from './dataStore'
import { useEditor } from './editorStore'
import { type EditorAction } from './editorActions'

// Permintaan fokus ke isian nama: ctx membuka inspektor lagi, SelectionInspector memfokuskan lalu mengosongkan flag
export const useRenameFocus = create<{ want: boolean; request: () => void; clear: () => void }>((set) => ({
  want: false,
  request: () => set({ want: true }),
  clear: () => set({ want: false }),
}))

const renamable = (ids: string[]) => {
  const d = useDataStore.getState().data
  if (!d || ids.length !== 1) return false
  return d.rooms.features.some((f) => f.properties.id === ids[0] && !f.properties.locked) || d.devices.features.some((f) => f.properties.id === ids[0])
}

export const inspActions: EditorAction[] = [{
  id: 'insp-rename',
  label: 'Ganti nama',
  group: 'Ubah',
  shortcut: 'F2',
  keys: ['F2'],
  keywords: 'rename nama ubah nama ruangan perangkat',
  surfaces: ['menu', 'palette'],
  enabled: () => renamable(useEditor.getState().selectedIds),
  run: () => useRenameFocus.getState().request(),
}]
