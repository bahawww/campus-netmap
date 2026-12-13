import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLog, useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { diffData, formatDiffBreakdown } from '../diff'
import { overlayVersions, prefetchVersion, refreshVersions, RESTORE_KIND, restoreVersion, SAVE_KIND, saveVersion, type SavePatch, useDiffStore, useVersions } from '../diffStore'
import { MAP } from '../mapPalette'
import { usePending } from '../pending'
import { useTheme } from '../theme'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { EmptyFigure } from './EmptyFigure'
import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { ConfirmAction } from './ConfirmAction'
import { toast } from '../toast'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import * as stylex from '@stylexjs/stylex'
import { c, r } from '../styles/app.stylex'
import { kit } from '../styles/kit'
import { t, fw, u } from '../styles/ui'
import { dateTime } from '../format'

const s = stylex.create({
  // Daftar bergaris pemisah (dulu divide-y divide-(--color-border)): garis di bawah tiap li kecuali yang terakhir, warna di keempat sisi
  list: { marginTop: '0.25rem', marginBottom: '0.5rem', maxHeight: '15rem', listStyleType: 'none', overflow: 'auto', padding: 0 },
  li: {
    borderTopStyle: { default: null, ':not(:last-child)': 'solid' },
    borderBottomStyle: { default: null, ':not(:last-child)': 'solid' },
    borderTopWidth: { default: null, ':not(:last-child)': 0 },
    borderBottomWidth: { default: null, ':not(:last-child)': 1 },
    borderColor: { default: null, ':not(:last-child)': c.border },
    paddingBlock: '0.5rem',
  },
  // space-y-2 dulu: jarak di bawah Skeleton yang bukan terakhir
  skelGap: { marginBottom: { default: '0.5rem', ':last-child': 0 } },
  liCol: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.25rem' },
  // kit.section hanya mewarnai sisi atas; border-t Tailwind mewarnai keempat sisi
  sect: { borderColor: c.border },
  muted: { color: c.muted },
  subtle: { color: c.subtle },
  fg: { color: c.fg },
  num: { fontVariantNumeric: 'tabular-nums' },
  cmp: { marginBlock: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.375rem', borderRadius: r.ctl, borderWidth: 1, borderStyle: 'solid', borderColor: c.borderStrong, backgroundColor: c.surface, padding: '0.625rem' },
  cmpHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
  counts: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: '0.75rem', rowGap: '0.25rem', fontVariantNumeric: 'tabular-nums' },
  count: { display: 'inline-flex', alignItems: 'center', gap: '0.25rem' },
  dot: { width: '0.5rem', height: '0.5rem', borderRadius: 9999 },
  verHead: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' },
  verActs: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.375rem' },
})

