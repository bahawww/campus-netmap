import { corridorApPoints } from '../../editorArray'
import { open, type Pt } from '../../geo'
import { runCorridorAps, runRepeat, useArrayParams } from '../../stampActions'
import { cx, grid2, hint, section, summary } from '../../ui'
import { NumField } from '../inspectors'
import { Button } from '../ui/Button'
import type { EditorCtx } from './ctx'

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

// Larik untuk pilihan aktif: ulangi N salinan berjarak tetap; koridor tunggal juga dapat "AP tiap X m"
export default function ArraySection({ ctx }: { ctx: EditorCtx }) {
  const p = useArrayParams()
  const { sel, devs, selectedIds, data, building, level } = ctx
  const canCopy = sel.some((r) => r.properties.kind !== 'stair') || devs.some((f) => selectedIds.includes(f.properties.id))
  const corridor = selectedIds.length === 1 && sel[0]?.properties.kind === 'corridor' ? sel[0] : null
  if (ctx.bmode || (!canCopy && !corridor)) return null
  const aps = corridor ? data.devices.features.filter((f) => f.properties.building === building.id && f.properties.level === level && f.properties.type === 'ap').map((f) => f.geometry.coordinates as Pt) : []
  const nAp = corridor ? corridorApPoints(open(corridor.geometry.coordinates[0] as Pt[]), p.apStep, aps).length : 0
  return (
    <details className={section}>
      <summary className={cx(summary, 'pointer-coarse:min-h-11')}>Ulangi (larik)</summary>
      <div className="mt-2 space-y-2">
        {canCopy && <>
          <div className="grid grid-cols-3 gap-x-2">
            <NumField label="Jumlah" value={p.n} digits={0} step="1" min="1" max="100" onCommit={(v) => p.set({ n: Math.round(clamp(v, 1, 100)) })} />
            <NumField label="Geser X (m)" value={p.dx} digits={1} step="0.5" onCommit={(v) => p.set({ dx: clamp(v, -500, 500) })} />
            <NumField label="Geser Y (m)" value={p.dy} digits={1} step="0.5" onCommit={(v) => p.set({ dy: clamp(v, -500, 500) })} />
          </div>
          <Button variant="secondary" size="md" className="w-full" disabled={!p.dx && !p.dy} onClick={runRepeat}>Ulangi {p.n}×</Button>
          <p className={hint}>Salinan ke-k bergeser k × (X, Y); kabel antar perangkat terpilih ikut tiap salinan. Satu Ctrl+Z membatalkan semuanya.</p>
        </>}
        {corridor && <>
          <div className={grid2}>
            <NumField label="AP tiap (m)" value={p.apStep} digits={1} step="1" min="2" max="100" onCommit={(v) => p.set({ apStep: clamp(v, 2, 100) })} />
          </div>
          <Button variant="secondary" size="md" className="w-full" disabled={!nAp} onClick={runCorridorAps}>{nAp ? `Tambah ${nAp} AP di koridor` : 'Tidak ada titik AP baru'}</Button>
        </>}
      </div>
    </details>
  )
}
