import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronRight } from '../icons'
import { useLog, useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { diffData, formatDiffBreakdown } from '../diff'
import { overlayVersions, prefetchVersion, refreshVersions, RESTORE_KIND, restoreVersion, SAVE_KIND, saveVersion, type SavePatch, useDiffStore, useVersions } from '../diffStore'
import { MAP } from '../mapPalette'
import { usePending } from '../pending'
import { useTheme } from '../theme'
import { EmptyFigure } from './EmptyFigure'
import { ConfirmAction } from './ConfirmAction'
import { toast } from '../toast'
import { dateTime } from '../format'
import { cn } from '../ui/cn'
import { EmptyState, Badge, Button, ToggleButton, Skeleton } from '../ui'

// Daftar bergaris pemisah (dulu divide-y divide-(--color-line)): garis di bawah tiap li kecuali yang terakhir
const LI = 'py-2 not-last:border-b not-last:border-line'
const LI_COL = 'flex flex-col items-start gap-1'
const HINT = 'text-caption leading-relaxed text-fg-muted'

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
    <details className="group mt-4 border-t border-line pt-3" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className="text-body flex cursor-pointer list-none select-none items-center gap-2 font-emphasis text-fg-muted transition-colors duration-fast ease-out hover:text-fg">
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-fg-subtle transition-transform duration-fast ease-out group-open:rotate-90" />
        Riwayat &amp; versi
      </summary>
      {open && <>{/* isi hanya dirender saat dibuka */}
      <div className="my-2 flex items-center gap-2">
        {/* native: isian panel editor (kit.field) */}
        <input className="min-w-0 w-full rounded-pill border border-line-strong bg-surface text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-interactive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive disabled:border-line disabled:bg-surface disabled:text-fg-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-status-danger aria-invalid:bg-status-danger-surface/30 placeholder:text-fg-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-status-danger coarse:min-h-11 text-body h-ctl px-3" aria-label="Nama versi" value={label} placeholder="Nama versi (mis. sebelum bimbingan)" onChange={(e) => setLabel(e.target.value)} />
        <Button label="Simpan versi" variant="secondary" size="sm" onClick={() => { saveVersion(label.trim() || 'Manual'); setLabel('') }} />
      </div>
      {msg && <p className={HINT}>{msg}</p>}
      {diffError && <p className={HINT} role="alert">{diffError}</p>}
      {diffActive && diff && (
        <div role="status" className="my-2 flex flex-col gap-2 rounded-card border border-line-strong bg-surface p-3 text-caption">
          <div className="flex items-center justify-between gap-2">
            <strong className="truncate font-emphasis text-fg">Bandingkan: {diffActive.version.label}</strong>
            <Button label="Keluar banding" variant="secondary" size="sm" onClick={exitDiff} />
          </div>
          {diff.counts.total === 0 ? (
            <span className="text-fg-muted">Tidak ada perubahan dibanding kondisi sekarang.</span>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                <span className="inline-flex items-center gap-1 font-emphasis" style={{ color: pal.diff.added }}>
                  <span aria-hidden="true" className="w-2 h-2 rounded-pill" style={{ background: pal.diff.added }} />+{diff.counts.added} ditambah
                </span>
                <span className="inline-flex items-center gap-1 font-emphasis" style={{ color: pal.diff.modified }}>
                  <span aria-hidden="true" className="w-2 h-2 rounded-pill" style={{ background: pal.diff.modified }} />~{diff.counts.modified} diubah
                </span>
                <span className="inline-flex items-center gap-1 font-emphasis" style={{ color: pal.diff.removed }}>
                  <span aria-hidden="true" className="w-2 h-2 rounded-pill" style={{ background: pal.diff.removed }} />-{diff.counts.removed} dihapus
                </span>
              </div>
              <small className="text-fg-muted tabular-nums">{formatDiffBreakdown(diff)}</small>
            </>
          )}
        </div>
      )}
      <ul className="mt-1 mb-2 max-h-60 list-none overflow-auto p-0 text-caption">
        {list === null && [0, 1].map((i) => (
          <li
            key={i}
            role={i === 0 ? 'status' : undefined}
            aria-label={i === 0 ? 'Memuat versi…' : undefined}
            aria-hidden={i > 0 || undefined}
            className={cn(LI, LI_COL)}
          >
            <div className="flex items-center gap-2">
              <Skeleton width={i === 0 ? 112 : 96} height={16} radius={1} index={i} />
              <Skeleton width={80} height={16} radius={1} index={i} />
            </div>
            <Skeleton width="85%" height={16} radius={1} index={i} />
            <div className="flex items-center gap-2">
              <Skeleton width={160} radius={4} index={i} className="h-ctl-sm" />
              {isAdmin && <Skeleton width={96} radius={4} index={i} className="h-ctl-sm" />}
            </div>
            {i === 0 && <span className="sr-only">Memuat versi…</span>}
          </li>
        ))}
        {list?.length === 0 && failedSaves.length === 0 && (
          <li className={LI}>
            <EmptyState isCompact icon={<EmptyFigure name="Branches" label="Branches: belum ada versi" />} title="Belum ada versi" description="Simpan versi agar Anda bisa membandingkan perubahan peta dan memulihkan denah kapan saja." actions={<Button label="Simpan versi" variant="secondary" size="sm" onClick={() => saveVersion('Manual')} />} />
          </li>
        )}
        {failedSaves.map((o) => (
          <li key={o.id} data-pending="failed" className={cn(LI, LI_COL)}>
            <strong className="font-emphasis text-fg">{(o.patch as SavePatch).label}</strong>
            <small role="alert" className={HINT}>Gagal menyimpan: {o.error}</small>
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
            className={cn(LI, LI_COL)}
          >
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-emphasis text-fg">{v.label}</strong>
              {!v.auto && <Badge variant="info" label="Manual" />}
              {isComparing && <Badge variant="warning" label="Dibandingkan" />}
              <small className="text-fg-subtle tabular-nums">{isTemp ? 'menunggu server' : time(v.t)}</small>
            </div>
            <small className="text-fg-muted tabular-nums">{v.counts.buildings} gedung, {v.counts.rooms} ruangan, {v.counts.devices} perangkat, {v.counts.links} kabel</small>
            {failed && <small role="alert" className={HINT}>Gagal mengembalikan: {failed.error}</small>}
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
      <ul className="mt-3 mb-2 max-h-60 list-none overflow-auto border-t border-line p-0 pt-2 text-caption">
        {log.length === 0 && <li className={cn(LI, 'text-fg-muted')}>Belum ada perubahan sejak log dinyalakan.</li>}
        {log.slice(0, 60).map((l, i) => <li key={i} className={LI}><small className="text-fg-subtle tabular-nums">{time(l.t)}</small> <strong className="font-emphasis text-fg">{l.u}</strong> {l.x}</li>)}
      </ul>
      </>}
    </details>
  )
}
