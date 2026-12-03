import { useState } from 'react'
import { copyToFloors } from '../../floorOps'
import { check, chk, cx, hint, section, sectionBody, summary } from '../../ui'
import { Button } from '../ui/Button'
import { type EditorCtx } from './ctx'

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
    <details className={section}>
      <summary className={cx(summary, 'pointer-coarse:min-h-11')}>Salin ke lantai…</summary>
      <div className={sectionBody}>
        <fieldset>
          <legend className={hint}>Posisi sama; tangga tidak ikut; kabel antar perangkat tersalin ikut dibuat</legend>
          {others.map((f) => (
            <label key={f.level} className={`${chk} pointer-coarse:min-h-11`}>
              <input type="checkbox" className={check} checked={picked.includes(f.level)} onChange={(e) => { setMsg(''); setWant(e.target.checked ? [...picked, f.level] : picked.filter((l) => l !== f.level)) }} />
              {f.name}
            </label>
          ))}
        </fieldset>
        <Button variant="secondary" size="md" className="mt-1 w-full pointer-coarse:min-h-11" disabled={!picked.length} onClick={run}>
          Salin ke {picked.length} lantai
        </Button>
        {msg && <p role="status" className={`${hint} mt-1`}>{msg}</p>}
      </div>
    </details>
  )
}
