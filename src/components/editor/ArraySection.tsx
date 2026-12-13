import { corridorApPoints } from '../../editorArray'
import { open, type Pt } from '../../geo'
import { runCorridorAps, runRepeat, useArrayParams } from '../../stampActions'
import { LayoutGrid } from '../../icons'
import * as stylex from '@stylexjs/stylex'
import { bp } from '../../styles/app.stylex'
import { kit } from '../../styles/kit'
import { Fold, NumScrub, PropRow } from './kit'
import { Button } from '@astryxdesign/core/Button'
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
    <Fold icon={LayoutGrid} label="Ulangi (larik)">
      {canCopy && <>
        <PropRow label="Jumlah"><NumScrub label="" ariaLabel="Jumlah" value={p.n} min={1} max={100} onCommit={(v) => p.set({ n: Math.round(clamp(v, 1, 100)) })} /></PropRow>
        <PropRow label="Geser X"><NumScrub label="" ariaLabel="Geser X (m)" value={p.dx} digits={1} step={0.5} unit="m" onCommit={(v) => p.set({ dx: clamp(v, -500, 500) })} /></PropRow>
        <PropRow label="Geser Y"><NumScrub label="" ariaLabel="Geser Y (m)" value={p.dy} digits={1} step={0.5} unit="m" onCommit={(v) => p.set({ dy: clamp(v, -500, 500) })} /></PropRow>
        <Button xstyle={s.coarse} label={`Ulangi ${p.n}×`} variant="secondary" size="sm" width="100%" isDisabled={!p.dx && !p.dy} onClick={runRepeat} />
        <p {...stylex.props(kit.hint)}>Salinan ke-k bergeser k × (X, Y); kabel antar perangkat terpilih ikut tiap salinan. Satu Ctrl+Z membatalkan semuanya.</p>
      </>}
      {corridor && <>
        <PropRow label="AP tiap"><NumScrub label="" ariaLabel="AP tiap (m)" value={p.apStep} digits={1} min={2} max={100} unit="m" onCommit={(v) => p.set({ apStep: clamp(v, 2, 100) })} /></PropRow>
        <Button xstyle={s.coarse} label={nAp ? `Tambah ${nAp} AP di koridor` : 'Tidak ada titik AP baru'} variant="secondary" size="sm" width="100%" isDisabled={!nAp} onClick={runCorridorAps} />
      </>}
    </Fold>
  )
}

const s = stylex.create({
  coarse: { minHeight: { default: null, [bp.coarse]: '2.75rem' } },
})
