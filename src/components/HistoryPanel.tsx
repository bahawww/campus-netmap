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
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { ConfirmAction } from './ConfirmAction'
import { toast } from '../toast'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import * as stylex from '@stylexjs/stylex'
import { c } from '../styles/app.stylex'
import { kit } from '../styles/kit'
import { dateTime } from '../format'

const s = stylex.create({
  // Daftar bergaris pemisah (dulu divide-y divide-(--color-border)): garis di bawah tiap li kecuali yang terakhir, warna di keempat sisi
  // TODO(tw): property:borderTopStyle
  li: {
    borderTopStyle: { default: null, ':not(:last-child)': 'solid' },
    borderBottomStyle: { default: null, ':not(:last-child)': 'solid' },
    borderTopWidth: { default: null, ':not(:last-child)': 0 },
    borderBottomWidth: { default: null, ':not(:last-child)': 1 },
    borderColor: { default: null, ':not(:last-child)': c.border },
    paddingBlock: '0.5rem',
  },
  // space-y-2 dulu: jarak di bawah Skeleton yang bukan terakhir
  // TODO(tw): xstyle
  skelGap: { marginBottom: { default: '0.5rem', ':last-child': 0 } },
  // TODO(tw): call:entry:property:borderTopStyle
  liCol: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.25rem' },
  // TODO(tw): call:entry:property:borderTopStyle
  muted: { color: c.muted },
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
    <details {...stylex.props(kit.section)} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary {...stylex.props(kit.summary)}>Riwayat &amp; versi</summary>
      {open && <>{/* isi hanya dirender saat dibuka */}
      <h3 className="text-caption mt-3 mb-1 font-title text-muted">Versi data</h3>
      <div className="my-2 flex items-center gap-2">
        {/* native: isian panel editor (kit.field) */}
        <input className="min-w-0 w-full rounded-pill border border-border-strong bg-bg text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:border-border disabled:bg-surface disabled:text-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-error aria-invalid:bg-surface-error/30 placeholder:text-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-error coarse:min-h-11 text-body h-ctl px-3" aria-label="Nama versi" value={label} placeholder="Nama versi (mis. sebelum bimbingan)" onChange={(e) => setLabel(e.target.value)} />
        <Button label="Simpan versi" variant="secondary" size="sm" onClick={() => { saveVersion(label.trim() || 'Manual'); setLabel('') }} />
      </div>
      {msg && <p {...stylex.props(kit.hint)}>{msg}</p>}
      {diffError && <p {...stylex.props(kit.hint)} role="alert">{diffError}</p>}
      {diffActive && diff && (
        <div role="status" className="my-2 flex flex-col gap-2 rounded-card border border-border-strong bg-surface p-3 text-caption">
          <div className="flex items-center justify-between gap-2">
            <strong className="truncate font-title text-fg">Bandingkan: {diffActive.version.label}</strong>
            <Button label="Keluar banding" variant="secondary" size="sm" onClick={exitDiff} />
          </div>
          {diff.counts.total === 0 ? (
            <span className="text-muted">Tidak ada perubahan dibanding kondisi sekarang.</span>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                <span className="inline-flex items-center gap-1 font-title" style={{ color: pal.diff.added }}>
                  <span aria-hidden="true" className="w-2 h-2 rounded-pill" style={{ background: pal.diff.added }} />+{diff.counts.added} ditambah
                </span>
                <span className="inline-flex items-center gap-1 font-title" style={{ color: pal.diff.modified }}>
                  <span aria-hidden="true" className="w-2 h-2 rounded-pill" style={{ background: pal.diff.modified }} />~{diff.counts.modified} diubah
                </span>
                <span className="inline-flex items-center gap-1 font-title" style={{ color: pal.diff.removed }}>
                  <span aria-hidden="true" className="w-2 h-2 rounded-pill" style={{ background: pal.diff.removed }} />-{diff.counts.removed} dihapus
                </span>
              </div>
              <small className="text-muted tabular-nums">{formatDiffBreakdown(diff)}</small>
            </>
          )}
        </div>
      )}
      <ul className="mt-1 mb-2 max-h-60 list-none overflow-auto p-0 text-caption">
        {list === null && <li role="status" aria-label="Memuat versi…" {...stylex.props(s.li)}><Skeleton width="100%" height={36} xstyle={s.skelGap} /><Skeleton width="100%" height={36} xstyle={s.skelGap} /></li>}
        {list?.length === 0 && failedSaves.length === 0 && (
          <li {...stylex.props(s.li)}>
            <EmptyState isCompact icon={<EmptyFigure name="Branches" label="Branches: belum ada versi" />} title="Belum ada versi" description="Versi otomatis dibuat tiap ±5 menit ada perubahan." actions={<Button label="Simpan versi" variant="secondary" size="sm" onClick={() => saveVersion('Manual')} />} />
          </li>
        )}
        {failedSaves.map((o) => (
          <li key={o.id} data-pending="failed" {...stylex.props(s.li, s.liCol)}>
            <strong className="font-title text-fg">{(o.patch as SavePatch).label}</strong>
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
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-title text-fg">{v.label}</strong>
              {!v.auto && <Badge variant="info" label="Manual" />}
              {isComparing && <Badge variant="warning" label="Dibandingkan" />}
              <small className="text-subtle tabular-nums">{isTemp ? 'menunggu server' : time(v.t)}</small>
            </div>
            <small className="text-muted tabular-nums">{v.counts.buildings} gedung · {v.counts.rooms} ruangan · {v.counts.devices} perangkat · {v.counts.links} kabel</small>
            {failed && <small role="alert" {...stylex.props(kit.hint)}>Gagal mengembalikan: {failed.error}</small>}
            {!isTemp && (
            <div className="flex flex-wrap items-center gap-2">
              <ToggleButton label={isComparing ? 'Keluar banding' : 'Bandingkan dengan sekarang'} isPressed={isComparing} isLoading={diffLoadingId === v.id} size="sm" isDisabled={diffLoadingId === v.id} onPressedChange={async () => {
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
      <h3 className="text-caption mt-3 mb-1 font-title text-muted">Log perubahan</h3>
      <ul className="mt-1 mb-2 max-h-60 list-none overflow-auto p-0 text-caption">
        {log.length === 0 && <li {...stylex.props(s.li, s.muted)}>Belum ada perubahan sejak log dinyalakan.</li>}
        {log.slice(0, 60).map((l, i) => <li key={i} {...stylex.props(s.li)}><small className="text-subtle tabular-nums">{time(l.t)}</small> <strong className="font-title text-fg">{l.u}</strong> {l.x}</li>)}
      </ul>
      </>}
    </details>
  )
}
