import type { Icon } from '../../../icons'
import { editorActions } from '../../../editorActions'
import { actionKbd } from '../../../editorKeys'
import { ActionRow } from '../kit'

// Baris aksi dari registry: label, ikon, dan pintasan sama dengan menu klik kanan & palette
export function RegRow({ id, danger, label, icon }: { id: string; danger?: boolean; label?: string; icon?: Icon }) {
  const a = editorActions().find((x) => x.id === id)
  if (!a) return null
  return <ActionRow icon={a.icon ?? icon} label={label ?? a.label} kbd={actionKbd(a)} danger={danger} disabled={!a.enabled()} onClick={() => a.run()} />
}
