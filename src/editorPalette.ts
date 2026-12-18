import { editorActions } from './editorActions'
import { actionKbd } from './editorKeys'
import { useEditor } from './editorStore'
import { setEditorPaletteProvider, type PaletteEditorAction } from './shell/editRail'

/** Collect enabled editor actions for the command palette when edit mode is active. */
export function collectEditorPaletteActions(): PaletteEditorAction[] {
  if (!useEditor.getState().editing) return []
  return editorActions()
    .filter((a) => a.surfaces.includes('palette') && a.enabled())
    .map((a) => ({
      id: a.id,
      label: a.label,
      group: a.group,
      keywords: a.keywords,
      icon: a.icon,
      shortcut: actionKbd(a),
      run: a.run,
    }))
}

setEditorPaletteProvider(collectEditorPaletteActions)
