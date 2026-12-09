import { editorActions } from '../../../editorActions'
import { ActionRow } from '../kit'
import { kbdOf } from './logic'

// Baris aksi dari registry: label, ikon, dan pintasan sama dengan menu klik kanan & palette
export function RegRow({ id, danger, label }: { id: string; danger?: boolean; label?: string }) {
  const a = editorActions().find((x) => x.id === id)
  if (!a) return null
  return <ActionRow icon={a.icon} label={label ?? a.label} kbd={kbdOf(a.shortcut)} danger={danger} disabled={!a.enabled()} onClick={() => a.run()} />
}
