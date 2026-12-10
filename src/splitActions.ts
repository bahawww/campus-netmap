import type { EditorAction } from './editorActions'
import { useEditor } from './editorStore'
import { useDataStore } from './dataStore'
import { canCut } from './split'
import { Scissors } from './icons'

const editable = () => {
  const { selectedIds } = useEditor.getState()
  const rooms = useDataStore.getState().data?.rooms.features ?? []
  return rooms.filter((f) => selectedIds.includes(f.properties.id))
}

export const splitActions: EditorAction[] = [
  {
    id: 'room-split',
    label: 'Belah ruangan',
    group: 'Ruangan',
    keywords: 'bagi belah pisau split cut',
    icon: Scissors,
    surfaces: ['menu'], // alat S di dok (tool:split) memakai nama sama; palette cukup satu
    enabled: () => { const s = editable(); return s.length >= 1 && s.every((f) => canCut(f.properties)) },
    run: () => { const ids = editable().map((f) => f.properties.id); useEditor.getState().setTool('split'); useEditor.getState().select(ids) },
  },
]
