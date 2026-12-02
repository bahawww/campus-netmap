import type { EditorAction } from './editorActions'
import { useEditor } from './editorStore'
import { useDataStore } from './dataStore'

const editable = () => {
  const { selectedIds } = useEditor.getState()
  const rooms = useDataStore.getState().data?.rooms.features ?? []
  return rooms.filter((f) => selectedIds.includes(f.properties.id))
}

export const splitActions: EditorAction[] = [
  {
    id: 'room-split',
    label: 'Potong ruangan',
    group: 'Ruangan',
    shortcut: 'S',
    keywords: 'bagi belah pisau split cut',
    menu: true,
    enabled: () => { const s = editable(); return s.length >= 1 && s.every((f) => f.properties.kind !== 'stair' && f.properties.kind !== 'void' && !f.properties.locked) },
    run: () => { const ids = editable().map((f) => f.properties.id); useEditor.getState().setTool('split'); useEditor.getState().select(ids) },
  },
]
