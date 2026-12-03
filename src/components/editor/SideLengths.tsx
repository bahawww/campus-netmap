import { useState } from 'react'
import { useDataStore } from '../../dataStore'
import { distM, simpleRing, type Pt } from '../../geo'
import { cx, err, grid2, hint, summary } from '../../ui'
import { NumField } from '../inspectors'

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
  const [rev, setRev] = useState(0) // remount isian yang ditolak supaya kembali ke nilai lama
  const commit = (i: number, v: number) => {
    const next = withSideLength(pts, i, v)
    const ds = useDataStore.getState()
    const why = !(v > 0) ? 'panjang harus lebih dari 0' : !next ? 'bentuk ruangan jadi bersilang' : !ds.canPlace([[id, next]]) ? 'ruangan keluar dari bentuk lantai' : ''
    if (why) { setMsg(`Sisi ${i + 1} tidak diubah: ${why}.`); setRev((r) => r + 1); return }
    ds.setPts([[id, next!]])
    setMsg('')
  }
  return (
    <details className="group mt-2 text-caption">
      <summary className={cx(summary, 'pointer-coarse:min-h-11')}>Panjang sisi ({pts.length})</summary>
      <div className={grid2}>
        {pts.map((p, i) => (
          <NumField key={`${i}-${rev}`} label={`Sisi ${i + 1} (m)`} value={distM(p, pts[(i + 1) % pts.length])} step="0.1" min="0.1" disabled={locked} onCommit={(v) => commit(i, v)} />
        ))}
      </div>
      {msg && <p className={err} role="alert">{msg}</p>}
      <p className={hint}>Titik ujung sisi digeser searah sisinya; titik lain tetap.</p>
    </details>
  )
}
