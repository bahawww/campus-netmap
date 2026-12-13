import { useState } from 'react'
import { X } from '../../icons'
import { view } from '../../editorStore'
import { placeArmedAt, saveSelectionAsStamp } from '../../stampActions'
import { BUILTIN_STAMPS, useStamps, type Stamp } from '../../stamps'
import { TextInput } from '@astryxdesign/core/TextInput'
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../../styles/app.stylex'
import { fw, u } from '../../styles/ui'
import { kit } from '../../styles/kit'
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
    <li key={s.id} {...stylex.props(st.card)}>
      <button
        type="button"
        aria-pressed={armed === s.id}
        title={armed === s.id ? 'Klik lagi: taruh di tengah tampilan · G: taruh di kursor' : 'Pilih stamp'}
        {...stylex.props(kit.item, armed === s.id ? kit.itemOn : kit.itemOff, st.pick)}
        onClick={() => (armed === s.id ? placeArmedAt(view.center) : arm(s.id))}
      >
        <span {...stylex.props(st.name, u.truncate, fw.title)}>{s.name}</span>
        <span {...stylex.props(kit.sub)}>{contents(s) || 'ruangan'}</span>
      </button>
      {!s.builtin && (
        <ConfirmAction iconOnly iconVariant="ghost" size="sm" danger label={`Hapus stamp ${s.name}`} icon={<X aria-hidden="true" {...stylex.props(st.x)} />}
          question={`Hapus stamp "${s.name}"?`} confirmText="Hapus" onConfirm={() => remove(s.id)} />
      )}
    </li>
  )
  return (
    <div {...stylex.props(st.col)}>
      <p {...stylex.props(kit.hint)}>Klik untuk memilih, klik lagi untuk menaruh di tengah tampilan. <kbd {...stylex.props(kit.kbd)}>G</kbd> menaruh di posisi kursor.</p>
      <ul {...stylex.props(st.grid)}>{[...BUILTIN_STAMPS, ...custom].map(card)}</ul>
      {armed && <Button xstyle={st.coarse} label="Lepas stamp" variant="ghost" size="sm" width="100%" onClick={() => arm(null)} />}
      {canSave && (
        <form {...stylex.props(st.col)} onSubmit={(e) => { e.preventDefault(); if (saveSelectionAsStamp(name.trim())) setName('') }}>
          <TextInput label="Nama stamp baru" isLabelHidden size="sm" placeholder="Nama stamp" value={name} onChange={(v) => setName(v.slice(0, 40))} />
          <Button xstyle={st.coarse} label="Simpan pilihan sebagai stamp" type="submit" variant="secondary" size="sm" width="100%" />
        </form>
      )}
    </div>
  )
}

const st = stylex.create({
  card: { display: 'flex', alignItems: 'flex-start', gap: '0.25rem', borderRadius: r.card, borderWidth: 1, borderStyle: 'solid', borderColor: c.border, padding: '0.25rem' },
  pick: { minWidth: 0, flex: 1, textAlign: 'left', minHeight: { default: null, [bp.coarse]: '2.75rem' } },
  name: { display: 'block' },
  x: { width: '1rem', height: '1rem', flexShrink: 0 },
  col: { display: 'flex', flexDirection: 'column', gap: '0.375rem' },
  grid: { margin: 0, display: 'grid', listStyleType: 'none', gridTemplateColumns: 'repeat(1, minmax(0, 1fr))', gap: '0.375rem', padding: 0 },
  coarse: { minHeight: { default: null, [bp.coarse]: '2.75rem' } },
})
