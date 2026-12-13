import { useMemo } from 'react'
import * as stylex from '@stylexjs/stylex'
import type { Data } from '../dataStore'
import { diffData, formatDiffBreakdown } from '../diff'
import { RESTORE_KIND, useDiffStore, type RestorePatch } from '../diffStore'
import { usePending } from '../pending'
import { MAP } from '../mapPalette'
import { useTheme } from '../theme'
import { Button } from '@astryxdesign/core/Button'
import { c, r } from '../styles/app.stylex'
import { fw, t, u } from '../styles/ui'

const styles = stylex.create({
  bar: {
    pointerEvents: 'auto', maxWidth: '100%', display: 'flex', alignItems: 'center', borderRadius: r.card,
    borderWidth: 1, borderStyle: 'solid', borderColor: c.borderStrong, backgroundColor: c.bg,
    paddingInline: '0.75rem', paddingBlock: '0.5rem', color: c.fg, boxShadow: r.float,
  },
  barRow: { gap: '0.75rem' },
  barWrap: { flexWrap: 'wrap', columnGap: '0.75rem', rowGap: '0.5rem' },
  muted: { color: c.muted },
  counts: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', fontVariantNumeric: 'tabular-nums' },
  count: { display: 'inline-flex', alignItems: 'center', gap: '0.25rem' },
  dot: { width: '0.5rem', height: '0.5rem', borderRadius: r.pill },
  exit: { marginLeft: 'auto' },
})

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
    <div role="status" data-pending="pending" {...stylex.props(u.enter, styles.bar, styles.barRow, t.caption)}>
      <span {...stylex.props(fw.title)}>Memulihkan: {(restoreOp.patch as RestorePatch).version.label}</span>
      <span {...stylex.props(styles.muted)}>Memuat pratinjau</span>
    </div>
  )
  if (!active || !diff) return null
  const detail = formatDiffBreakdown(diff)
  return (
    <div role="status" data-pending={restoring ? 'pending' : undefined} {...stylex.props(u.enter, styles.bar, styles.barWrap, t.caption)}>
      <span {...stylex.props(fw.title)}>{restoring ? 'Memulihkan' : 'Bandingkan'}: {active.version.label}</span>
      {diff.counts.total === 0 ? (
        <span {...stylex.props(styles.muted)}>Tidak ada perubahan</span>
      ) : (
        <span {...stylex.props(styles.counts)}>
          <span {...stylex.props(styles.count, fw.title)} style={{ color: pal.diff.added }}>
            <span aria-hidden="true" {...stylex.props(styles.dot)} style={{ background: pal.diff.added }} />+{diff.counts.added} ditambah
          </span>
          <span {...stylex.props(styles.count, fw.title)} style={{ color: pal.diff.modified }}>
            <span aria-hidden="true" {...stylex.props(styles.dot)} style={{ background: pal.diff.modified }} />~{diff.counts.modified} diubah
          </span>
          <span {...stylex.props(styles.count, fw.title)} style={{ color: pal.diff.removed }}>
            <span aria-hidden="true" {...stylex.props(styles.dot)} style={{ background: pal.diff.removed }} />-{diff.counts.removed} dihapus
          </span>
          {detail && <span {...stylex.props(styles.muted)}>({detail})</span>}
        </span>
      )}
      <span {...stylex.props(styles.exit)}>
        <Button label="Keluar mode banding" size="sm" variant="secondary" onClick={exit} />
      </span>
    </div>
  )
}
