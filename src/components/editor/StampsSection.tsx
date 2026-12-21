import { useState } from 'react'
import { X } from '../../icons'
import { view } from '../../editorStore'
import { placeArmedAt, saveSelectionAsStamp } from '../../stampActions'
import { BUILTIN_STAMPS, useStamps, type Stamp } from '../../stamps'
import { TextInput, Button } from '../../ui'
import { ConfirmAction } from '../ConfirmAction'
import type { EditorCtx } from './ctx'
import { cn } from '../../ui/cn'

const TYPE: Record<string, string> = { ap: 'AP', switch: 'switch', router: 'router', server: 'server' }
const contents = (s: Stamp) => [
  s.rooms.length > 1 && `${s.rooms.length} ruangan`,
  ...Object.entries(s.devices.reduce<Record<string, number>>((t, d) => ({ ...t, [d.type]: (t[d.type] ?? 0) + 1 }), {})).map(([k, n]) => `${n > 1 ? `${n} ` : ''}${TYPE[k] ?? k}`),
  s.doors.length > 0 && 'pintu',
  s.links.length > 0 && `${s.links.length} kabel`,
].filter(Boolean).join(' + ')

export function SaveStampForm({ ctx }: { ctx: EditorCtx }) {
  const [name, setName] = useState('')
  const canSave = ctx.bmode ? false : ctx.sel.some((r) => r.properties.kind !== 'stair') || ctx.devs.some((f) => ctx.selectedIds.includes(f.properties.id))
  if (!canSave) return null
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (saveSelectionAsStamp(name.trim())) setName('') }}>
      <TextInput label="Nama stamp baru" isLabelHidden size="sm" placeholder="Nama stamp" value={name} onChange={(v) => setName(v.slice(0, 40))} />
      <Button className="coarse:min-h-11" label="Simpan sebagai stamp" type="submit" variant="secondary" size="sm" width="100%" />
    </form>
  )
}

// Isi bagian "Stamp" (lipatan + lazy-load di Properti lantai). Klik kartu = pilih (G taruh di kursor), klik lagi = taruh di tengah tampilan
export default function StampsSection({ ctx }: { ctx: EditorCtx }) {
  const { custom, armed, arm, remove } = useStamps()
  const card = (s: Stamp) => (
    <li key={s.id} className="flex items-start gap-1 rounded-card border border-line p-1">
      <button
        type="button"
        aria-pressed={armed === s.id}
        title={armed === s.id ? 'Klik lagi: taruh di tengah tampilan, G: taruh di kursor' : 'Pilih stamp'}
        className={cn('text-body cursor-pointer rounded-control px-3 py-2 transition-colors duration-fast ease-out min-w-0 flex-1 text-left coarse:min-h-11', armed === s.id ? 'bg-surface-selected text-interactive ring-1 ring-interactive/30' : 'text-fg hover:bg-surface-subtle')}
        onClick={() => (armed === s.id ? placeArmedAt(view.center) : arm(s.id))}
      >
        <span className="block truncate font-emphasis">{s.name}</span>
        <span className="block text-caption text-fg-muted" style={{ marginTop: 2 }}>{contents(s) || 'ruangan'}</span>
      </button>
      {!s.builtin && (
        <ConfirmAction iconOnly iconVariant="ghost" size="sm" danger label={`Hapus stamp ${s.name}`} icon={<X aria-hidden="true" className="w-4 h-4 shrink-0" />}
          question={`Hapus stamp "${s.name}"?`} confirmText="Hapus" onConfirm={() => remove(s.id)} />
      )}
    </li>
  )
  return (
    <div className="flex flex-col gap-2">
      <p className="text-caption leading-relaxed text-fg-muted">Klik untuk memilih, klik lagi untuk menaruh di tengah tampilan. <kbd className="text-caption rounded-badge border border-line bg-surface px-2 py-px whitespace-nowrap text-fg">G</kbd> menaruh di posisi kursor.</p>
      <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0">{[...BUILTIN_STAMPS, ...custom].map(card)}</ul>
      {armed && <Button className="coarse:min-h-11" label="Lepas stamp" variant="ghost" size="sm" width="100%" onClick={() => arm(null)} />}
      <SaveStampForm ctx={ctx} />
    </div>
  )
}
