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
import { h3, hint, input, row, section, summary } from '../ui'
import { dateTime } from '../format'

const versList = 'my-1 mb-2 max-h-60 list-none divide-y divide-(--color-border) overflow-auto p-0 text-caption'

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
    <details className={section} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className={summary}>Riwayat &amp; versi</summary>
      {open && <>{/* isi hanya dirender saat dibuka */}
      <h3 className={h3}>Versi data</h3>
      <div className={row}>
        <input className={input} aria-label="Nama versi" value={label} placeholder="Nama versi (mis. sebelum bimbingan)" onChange={(e) => setLabel(e.target.value)} />
        <Button label="Simpan versi" variant="secondary" size="md" onClick={() => { saveVersion(label.trim() || 'Manual'); setLabel('') }} />
      </div>
      {msg && <p className={hint}>{msg}</p>}
      {diffError && <p className={hint} role="alert">{diffError}</p>}
      {diffActive && diff && (
        <div role="status" className="my-2 flex flex-col gap-1.5 rounded-ctl border border-(--color-border-strong) bg-(--color-surface) p-2.5 text-caption">
          <div className="flex items-center justify-between gap-2">
            <strong className="truncate font-title text-(--color-fg)">Bandingkan: {diffActive.version.label}</strong>
            <Button label="Keluar banding" variant="secondary" size="sm" onClick={exitDiff} />
          </div>
          {diff.counts.total === 0 ? (
            <span className="text-(--color-muted)">Tidak ada perubahan dibanding kondisi sekarang.</span>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                <span className="inline-flex items-center gap-1 font-title" style={{ color: pal.diff.added }}>
                  <span aria-hidden="true" className="size-2 rounded-full" style={{ background: pal.diff.added }} />+{diff.counts.added} ditambah
                </span>
                <span className="inline-flex items-center gap-1 font-title" style={{ color: pal.diff.modified }}>
                  <span aria-hidden="true" className="size-2 rounded-full" style={{ background: pal.diff.modified }} />~{diff.counts.modified} diubah
                </span>
                <span className="inline-flex items-center gap-1 font-title" style={{ color: pal.diff.removed }}>
                  <span aria-hidden="true" className="size-2 rounded-full" style={{ background: pal.diff.removed }} />-{diff.counts.removed} dihapus
                </span>
              </div>
              <small className="text-(--color-muted) tabular-nums">{formatDiffBreakdown(diff)}</small>
            </>
          )}
        </div>
      )}
      <ul className={versList}>
        {list === null && <li role="status" aria-label="Memuat versi…" className="space-y-2 py-2"><Skeleton width="100%" height={36} /><Skeleton width="100%" height={36} /></li>}
        {list?.length === 0 && failedSaves.length === 0 && (
          <li className="py-2">
            <EmptyState isCompact icon={<EmptyFigure name="Branches" label="Branches: belum ada versi" />} title="Belum ada versi" description="Versi otomatis dibuat tiap ±5 menit ada perubahan." actions={<Button label="Simpan versi" variant="secondary" size="md" onClick={() => saveVersion('Manual')} />} />
          </li>
        )}
        {failedSaves.map((o) => (
          <li key={o.id} data-pending="failed" className="flex flex-col items-start gap-1 py-2">
            <strong className="font-title text-(--color-fg)">{(o.patch as SavePatch).label}</strong>
            <small role="alert" className={hint}>Gagal menyimpan: {o.error}</small>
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
            className="flex flex-col items-start gap-1 py-2"
          >
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-title text-(--color-fg)">{v.label}</strong>
              {!v.auto && <Badge variant="info" label="Manual" />}
              {isComparing && <Badge variant="warning" label="Dibandingkan" />}
              <small className="text-(--color-subtle) tabular-nums">{isTemp ? 'menunggu server' : time(v.t)}</small>
            </div>
            <small className="text-(--color-muted) tabular-nums">{v.counts.buildings} gedung · {v.counts.rooms} ruangan · {v.counts.devices} perangkat · {v.counts.links} kabel</small>
            {failed && <small role="alert" className={hint}>Gagal mengembalikan: {failed.error}</small>}
            {!isTemp && (
            <div className="flex flex-wrap items-center gap-1.5">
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
      <h3 className={h3}>Log perubahan</h3>
      <ul className={versList}>
        {log.length === 0 && <li className="py-2 text-(--color-muted)">Belum ada perubahan sejak log dinyalakan.</li>}
        {log.slice(0, 60).map((l, i) => <li key={i} className="py-2"><small className="text-(--color-subtle) tabular-nums">{time(l.t)}</small> <strong className="font-title text-(--color-fg)">{l.u}</strong> {l.x}</li>)}
      </ul>
      </>}
    </details>
  )
}
