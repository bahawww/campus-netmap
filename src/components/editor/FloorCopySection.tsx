import { useState } from 'react'
import { Copy } from '../../icons'
import { copyToFloors } from '../../floorOps'
import { hint } from '../../ui'
import { Button } from './controls'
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
      <p className={hint}>Posisi sama; tangga tidak ikut; kabel antar perangkat tersalin ikut dibuat</p>
      {others.map((f) => (
        <SwitchRow key={f.level} label={f.name} value={picked.includes(f.level)} onChange={(v) => { setMsg(''); setWant(v ? [...picked, f.level] : picked.filter((l) => l !== f.level)) }} />
      ))}
      <Button variant="secondary" size="sm" className="w-full" disabled={!picked.length} onClick={run}>
        Salin ke {picked.length} lantai
      </Button>
      {msg && <p role="status" className={hint}>{msg}</p>}
    </Fold>
  )
}
