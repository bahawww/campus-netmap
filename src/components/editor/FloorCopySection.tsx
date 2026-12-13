import { useState } from 'react'
import { Copy } from '../../icons'
import { copyToFloors } from '../../floorOps'
import * as stylex from '@stylexjs/stylex'
import { bp } from '../../styles/app.stylex'
import { kit } from '../../styles/kit'
import { Button } from '@astryxdesign/core/Button'
import { type EditorCtx } from './ctx'
import { Fold, SwitchRow } from './kit'

// Salin pilihan (ruangan + perangkat lantai ini) ke beberapa lantai sekaligus, posisi sama. Tertutup bawaan.
export function FloorCopySection({ ctx }: { ctx: EditorCtx }) {
  const { floors, level, sel, devs, selectedIds } = ctx
  const [want, setWant] = useState<number[]>([])
  const [msg, setMsg] = useState('')
  const n = sel.length + devs.filter((f) => selectedIds.includes(f.properties.id)).length
  const others = floors.filter((f) => f.level !== level)
  if (!n || !others.length) return null
  const picked = want.filter((l) => others.some((f) => f.level === l))
  const run = () => {
    const r = copyToFloors(picked)
    setMsg(`${r.made.length} item disalin ke ${picked.length} lantai${r.skipped ? ` · ${r.skipped} dari ${r.total} dilewati (tangga / di luar bentuk lantai)` : ''}`)
    setWant([])
  }
  return (
    <Fold icon={Copy} label="Salin ke lantai…">
      <p {...stylex.props(kit.hint)}>Posisi sama; tangga tidak ikut; kabel antar perangkat tersalin ikut dibuat</p>
      {others.map((f) => (
        <SwitchRow key={f.level} label={f.name} value={picked.includes(f.level)} onChange={(v) => { setMsg(''); setWant(v ? [...picked, f.level] : picked.filter((l) => l !== f.level)) }} />
      ))}
      <Button xstyle={s.coarse} label={`Salin ke ${picked.length} lantai`} variant="secondary" size="sm" width="100%" isDisabled={!picked.length} onClick={run} />
      {msg && <p role="status" {...stylex.props(kit.hint)}>{msg}</p>}
    </Fold>
  )
}

const s = stylex.create({
  coarse: { minHeight: { default: null, [bp.coarse]: '2.75rem' } },
})
