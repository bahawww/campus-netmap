import { useMemo } from 'react'
import type { Data } from '../dataStore'
import { diffData, formatDiffBreakdown } from '../diff'
import { RESTORE_KIND, useDiffStore, type RestorePatch } from '../diffStore'
import { usePending } from '../pending'
import { MAP } from '../mapPalette'
import { useTheme } from '../theme'
import { Button } from '../ui'

export default function DiffBar({ data }: { data: Data }) {
  const active = useDiffStore((s) => s.active)
  const exit = useDiffStore((s) => s.exit)
  // Pratinjau pemulihan yang belum dikonfirmasi server: garis putus, judul "Memulihkan"
  const restoreOp = usePending((s) => s.ops.find((o) => o.kind === RESTORE_KIND && o.status === 'pending'))
  const restoring = !!restoreOp && (!active || restoreOp.target === active.version.id)
  const dark = useTheme((s) => s.dark)
  const pal = dark ? MAP.dark : MAP.light
  const diff = useMemo(() => (active ? diffData(active.oldData, data) : null), [active, data])
  if (restoring && !active) return (
    <div role="status" data-pending="pending" className="enter pointer-events-auto max-w-full flex items-center rounded-card border border-line-strong bg-surface px-3 py-2 text-fg shadow-popover gap-3 text-caption">
      <span className="font-emphasis">Memulihkan: {(restoreOp.patch as RestorePatch).version.label}</span>
      <span className="text-fg-muted">Memuat pratinjau</span>
    </div>
  )
  if (!active || !diff) return null
  const detail = formatDiffBreakdown(diff)
  return (
    <div role="status" data-pending={restoring ? 'pending' : undefined} className="enter pointer-events-auto max-w-full flex items-center rounded-card border border-line-strong bg-surface px-3 py-2 text-fg shadow-popover flex-wrap gap-x-3 gap-y-2 text-caption">
      <span className="font-emphasis">{restoring ? 'Memulihkan' : 'Bandingkan'}: {active.version.label}</span>
      {diff.counts.total === 0 ? (
        <span className="text-fg-muted">Tidak ada perubahan</span>
      ) : (
        <span className="flex flex-wrap items-center gap-2 tabular-nums">
          <span className="inline-flex items-center gap-1 font-emphasis" style={{ color: pal.diff.added }}>
            <span aria-hidden="true" className="w-2 h-2 rounded-pill" style={{ background: pal.diff.added }} />+{diff.counts.added} ditambah
          </span>
          <span className="inline-flex items-center gap-1 font-emphasis" style={{ color: pal.diff.modified }}>
            <span aria-hidden="true" className="w-2 h-2 rounded-pill" style={{ background: pal.diff.modified }} />~{diff.counts.modified} diubah
          </span>
          <span className="inline-flex items-center gap-1 font-emphasis" style={{ color: pal.diff.removed }}>
            <span aria-hidden="true" className="w-2 h-2 rounded-pill" style={{ background: pal.diff.removed }} />-{diff.counts.removed} dihapus
          </span>
          {detail && <span className="text-fg-muted">({detail})</span>}
        </span>
      )}
      <span className="ml-auto">
        <Button label="Keluar mode banding" size="sm" variant="secondary" onClick={exit} />
      </span>
    </div>
  )
}
