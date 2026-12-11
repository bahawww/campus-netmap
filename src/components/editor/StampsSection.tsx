import { useState } from 'react'
import { X } from '../../icons'
import { view } from '../../editorStore'
import { placeArmedAt, saveSelectionAsStamp } from '../../stampActions'
import { BUILTIN_STAMPS, useStamps, type Stamp } from '../../stamps'
import { TextInput } from '@astryxdesign/core/TextInput'
import { cx, hint, item, kbd, sub } from '../../ui'
import { Button } from '@astryxdesign/core/Button'
import { ConfirmAction } from '../ConfirmAction'
import type { EditorCtx } from './ctx'

const TYPE: Record<string, string> = { ap: 'AP', switch: 'switch', router: 'router', server: 'server' }
const contents = (s: Stamp) => [
  s.rooms.length > 1 && `${s.rooms.length} ruangan`,
  ...Object.entries(s.devices.reduce<Record<string, number>>((t, d) => ({ ...t, [d.type]: (t[d.type] ?? 0) + 1 }), {})).map(([k, n]) => `${n > 1 ? `${n} ` : ''}${TYPE[k] ?? k}`),
  s.doors.length > 0 && 'pintu',
  s.links.length > 0 && `${s.links.length} kabel`,
].filter(Boolean).join(' + ')

// Isi bagian "Stamp" (lipatan + lazy-load di Properti lantai). Klik kartu = pilih (G taruh di kursor), klik lagi = taruh di tengah tampilan
export default function StampsSection({ ctx }: { ctx: EditorCtx }) {
  const { custom, armed, arm, remove } = useStamps()
  const [name, setName] = useState('')
  const canSave = ctx.bmode ? false : ctx.sel.some((r) => r.properties.kind !== 'stair') || ctx.devs.some((f) => ctx.selectedIds.includes(f.properties.id))
  const card = (s: Stamp) => (
    <li key={s.id} className="flex items-start gap-1 rounded-card border border-(--color-border) p-1">
      <button
        type="button"
        aria-pressed={armed === s.id}
        title={armed === s.id ? 'Klik lagi: taruh di tengah tampilan · G: taruh di kursor' : 'Pilih stamp'}
        className={cx(item(armed === s.id), 'min-w-0 flex-1 text-left pointer-coarse:min-h-11')}
        onClick={() => (armed === s.id ? placeArmedAt(view.center) : arm(s.id))}
      >
        <span className="block truncate font-title">{s.name}</span>
        <span className={sub}>{contents(s) || 'ruangan'}</span>
      </button>
      {!s.builtin && (
        <ConfirmAction iconOnly iconVariant="ghost" size="sm" danger label={`Hapus stamp ${s.name}`} icon={<X aria-hidden="true" className="size-4 shrink-0" />}
          question={`Hapus stamp "${s.name}"?`} confirmText="Hapus" onConfirm={() => remove(s.id)} />
      )}
    </li>
  )
  return (
    <div className="flex flex-col gap-1.5">
      <p className={hint}>Klik untuk memilih, klik lagi untuk menaruh di tengah tampilan. <kbd className={kbd}>G</kbd> menaruh di posisi kursor.</p>
      <ul className="m-0 grid list-none grid-cols-1 gap-1.5 p-0">{[...BUILTIN_STAMPS, ...custom].map(card)}</ul>
      {armed && <Button className="pointer-coarse:min-h-11" label="Lepas stamp" variant="ghost" size="sm" width="100%" onClick={() => arm(null)} />}
      {canSave && (
        <form className="flex flex-col gap-1.5" onSubmit={(e) => { e.preventDefault(); if (saveSelectionAsStamp(name.trim())) setName('') }}>
          <TextInput label="Nama stamp baru" isLabelHidden size="sm" placeholder="Nama stamp" value={name} onChange={(v) => setName(v.slice(0, 40))} />
          <Button className="pointer-coarse:min-h-11" label="Simpan pilihan sebagai stamp" type="submit" variant="secondary" size="sm" width="100%" />
        </form>
      )}
    </div>
  )
}
