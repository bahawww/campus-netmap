import { useState } from 'react'
import { Copy } from '../../icons'
import { copyToFloors } from '../../floorOps'
import { Button } from '../../ui'
import { type EditorCtx } from './ctx'
import { Fold, SwitchRow } from './kit'

// Salin pilihan (ruangan + perangkat lantai ini) ke beberapa lantai sekaligus, posisi sama. Tertutup bawaan.
export function FloorCopySection({ ctx }: { ctx: EditorCtx }) {
  const { building, floors, level, sel, devs, selectedIds } = ctx
  const [want, setWant] = useState<number[]>([])
  const [msg, setMsg] = useState('')
  const scopeKey = `${building?.id ?? ''}|${level}|${selectedIds.join(',')}`
  const [seenScope, setSeenScope] = useState(scopeKey)
  if (scopeKey !== seenScope) {
    setSeenScope(scopeKey)
    setWant([])
    setMsg('')
  }
  const n = sel.length + devs.filter((f) => selectedIds.includes(f.properties.id)).length
  const others = floors.filter((f) => f.level !== level)
  if (!n || !others.length) return null
  const picked = want.filter((l) => others.some((f) => f.level === l))
  const run = () => {
    const r = copyToFloors(picked)
    setMsg(`${r.made.length} item disalin ke ${picked.length} lantai${r.skipped ? `, ${r.skipped} dari ${r.total} dilewati (tangga / di luar bentuk lantai)` : ''}`)
    setWant([])
  }
  return (
    <Fold icon={Copy} label="Salin ke lantai…">
      <p className="text-caption leading-relaxed text-fg-muted">Posisi sama; tangga tidak ikut; kabel antar perangkat tersalin ikut dibuat</p>
      {others.map((f) => (
        <SwitchRow key={f.level} label={f.name} value={picked.includes(f.level)} onChange={(v) => { setMsg(''); setWant(v ? [...picked, f.level] : picked.filter((l) => l !== f.level)) }} />
      ))}
      <Button className="coarse:min-h-11" label={`Salin ke ${picked.length} lantai`} variant="secondary" size="sm" width="100%" isDisabled={!picked.length} onClick={run} />
      {msg && <p role="status" className="text-caption leading-relaxed text-fg-muted">{msg}</p>}
    </Fold>
  )
}