// Riwayat perubahan (siapa mengubah apa) + versi data (snapshot di server, bisa dikembalikan)
const time = (t: number) => dateTime(t, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function HistoryPanel() {
  const log = useLog((s) => s.log)
  const isAdmin = useMe((s) => s.role === 'admin')
  const curData = useDataStore((s) => s.data)
  const diffActive = useDiffStore((s) => s.active)
  const diffLoadingId = useDiffStore((s) => s.loadingId)
  const diffError = useDiffStore((s) => s.error)
  const compare = useDiffStore((s) => s.compare)
  const exitDiff = useDiffStore((s) => s.exit)
  const dark = useTheme((s) => s.dark)
  const pal = dark ? MAP.dark : MAP.light
  const diff = useMemo(() => (diffActive && curData ? diffData(diffActive.oldData, curData) : null), [diffActive, curData])
  const list = useVersions((s) => s.list) // null = masih memuat
  const ops = usePending((s) => s.ops)
  const rows = overlayVersions(list, ops)
  const pendingIds = new Set(ops.map((o) => o.id))
  const failedSaves = ops.filter((o) => o.kind === SAVE_KIND && o.status === 'failed')
  const failedRestore = (id: string) => ops.find((o) => o.kind === RESTORE_KIND && o.target === id && o.status === 'failed')
  const [label, setLabel] = useState('')
  const [msg, setMsg] = useState('')
  const [open, setOpen] = useState(false)
  const reload = useCallback(() => { refreshVersions().catch(() => { useVersions.setState((s) => ({ list: s.list ?? [] })); setMsg('Gagal memuat versi') }) }, [])
  useEffect(() => { if (open) reload() }, [open, reload])

  return (
    <details {...stylex.props(kit.section, s.sect)} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary {...stylex.props(kit.summary)}>Riwayat &amp; versi</summary>
      {open && <>{/* isi hanya dirender saat dibuka */}
      <h3 {...stylex.props(kit.h3)}>Versi data</h3>
      <div {...stylex.props(kit.row)}>
        {/* native: isian panel editor (kit.field) */}
        <input {...stylex.props(kit.field, kit.input)} aria-label="Nama versi" value={label} placeholder="Nama versi (mis. sebelum bimbingan)" onChange={(e) => setLabel(e.target.value)} />
        <Button label="Simpan versi" variant="secondary" size="md" onClick={() => { saveVersion(label.trim() || 'Manual'); setLabel('') }} />
      </div>
      {msg && <p {...stylex.props(kit.hint)}>{msg}</p>}
      {diffError && <p {...stylex.props(kit.hint)} role="alert">{diffError}</p>}
      {diffActive && diff && (
        <div role="status" {...stylex.props(s.cmp, t.caption)}>
          <div {...stylex.props(s.cmpHead)}>
            <strong {...stylex.props(u.truncate, fw.title, s.fg)}>Bandingkan: {diffActive.version.label}</strong>
            <Button label="Keluar banding" variant="secondary" size="sm" onClick={exitDiff} />
          </div>
          {diff.counts.total === 0 ? (
            <span {...stylex.props(s.muted)}>Tidak ada perubahan dibanding kondisi sekarang.</span>
          ) : (
            <>
              <div {...stylex.props(s.counts)}>
                <span {...stylex.props(s.count, fw.title)} style={{ color: pal.diff.added }}>
                  <span aria-hidden="true" {...stylex.props(s.dot)} style={{ background: pal.diff.added }} />+{diff.counts.added} ditambah
                </span>
                <span {...stylex.props(s.count, fw.title)} style={{ color: pal.diff.modified }}>
                  <span aria-hidden="true" {...stylex.props(s.dot)} style={{ background: pal.diff.modified }} />~{diff.counts.modified} diubah
                </span>
                <span {...stylex.props(s.count, fw.title)} style={{ color: pal.diff.removed }}>
                  <span aria-hidden="true" {...stylex.props(s.dot)} style={{ background: pal.diff.removed }} />-{diff.counts.removed} dihapus
                </span>
              </div>
              <small {...stylex.props(s.muted, s.num)}>{formatDiffBreakdown(diff)}</small>
            </>
          )}
        </div>
      )}
      <ul {...stylex.props(s.list, t.caption)}>
        {list === null && <li role="status" aria-label="Memuat versi…" {...stylex.props(s.li)}><Skeleton width="100%" height={36} xstyle={s.skelGap} /><Skeleton width="100%" height={36} xstyle={s.skelGap} /></li>}
        {list?.length === 0 && failedSaves.length === 0 && (
          <li {...stylex.props(s.li)}>
            <EmptyState isCompact icon={<EmptyFigure name="Branches" label="Branches: belum ada versi" />} title="Belum ada versi" description="Versi otomatis dibuat tiap ±5 menit ada perubahan." actions={<Button label="Simpan versi" variant="secondary" size="md" onClick={() => saveVersion('Manual')} />} />
          </li>
        )}
        {failedSaves.map((o) => (
          <li key={o.id} data-pending="failed" {...stylex.props(s.li, s.liCol)}>
            <strong {...stylex.props(fw.title, s.fg)}>{(o.patch as SavePatch).label}</strong>
            <small role="alert" {...stylex.props(kit.hint)}>Gagal menyimpan: {o.error}</small>
          </li>
        ))}
        {rows.slice(0, 30).map((v) => {
          const isTemp = pendingIds.has(v.id) // versi baru yang belum dikonfirmasi server (id = id op)
          const failed = failedRestore(v.id)
          const restoring = ops.some((o) => o.kind === RESTORE_KIND && o.target === v.id && o.status === 'pending')
          const isComparing = diffActive?.version.id === v.id
          return (
          <li
            key={v.id}
            data-pending={isTemp || restoring ? 'pending' : failed ? 'failed' : undefined}
            onMouseEnter={() => void prefetchVersion(v.id)}
            onFocus={() => void prefetchVersion(v.id)}
            {...stylex.props(s.li, s.liCol)}
          >
            <div {...stylex.props(s.verHead)}>
              <strong {...stylex.props(fw.title, s.fg)}>{v.label}</strong>
              {!v.auto && <Badge variant="info" label="Manual" />}
              {isComparing && <Badge variant="warning" label="Dibandingkan" />}
              <small {...stylex.props(s.subtle, s.num)}>{isTemp ? 'menunggu server' : time(v.t)}</small>
            </div>
            <small {...stylex.props(s.muted, s.num)}>{v.counts.buildings} gedung · {v.counts.rooms} ruangan · {v.counts.devices} perangkat · {v.counts.links} kabel</small>
            {failed && <small role="alert" {...stylex.props(kit.hint)}>Gagal mengembalikan: {failed.error}</small>}
            {!isTemp && (
            <div {...stylex.props(s.verActs)}>
              <Button label={diffLoadingId === v.id ? 'Memuat…' : isComparing ? 'Keluar banding' : 'Bandingkan dengan sekarang'} variant={isComparing ? 'primary' : 'secondary'} size="sm" isDisabled={diffLoadingId === v.id} onClick={async () => {
                  if (isComparing) { exitDiff(); return }
                  const ok = await compare(v)
                  if (!ok) toast.error('Gagal memuat snapshot versi')
                }} />
              {isAdmin && (
                <ConfirmAction
                  variant="secondary"
                  size="sm"
                  label="Kembalikan"
                  question={`Kembalikan data ke versi "${v.label}"?`}
                  body={`Versi ${time(v.t)}.\nKondisi sekarang disimpan dulu sebagai versi baru, dan semua editor yang online ikut berubah.`}
                  confirmText="Kembalikan"
                  danger
                  onConfirm={() => restoreVersion(v)}
                />
              )}
            </div>
            )}
          </li>
          )
        })}
      </ul>
      <h3 {...stylex.props(kit.h3)}>Log perubahan</h3>
      <ul {...stylex.props(s.list, t.caption)}>
        {log.length === 0 && <li {...stylex.props(s.li, s.muted)}>Belum ada perubahan sejak log dinyalakan.</li>}
        {log.slice(0, 60).map((l, i) => <li key={i} {...stylex.props(s.li)}><small {...stylex.props(s.subtle, s.num)}>{time(l.t)}</small> <strong {...stylex.props(fw.title, s.fg)}>{l.u}</strong> {l.x}</li>)}
      </ul>
      </>}
    </details>
  )
}
