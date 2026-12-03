import { useMemo } from 'react'
import type { Data } from '../dataStore'
import { diffData, formatDiffBreakdown } from '../diff'
import { RESTORE_KIND, useDiffStore } from '../diffStore'
import { usePending } from '../pending'
import { MAP } from '../mapPalette'
import { useTheme } from '../theme'
import { Button } from '@astryxdesign/core/Button'

export default function DiffBar({ data }: { data: Data }) {
  const active = useDiffStore((s) => s.active)
  const exit = useDiffStore((s) => s.exit)
  // Pratinjau pemulihan yang belum dikonfirmasi server: garis putus, judul "Memulihkan"
  const restoring = usePending((s) => s.ops.some((o) => o.kind === RESTORE_KIND && o.status === 'pending' && o.target === active?.version.id))
  const dark = useTheme((s) => s.dark)
  const pal = dark ? MAP.dark : MAP.light
  const diff = useMemo(() => (active ? diffData(active.oldData, data) : null), [active, data])
  if (!active || !diff) return null
  const detail = formatDiffBreakdown(diff)
  return (
    <div role="status" data-pending={restoring ? 'pending' : undefined} className="enter pointer-events-auto flex max-w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-(--color-border-strong) bg-(--color-bg) px-3 py-2 text-caption text-(--color-fg) shadow-float">
      <span className="font-title">{restoring ? 'Memulihkan' : 'Bandingkan'}: {active.version.label}</span>
      {diff.counts.total === 0 ? (
        <span className="text-(--color-muted)">Tidak ada perubahan</span>
      ) : (
        <span className="flex flex-wrap items-center gap-2 tabular-nums">
          <span className="inline-flex items-center gap-1 font-title" style={{ color: pal.diff.added }}>
            <span aria-hidden="true" className="size-2 rounded-full" style={{ background: pal.diff.added }} />+{diff.counts.added} ditambah
          </span>
          <span className="inline-flex items-center gap-1 font-title" style={{ color: pal.diff.modified }}>
            <span aria-hidden="true" className="size-2 rounded-full" style={{ background: pal.diff.modified }} />~{diff.counts.modified} diubah
          </span>
          <span className="inline-flex items-center gap-1 font-title" style={{ color: pal.diff.removed }}>
            <span aria-hidden="true" className="size-2 rounded-full" style={{ background: pal.diff.removed }} />-{diff.counts.removed} dihapus
          </span>
          {detail && <span className="text-(--color-muted)">({detail})</span>}
        </span>
      )}
      <span className="ml-auto">
        <Button label="Keluar mode banding" size="sm" variant="secondary" onClick={exit} />
      </span>
    </div>
  )
}
