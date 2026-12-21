import { useState } from 'react'
import { useDataStore } from '../../dataStore'
import { distM, simpleRing, type Pt } from '../../geo'
import { Ruler } from '../../icons'
import { Fold, NumScrub, PropRow } from './kit'

// Sisi i (titik i → i+1) dibuat sepanjang len meter: titik ujung digeser searah sisi. null = panjang ≤ 0 atau ring jadi bersilang.
export function withSideLength(pts: Pt[], i: number, len: number): Pt[] | null {
  const n = pts.length, j = (i + 1) % n, a = pts[i], b = pts[j]
  const cur = distM(a, b)
  if (!(len > 0) || !cur) return null
  const at = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  // distM memakai lintang tengah: satu koreksi membuat panjangnya tepat
  let t = len / cur
  t *= len / distM(a, at(t))
  const next = pts.map((q, k) => (k === j ? at(t) : q))
  return simpleRing(next) ? next : null
}

// Panjang tiap sisi ruangan sebagai isian angka; tertutup bawaan supaya panel tetap ringkas
export function SideLengths({ id, pts, locked }: { id: string; pts: Pt[]; locked?: boolean }) {
  const [msg, setMsg] = useState('')
  const scopeKey = `${id}|${pts.length}`
  const [seenScope, setSeenScope] = useState(scopeKey)
  if (scopeKey !== seenScope) {
    setSeenScope(scopeKey)
    setMsg('')
  }
  const commit = (i: number, v: number) => {
    const next = withSideLength(pts, i, v)
    const ds = useDataStore.getState()
    const why = !(v > 0) ? 'panjang harus lebih dari 0' : !next ? 'bentuk ruangan jadi bersilang' : !ds.canPlace([[id, next]]) ? 'ruangan keluar dari bentuk lantai' : ''
    if (why) { setMsg(`Sisi ${i + 1} tidak diubah: ${why}.`); return }
    ds.setPts([[id, next!]])
    setMsg('')
  }
  return (
    <Fold icon={Ruler} label={`Panjang sisi (${pts.length})`}>
      {pts.map((p, i) => (
        <PropRow key={i} label={`Sisi ${i + 1}`}>
          <NumScrub label="" ariaLabel={`Sisi ${i + 1} (m)`} value={distM(p, pts[(i + 1) % pts.length])} digits={2} step={0.1} min={0.1} unit="m" disabled={locked} onCommit={(v) => commit(i, v)} />
        </PropRow>
      ))}
      {msg && <p className="text-caption font-emphasis text-status-danger" role="alert">{msg}</p>}
      <p className="text-caption leading-relaxed text-fg-muted">Titik ujung sisi digeser searah sisinya; titik lain tetap.</p>
    </Fold>
  )
}
