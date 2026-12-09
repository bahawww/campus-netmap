// Aksi penomoran massal untuk registry editor; panel UI-nya di components/editor/AutoNumber.tsx
import { create } from 'zustand'
import { useDataStore } from './dataStore'
import { useEditor } from './editorStore'
import { type EditorAction } from './editorActions'

// Permintaan buka dari menu/palette: Properti multi membuka lipatan Penomoran, isinya fokus lalu mengosongkan flag
export const useAutoNumberOpen = create<{ want: boolean; request: () => void; clear: () => void }>((set) => ({
  want: false,
  request: () => set({ want: true }),
  clear: () => set({ want: false }),
}))

const hasNumberable = (ids: string[]) => {
  const d = useDataStore.getState().data
  if (!d) return false
  return ids.filter((id) => d.rooms.features.some((f) => f.properties.id === id && f.properties.kind !== 'stair' && !f.properties.locked) || d.devices.features.some((f) => f.properties.id === id)).length >= 2
}

export const autoNumberActions: EditorAction[] = [{
  id: 'auto-number',
  label: 'Penomoran otomatis',
  group: 'Ubah',
  keywords: 'penomoran nama kode ruangan perangkat urut massal',
  surfaces: ['menu', 'palette'],
  enabled: () => hasNumberable(useEditor.getState().selectedIds),
  run: () => useAutoNumberOpen.getState().request(),
}]
