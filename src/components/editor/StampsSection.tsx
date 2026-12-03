import { useState } from 'react'
import { X } from '../../icons'
import { view } from '../../editorStore'
import { placeArmedAt, saveSelectionAsStamp } from '../../stampActions'
import { BUILTIN_STAMPS, useStamps, type Stamp } from '../../stamps'
import { cx, hint, input, item, kbd, section, sub, summary } from '../../ui'
import { Button } from '../ui/Button'
import { InlineConfirm } from '../ui/InlineConfirm'
import type { EditorCtx } from './ctx'

const TYPE: Record<string, string> = { ap: 'AP', switch: 'switch', router: 'router', server: 'server' }
const contents = (s: Stamp) => [
  s.rooms.length > 1 && `${s.rooms.length} ruangan`,
  ...Object.entries(s.devices.reduce<Record<string, number>>((t, d) => ({ ...t, [d.type]: (t[d.type] ?? 0) + 1 }), {})).map(([k, n]) => `${n > 1 ? `${n} ` : ''}${TYPE[k] ?? k}`),
  s.doors.length > 0 && 'pintu',
  s.links.length > 0 && `${s.links.length} kabel`,
].filter(Boolean).join(' + ')

// Stamp: klik kartu = pilih (G taruh di kursor), klik lagi = taruh di tengah tampilan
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
        <span className={cx(sub, 'truncate')}>{contents(s) || 'ruangan'}</span>
      </button>
      {!s.builtin && (
        <InlineConfirm iconOnly iconVariant="ghost" size="sm" danger label={`Hapus stamp ${s.name}`} icon={<X aria-hidden="true" className="size-4 shrink-0" />}
          question={`Hapus stamp "${s.name}"?`} confirmText="Hapus" onConfirm={() => remove(s.id)} />
      )}
    </li>
  )
  return (
    <details className={section}>
      <summary className={cx(summary, 'pointer-coarse:min-h-11')}>Stamp{armed && <span className="ml-auto text-caption text-(--color-accent)">aktif</span>}</summary>
      <div className="mt-2 space-y-2">
        <p className={hint}>Klik untuk memilih, klik lagi untuk menaruh di tengah tampilan. <kbd className={kbd}>G</kbd> menaruh di posisi kursor.</p>
        <ul className="m-0 grid list-none grid-cols-1 gap-1.5 p-0">{[...BUILTIN_STAMPS, ...custom].map(card)}</ul>
        {armed && <Button variant="ghost" size="sm" className="w-full" onClick={() => arm(null)}>Lepas stamp</Button>}
        {canSave && (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (saveSelectionAsStamp(name.trim())) setName('') }}>
            <input aria-label="Nama stamp baru" placeholder="Nama stamp" maxLength={40} className={input} value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" variant="secondary" size="md" className="w-full">Simpan pilihan sebagai stamp</Button>
          </form>
        )}
      </div>
    </details>
  )
}
