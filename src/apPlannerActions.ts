// Aksi perencana AP untuk registry editor; algoritma di ./apPlanner, panelnya di components/editor/ApPlannerSection.tsx
import { create } from 'zustand'
import { useDataStore } from './dataStore'
import type { EditorAction } from './editorActions'
import { useEditor } from './editorStore'
import { useMapStore } from './store'

// Permintaan buka dari menu/palette: ctx melepas pilihan, Properti lantai membuka lipatan Rencana AP; isinya fokus lalu mengosongkan flag
export const useApPlannerOpen = create<{ want: boolean; request: () => void; clear: () => void }>((set) => ({
  want: false,
  request: () => set({ want: true }),
  clear: () => set({ want: false }),
}))

export const apPlannerActions: EditorAction[] = [
  {
    id: 'ap-plan',
    label: 'Rencanakan AP otomatis',
    group: 'Jaringan',
    keywords: 'wifi ap planner otomatis coverage sinyal',
    surfaces: ['palette'],
    enabled: () => {
      const { buildingId, level } = useMapStore.getState()
      const b = useDataStore.getState().data?.buildings.find((x) => x.id === buildingId)
      return Boolean(b && b.floors.some((f) => f.level === level))
    },
    run: () => {
      if (!useEditor.getState().editing) useEditor.getState().setEditing(true)
      useApPlannerOpen.getState().request()
    },
  },
]
