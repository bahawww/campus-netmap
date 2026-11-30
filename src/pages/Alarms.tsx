// Alarm, Riwayat, Maintenance & Anomali: root-cause tree, triase cepat desktop/mobile, dan validasi form maintenance.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, MapPin, MessageSquare, Wrench } from 'lucide-react'
import { alarmAction, fetchAlarms, isOpen, maintAction, refreshAlarms, useAlarms, type Alarm, type MaintWindow } from '../alarms'
import { useDataStore } from '../dataStore'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import { canEdit, useMe } from '../collab'
import { refreshMetrics, useMetrics, useMetricsGet } from '../metrics/client'
import type { AnomalyHistory, AnomalyRecord } from '../metrics/types'
import { devicePath, navigate, onLinkClick, useQueryState } from '../router'
import Shell from '../shell/Shell'
import { Card } from '../formwork/ui'
import { cx } from '../components/ui/cx'
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  InlineConfirm,
  Input,
  SearchInput,
  Segmented,
  Select,
  StatusBadge,
  TabPanel,
  Table,
  TableBody,
  TableHead,
  TableRow,
  TableSkeleton,
  TableTd,
  TableTh,
  Tabs,
  buttonCls,
  toast,
  type DataColumn,
  type DeviceStatusTone,
} from '../components/ui'

type AlarmTab = 'aktif' | 'riwayat' | 'maintenance' | 'anomali'
type TriageFilter = 'semua' | 'open' | 'ack' | 'suppressed'

const TABS: readonly AlarmTab[] = ['aktif', 'riwayat', 'maintenance', 'anomali']
const TRIAGE_FILTERS: readonly TriageFilter[] = ['semua', 'open', 'ack', 'suppressed']
const MAX_MAINT_MS = 7 * 24 * 3_600_000

const FMT = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
const dur = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60_000))
  return m < 60 ? `${m} mnt` : m < 1440 ? `${Math.floor(m / 60)} j ${m % 60} mnt` : `${Math.floor(m / 1440)} hari ${Math.floor((m % 1440) / 60)} j`
}

const SCOPE: Record<MaintWindow['scope'], string> = { device: 'Perangkat', building: 'Gedung', all: 'Semua' }

function alarmStatusTone(a: Alarm): { status: DeviceStatusTone; label: string } {
  if (a.suppressed && a.state !== 'resolved') return { status: 'maintenance', label: 'Diredam' }
  if (a.state === 'open') return { status: 'down', label: 'Terbuka' }
  if (a.state === 'ack') return { status: 'warning', label: 'Ditangani' }
  return { status: 'up', label: 'Selesai' }
}

function toLocal(t: number) {
  const d = new Date(t - new Date(t).getTimezoneOffset() * 60_000)
  return d.toISOString().slice(0, 16)
}

function buildAlarmTree(rows: Alarm[]) {
  const rowIds = new Set(rows.map((a) => a.id))
  const kids = new Map<number, Alarm[]>()
  for (const a of rows) {
    if (a.parent && rowIds.has(a.parent)) {
      kids.set(a.parent, [...(kids.get(a.parent) ?? []), a])
    }
  }
  const rank = (a: Alarm) => {
    if (a.suppressed) return 4
    if (a.state === 'open' && a.escalations > 0) return 0
    if (a.state === 'open' && (kids.get(a.id)?.length ?? 0) > 0) return 1
    if (a.state === 'open') return 2
    if (a.state === 'ack') return 3
    return 5
  }
  const top = rows
    .filter((a) => !a.parent || !rowIds.has(a.parent))
    .sort((a, b) => rank(a) - rank(b) || b.opened - a.opened)
  return { top, kids }
}

function AlarmLedger({
  rows,
  edit,
  now,
  onDone,
  caption,
}: {
  rows: Alarm[]
  edit: boolean
  now: number
  onDone: () => void
  caption: string
}) {
  const [noting, setNoting] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [err, setErr] = useState('')
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set())
  const [busy, setBusy] = useState<Set<number>>(() => new Set())
  const busyRef = useRef<Set<number>>(new Set())
  const data = useDataStore((s) => s.data)

  const run = async (id: number, op: () => Promise<string | null>, okMsg: string, closeNote = false) => {
    if (busyRef.current.has(id)) return
    busyRef.current.add(id)
    setBusy(new Set(busyRef.current))
    try {
      const e = await op()
      setErr(e ?? '')
      if (!e) {
        if (closeNote) setNoting(null)
        toast.success(okMsg)
        onDone()
      }
    } catch {
      setErr('Gagal mengirim aksi alarm. Periksa koneksi lalu coba lagi.')
    } finally {
      busyRef.current.delete(id)
      setBusy(new Set(busyRef.current))
    }
  }

  const { top, kids } = useMemo(() => buildAlarmTree(rows), [rows])

  const toggle = (id: number) =>
    setExpanded((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const highlight = (device: string) => {
    if (!data) return
    const imp = impactOf(buildGraph(data.devices, data.links), data.devices, [device])
    useAnalysis.getState().setImpactId(device)
    useAnalysis.getState().set({ kind: 'impact', devices: [device, ...imp.affected], links: imp.lostLinks, source: device })
    navigate('/digital-twin')
  }

  const flatRows = useMemo(
    () => top.flatMap((r) => [{ alarm: r, isChild: false }, ...(expanded.has(r.id) ? (kids.get(r.id) ?? []).map((c) => ({ alarm: c, isChild: true })) : [])]),
    [top, expanded, kids],
  )

  const rowRule = (a: Alarm) => {
    if (a.suppressed && a.state !== 'resolved') return 'border-l-3 border-l-(--color-neutral)'
    if (a.state === 'open') return 'border-l-3 border-l-(--color-error)'
    if (a.state === 'ack') return 'border-l-3 border-l-(--color-accent)'
    return ''
  }

  const colSpan = edit ? 8 : 7

  return (
    <div className="flex flex-col gap-3">
      {err && (
        <ErrorState title="Aksi alarm gagal" description={err} />
      )}

      {/* Tabel desktop (>= md) */}
      <Table caption={caption} density="compact" wrapperClassName="max-md:hidden">
        <TableHead>
          <TableTh>Perangkat & dampak</TableTh>
          <TableTh>Mulai</TableTh>
          <TableTh align="right">Durasi</TableTh>
          <TableTh>Status</TableTh>
          <TableTh align="right">Eskalasi</TableTh>
          <TableTh>Oleh</TableTh>
          <TableTh>Catatan</TableTh>
          {edit && (
            <TableTh align="right">
              <span className="sr-only">Aksi</span>
            </TableTh>
          )}
        </TableHead>
        <TableBody>
          {flatRows.map(({ alarm: a, isChild }) => {
            const st = alarmStatusTone(a)
            const children = kids.get(a.id)
            const isExpanded = expanded.has(a.id)
            const isBusy = busy.has(a.id)
            const isNoting = noting === a.id
            return (
              <FragmentRow key={a.id}>
                <TableRow tone={a.state === 'open' && !a.suppressed ? 'error' : undefined} className={cx(rowRule(a), isChild && 'bg-(--color-surface-2)')}>
                  <TableTd className="align-top">
                    <div className={cx('flex flex-col gap-1', isChild && 'border-l-2 border-(--color-border-strong) pl-3')}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <a href={devicePath(a.device)} onClick={(e) => onLinkClick(e)} className={cx('text-(--color-fg) hover:underline', a.state === 'open' && !a.suppressed && !isChild && 'font-title')}>
                          {a.name || a.device}
                        </a>
                        {isChild && <Badge tone="neutral" size="sm">Terdampak</Badge>}
                      </div>
                      {children && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-expanded={isExpanded}
                            icon={<ChevronRight aria-hidden="true" className={cx('size-3.5 transition-transform duration-(--motion-dur-fast)', isExpanded && 'rotate-90')} />}
                            onClick={() => toggle(a.id)}
                          >
                            {children.length} terdampak
                          </Button>
                          {a.state !== 'resolved' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={<MapPin aria-hidden="true" className="size-3.5" />}
                              onClick={() => highlight(a.device)}
                            >
                              Sorot dampak
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </TableTd>
                  <TableTd muted className="align-top text-caption whitespace-nowrap font-mono tabular-nums">
                    <time dateTime={new Date(a.opened).toISOString()}>{FMT.format(a.opened)}</time>
                  </TableTd>
                  <TableTd numeric className="align-top whitespace-nowrap">
                    {dur((a.resolved_at ?? now) - a.opened)}
                  </TableTd>
                  <TableTd className="align-top">
                    <StatusBadge status={st.status} label={st.label} compact />
                  </TableTd>
                  <TableTd numeric muted={!a.escalations} className="align-top whitespace-nowrap">
                    {a.escalations ? <Badge tone="error" size="sm">{a.escalations}x Telegram</Badge> : '-'}
                  </TableTd>
                  <TableTd muted className="align-top whitespace-nowrap">
                    {a.ack_by ?? '-'}
                  </TableTd>
                  <TableTd muted className="max-w-64 align-top">
                    <span className="break-words">{a.note ?? '-'}</span>
                  </TableTd>
                  {edit && (
                    <TableTd align="right" className="align-top whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {a.state === 'open' && (
                          <Button
                            size="sm"
                            variant="primary"
                            loading={isBusy}
                            onClick={() => void run(a.id, () => alarmAction(a.id, 'ack'), `Alarm ${a.name || a.device} ditangani.`)}
                          >
                            Ack
                          </Button>
                        )}
                        {!isNoting && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={isBusy}
                            onClick={() => { setNoting(a.id); setDraft(a.note ?? ''); setErr('') }}
                          >
                            Catatan
                          </Button>
                        )}
                      </div>
                    </TableTd>
                  )}
                </TableRow>
                {edit && isNoting && (
                  <TableRow className="bg-(--color-surface-2)">
                    <TableTd className="py-2.5" >
                      <span className="sr-only">Form catatan</span>
                    </TableTd>
                    <td colSpan={colSpan - 1} className="py-2.5 pr-3">
                      <form
                        className="flex flex-wrap items-center gap-2"
                        onSubmit={(e) => {
                          e.preventDefault()
                          void run(a.id, () => alarmAction(a.id, 'note', { note: draft }), 'Catatan alarm disimpan.', true)
                        }}
                      >
                        <Input
                          autoFocus
                          size="md"
                          maxLength={500}
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          placeholder="Tulis catatan penanganan (maks. 500 karakter)"
                          aria-label={`Catatan alarm ${a.name || a.device}`}
                          className="min-w-60 flex-1"
                        />
                        <Button type="submit" size="sm" variant="primary" loading={isBusy}>
                          Simpan
                        </Button>
                        <Button type="button" size="sm" variant="secondary" disabled={isBusy} onClick={() => setNoting(null)}>
                          Batal
                        </Button>
                      </form>
                    </td>
                  </TableRow>
                )}
              </FragmentRow>
            )
          })}
        </TableBody>
      </Table>

      {/* Kartu triase ponsel (< md) dengan tombol sentuh min-h-11 (44px) */}
      <ul aria-label={caption} className="hidden flex-col gap-2.5 max-md:flex">
        {top.map((a) => {
          const st = alarmStatusTone(a)
          const children = kids.get(a.id) ?? []
          const isExpanded = expanded.has(a.id)
          const isBusy = busy.has(a.id)
          const isNoting = noting === a.id
          return (
            <li key={a.id} className={cx('rounded-card border border-(--color-border) bg-(--color-bg) p-3', rowRule(a))}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <a href={devicePath(a.device)} onClick={(e) => onLinkClick(e)} className="block truncate text-body font-title text-(--color-fg) hover:underline">
                    {a.name || a.device}
                  </a>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={st.status} label={st.label} compact />
                    {a.escalations > 0 && <Badge tone="error" size="sm">{a.escalations}x Telegram</Badge>}
                    {a.ack_by && <Badge tone="neutral" size="sm">Oleh {a.ack_by}</Badge>}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-body font-title font-mono tabular-nums text-(--color-fg)">{dur((a.resolved_at ?? now) - a.opened)}</div>
                  <time dateTime={new Date(a.opened).toISOString()} className="text-caption font-mono tabular-nums text-(--color-muted)">
                    {FMT.format(a.opened)}
                  </time>
                </div>
              </div>

              {a.note && !isNoting && (
                <p className="mt-2 rounded-ctl bg-(--color-surface) px-2.5 py-1.5 text-caption break-words text-(--color-fg)">
                  {a.note}
                </p>
              )}

              {children.length > 0 && (
                <div className="mt-2.5">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggle(a.id)}
                    className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-(--color-border) bg-(--color-surface) px-3 text-caption font-title text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                  >
                    <ChevronRight aria-hidden="true" className={cx('size-3.5 transition-transform duration-(--motion-dur-fast)', isExpanded && 'rotate-90')} />
                    {children.length} perangkat terdampak
                  </button>
                  {isExpanded && (
                    <ul className="mt-2 flex flex-col gap-1.5 border-l-2 border-(--color-border-strong) pl-3">
                      {children.map((c) => {
                        const cst = alarmStatusTone(c)
                        return (
                          <li key={c.id} className="flex items-center justify-between gap-2 text-caption">
                            <a href={devicePath(c.device)} onClick={(e) => onLinkClick(e)} className="min-w-0 truncate text-(--color-fg) hover:underline">
                              {c.name || c.device}
                            </a>
                            <StatusBadge status={cst.status} label={cst.label} compact />
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              )}

              {edit && isNoting && (
                <form
                  className="mt-3 flex flex-col gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void run(a.id, () => alarmAction(a.id, 'note', { note: draft }), 'Catatan alarm disimpan.', true)
                  }}
                >
                  <Input
                    autoFocus
                    maxLength={500}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Tulis catatan penanganan"
                    aria-label={`Catatan alarm ${a.name || a.device}`}
                    className="min-h-11 text-base"
                  />
                  <div className="flex gap-2">
                    <Button type="submit" variant="primary" loading={isBusy} className="min-h-11 flex-1">
                      Simpan
                    </Button>
                    <Button type="button" variant="secondary" disabled={isBusy} onClick={() => setNoting(null)} className="min-h-11 flex-1">
                      Batal
                    </Button>
                  </div>
                </form>
              )}

              {(edit || (children.length > 0 && a.state !== 'resolved')) && !isNoting && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {edit && a.state === 'open' && (
                    <Button
                      variant="primary"
                      loading={isBusy}
                      className="min-h-11 flex-1"
                      onClick={() => void run(a.id, () => alarmAction(a.id, 'ack'), `Alarm ${a.name || a.device} ditangani.`)}
                    >
                      Ack
                    </Button>
                  )}
                  {edit && (
                    <Button
                      variant="secondary"
                      disabled={isBusy}
                      icon={<MessageSquare aria-hidden="true" className="size-3.5" />}
                      className="min-h-11 flex-1"
                      onClick={() => { setNoting(a.id); setDraft(a.note ?? ''); setErr('') }}
                    >
                      Catatan
                    </Button>
                  )}
                  {children.length > 0 && a.state !== 'resolved' && (
                    <Button
                      variant="secondary"
                      icon={<MapPin aria-hidden="true" className="size-3.5" />}
                      className="min-h-11 flex-1"
                      onClick={() => highlight(a.device)}
                    >
                      Peta
                    </Button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

interface MaintFormErrors {
  title?: string
  target?: string
  start?: string
  end?: string
}

function MaintForm() {
  const data = useDataStore((s) => s.data)
  const buildings = data?.buildings ?? []
  const devices = data?.devices.features ?? []

  const [f, setF] = useState(() => {
    const t = Math.floor(Date.now() / 60_000) * 60_000
    return { title: '', scope: 'building' as MaintWindow['scope'], target: '', start: toLocal(t), end: toLocal(t + 2 * 3_600_000) }
  })
  const [fieldErr, setFieldErr] = useState<MaintFormErrors>({})
  const [serverErr, setServerErr] = useState('')
  const [busy, setBusy] = useState(false)

  const opts = f.scope === 'building'
    ? buildings.map((b) => ({ id: b.id, name: b.name }))
    : f.scope === 'device'
      ? devices.map((d) => ({ id: d.properties.id, name: d.properties.name }))
      : []

  const validate = (): MaintFormErrors => {
    const errs: MaintFormErrors = {}
    const title = f.title.trim()
    if (!title) errs.title = 'Judul jadwal maintenance wajib diisi.'
    else if (title.length > 100) errs.title = 'Judul maksimal 100 karakter.'

    if (f.scope !== 'all' && !f.target) {
      errs.target = f.scope === 'building' ? 'Pilih gedung target terlebih dahulu.' : 'Pilih perangkat target terlebih dahulu.'
    }

    const startMs = new Date(f.start).getTime()
    const endMs = new Date(f.end).getTime()
    if (!Number.isFinite(startMs)) errs.start = 'Waktu mulai tidak valid.'
    if (!Number.isFinite(endMs)) {
      errs.end = 'Waktu selesai tidak valid.'
    } else if (Number.isFinite(startMs)) {
      if (endMs <= startMs) errs.end = 'Waktu selesai harus setelah waktu mulai.'
      else if (endMs - startMs > MAX_MAINT_MS) errs.end = 'Durasi maintenance maksimal 7 hari.'
      else if (endMs <= Date.now()) errs.end = 'Waktu selesai sudah lewat.'
    }
    return errs
  }

  const submit = async () => {
    setServerErr('')
    const errs = validate()
    setFieldErr(errs)
    if (Object.keys(errs).length > 0) return

    setBusy(true)
    try {
      const e = await maintAction({
        create: {
          title: f.title.trim(),
          scope: f.scope,
          target: f.scope === 'all' ? null : f.target,
          start: new Date(f.start).getTime(),
          end: new Date(f.end).getTime(),
        },
      })
      if (e) {
        setServerErr(e)
      } else {
        setF((prev) => ({ ...prev, title: '' }))
        setFieldErr({})
        toast.success('Jadwal maintenance berhasil dibuat.')
      }
    } catch {
      setServerErr('Gagal menyimpan jadwal maintenance. Periksa koneksi lalu coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      {serverErr && <ErrorState title="Jadwal ditolak server" description={serverErr} />}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Field label="Judul" required error={fieldErr.title} className="lg:col-span-2">
          <Input
            maxLength={100}
            value={f.title}
            invalid={!!fieldErr.title}
            placeholder="mis. Ganti UPS gedung A"
            className="max-sm:text-base"
            onChange={(e) => {
              setF({ ...f, title: e.target.value })
              if (fieldErr.title) setFieldErr((p) => ({ ...p, title: undefined }))
            }}
          />
        </Field>

        <Field label="Cakupan" required>
          <Select
            value={f.scope}
            className="max-sm:text-base"
            onChange={(e) => {
              setF({ ...f, scope: e.target.value as MaintWindow['scope'], target: '' })
              setFieldErr((p) => ({ ...p, target: undefined }))
            }}
          >
            {Object.entries(SCOPE).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </Select>
        </Field>

        {f.scope !== 'all' && (
          <Field label="Target" required error={fieldErr.target}>
            <Select
              value={f.target}
              invalid={!!fieldErr.target}
              className="max-sm:text-base"
              onChange={(e) => {
                setF({ ...f, target: e.target.value })
                if (fieldErr.target) setFieldErr((p) => ({ ...p, target: undefined }))
              }}
            >
              <option value="">{f.scope === 'building' ? 'Pilih gedung' : 'Pilih perangkat'}</option>
              {opts.map((o) => (
                <option key={o.id} value={o.id}>{o.name || o.id}</option>
              ))}
            </Select>
          </Field>
        )}

        <Field label="Mulai" required error={fieldErr.start}>
          <Input
            type="datetime-local"
            value={f.start}
            invalid={!!fieldErr.start}
            className="max-sm:text-base"
            onChange={(e) => {
              setF({ ...f, start: e.target.value })
              if (fieldErr.start || fieldErr.end) setFieldErr((p) => ({ ...p, start: undefined, end: undefined }))
            }}
          />
        </Field>

        <Field label="Selesai" required error={fieldErr.end}>
          <Input
            type="datetime-local"
            value={f.end}
            invalid={!!fieldErr.end}
            className="max-sm:text-base"
            onChange={(e) => {
              setF({ ...f, end: e.target.value })
              if (fieldErr.end) setFieldErr((p) => ({ ...p, end: undefined }))
            }}
          />
        </Field>
      </div>

      <div className="flex items-center justify-end">
        <Button type="submit" variant="primary" loading={busy} className="max-sm:min-h-11 max-sm:w-full">
          Jadwalkan
        </Button>
      </div>
    </form>
  )
}

function MaintenanceTab({ edit, now }: { edit: boolean; now: number }) {
  const windows = useAlarms((s) => s.windows)
  const data = useDataStore((s) => s.data)
  const buildings = data?.buildings ?? []
  const devices = data?.devices.features ?? []
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState<Set<number>>(() => new Set())
  const busyRef = useRef<Set<number>>(new Set())

  const remove = async (w: MaintWindow) => {
    if (busyRef.current.has(w.id)) return
    busyRef.current.add(w.id)
    setBusy(new Set(busyRef.current))
    try {
      const e = await maintAction({ remove: w.id })
      setErr(e ?? '')
      if (!e) toast.success(`Window "${w.title}" dihapus.`)
    } catch {
      setErr('Gagal menghapus jadwal maintenance.')
    } finally {
      busyRef.current.delete(w.id)
      setBusy(new Set(busyRef.current))
    }
  }

  const targetName = (w: MaintWindow) => {
    if (w.scope === 'all') return 'Semua perangkat'
    if (w.scope === 'building') return buildings.find((b) => b.id === w.target)?.name ?? w.target ?? '-'
    return devices.find((d) => d.properties.id === w.target)?.properties.name ?? w.target ?? '-'
  }

  const columns: DataColumn<MaintWindow>[] = [
    { key: 'title', header: 'Judul', cell: (w) => <span className="font-title">{w.title}</span> },
    {
      key: 'scope',
      header: 'Cakupan',
      cell: (w) => (
        <span>
          <span className="text-(--color-muted)">{SCOPE[w.scope]}</span>
          {w.scope !== 'all' && <span className="text-(--color-fg)">: {targetName(w)}</span>}
        </span>
      ),
    },
    {
      key: 'start',
      header: 'Mulai',
      muted: true,
      cell: (w) => <time dateTime={new Date(w.start).toISOString()} className="text-caption font-mono tabular-nums">{FMT.format(w.start)}</time>,
    },
    {
      key: 'end',
      header: 'Selesai',
      muted: true,
      cell: (w) => <time dateTime={new Date(w.end).toISOString()} className="text-caption font-mono tabular-nums">{FMT.format(w.end)}</time>,
    },
    {
      key: 'status',
      header: 'Status',
      cell: (w) =>
        w.start <= now
          ? <StatusBadge status="maintenance" label="Aktif" compact />
          : <Badge tone="neutral" size="sm">Terjadwal</Badge>,
    },
    { key: 'by', header: 'Oleh', muted: true, cell: (w) => w.created_by ?? '-' },
    ...(edit
      ? [
          {
            key: 'action',
            header: <span className="sr-only">Aksi</span>,
            align: 'right' as const,
            cell: (w: MaintWindow) => (
              <InlineConfirm
                size="sm"
                variant="danger"
                loading={busy.has(w.id)}
                label="Hapus"
                question={`Hapus window "${w.title}"?`}
                body="Alarm perangkat yang tercakup tidak lagi diredam dan notifikasi Telegram aktif kembali."
                confirmText="Hapus"
                danger
                className="ml-auto max-w-xs"
                onConfirm={() => void remove(w)}
              />
            ),
          },
        ]
      : []),
  ]

  const activeCount = windows.filter((w) => w.start <= now).length
  const scheduledCount = windows.length - activeCount

  return (
    <div className="flex flex-col gap-4">
      <Card variant="plain"
        title="Jadwal maintenance"
        subtitle="Selama window aktif, alarm perangkat yang tercakup diredam dan notifikasi Telegram tidak dikirim"
        meta={<span className="tabular-nums">{activeCount} aktif, {scheduledCount} terjadwal</span>}
      >
        {err && <ErrorState title="Gagal memperbarui maintenance" description={err} />}
        <DataTable
          caption="Tabel jadwal maintenance"
          columns={columns}
          rows={windows}
          rowKey={(w) => String(w.id)}
          empty={
            <EmptyState
              compact
              icon={<Wrench aria-hidden="true" className="size-4" />}
              title="Tidak ada maintenance"
              description="Window aktif dan terjadwal muncul di sini."
            />
          }
          mobileCard={(w) => (
            <div className="flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-body font-title text-(--color-fg)">{w.title}</div>
                  <div className="text-caption text-(--color-muted)">
                    {SCOPE[w.scope]}{w.scope !== 'all' ? `: ${targetName(w)}` : ''}
                  </div>
                </div>
                {w.start <= now
                  ? <StatusBadge status="maintenance" label="Aktif" compact />
                  : <Badge tone="neutral" size="sm">Terjadwal</Badge>}
              </div>
              <div className="flex flex-wrap justify-between gap-2 text-caption tabular-nums text-(--color-muted)">
                <span>Mulai: {FMT.format(w.start)}</span>
                <span>Selesai: {FMT.format(w.end)}</span>
              </div>
              {edit && (
                <div className="pt-1">
                  <InlineConfirm
                    variant="danger"
                    loading={busy.has(w.id)}
                    triggerClassName="min-h-11 w-full"
                    label="Hapus window"
                    question={`Hapus window "${w.title}"?`}
                    body="Alarm perangkat yang tercakup tidak lagi diredam dan notifikasi Telegram aktif kembali."
                    confirmText="Hapus"
                    danger
                    onConfirm={() => void remove(w)}
                  />
                </div>
              )}
            </div>
          )}
        />
      </Card>

      {edit && (
        <Card variant="plain" title="Buat window" subtitle="Durasi maksimal 7 hari">
          <MaintForm />
        </Card>
      )}
    </div>
  )
}

function AnomaliesTab() {
  const history = useMetricsGet<AnomalyHistory>('anomalies/history')
  const metricsError = useMetrics((s) => s.error)
  const items = useMemo(() => history?.items ?? [], [history?.items])
  const active = useMemo(() => items.filter((a) => a.state === 'aktif'), [items])

  const columns: DataColumn<AnomalyRecord>[] = [
    {
      key: 'device',
      header: 'Perangkat',
      cell: (a) => (
        <a href={devicePath(a.device)} onClick={(e) => onLinkClick(e)} className="font-title text-(--color-fg) hover:underline">
          {a.deviceName}
        </a>
      ),
    },
    { key: 'title', header: 'Jenis anomali', cell: (a) => a.title },
    {
      key: 'sev',
      header: 'Keparahan',
      cell: (a) => (
        <StatusBadge
          status={a.severity === 'critical' ? 'down' : 'warning'}
          label={a.severity === 'critical' ? 'Kritis' : 'Peringatan'}
          compact
        />
      ),
    },
    {
      key: 'score',
      header: 'Skor',
      numeric: true,
      cell: (a) => (
        <span className={a.severity === 'critical' ? 'text-(--color-error)' : 'text-(--color-warning)'}>
          {a.score.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'dur',
      header: 'Durasi',
      numeric: true,
      cell: (a) => `${a.durationMin} mnt`,
    },
    {
      key: 'state',
      header: 'Status',
      cell: (a) =>
        a.state === 'aktif'
          ? <Badge tone="error" size="sm">Aktif</Badge>
          : a.state === 'ditangani'
            ? <Badge tone="accent" size="sm">Ditangani</Badge>
            : <Badge tone="neutral" size="sm">Ditutup</Badge>,
    },
  ]

  return (
    <Card variant="plain"
      title="Anomali AI terkait"
      subtitle="Deteksi anomali model isolation forest di atas ambang skor 0.80"
      meta={
        <a href="/anomali" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
          Buka halaman Anomali
        </a>
      }
    >
      {metricsError && !history ? (
        <ErrorState
          title="Gagal memuat data anomali"
          description={metricsError}
          retryLabel="Coba lagi"
          onRetry={() => void refreshMetrics()}
        />
      ) : !history ? (
        <TableSkeleton rows={4} cols={6} label="Memuat data anomali AI…" />
      ) : (
        <DataTable
          caption="Tabel anomali AI"
          columns={columns}
          rows={active.length ? active : items.slice(0, 10)}
          rowKey={(a) => a.id}
          rowTone={(a) => (a.state === 'aktif' && a.severity === 'critical' ? 'error' : undefined)}
          empty={
            <EmptyState
              compact
              title="Tidak ada anomali AI"
              description="Belum ada perangkat yang melampaui ambang skor anomali 0.80."
            />
          }
          mobileCard={(a) => (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <a href={devicePath(a.device)} onClick={(e) => onLinkClick(e)} className="block truncate text-body font-title text-(--color-fg) hover:underline">
                  {a.deviceName}
                </a>
                <p className="truncate text-caption text-(--color-muted)">{a.title}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <StatusBadge
                    status={a.severity === 'critical' ? 'down' : 'warning'}
                    label={a.severity === 'critical' ? 'Kritis' : 'Peringatan'}
                    compact
                  />
                  <Badge tone="neutral" size="sm">{a.durationMin} mnt</Badge>
                </div>
              </div>
              <span className={cx('text-body font-figure font-mono tabular-nums', a.severity === 'critical' ? 'text-(--color-error)' : 'text-(--color-warning)')}>
                {a.score.toFixed(2)}
              </span>
            </div>
          )}
        />
      )}
    </Card>
  )
}

export default function Alarms() {
  const active = useAlarms((s) => s.active)
  const ok = useAlarms((s) => s.ok)
  const now = useAlarms((s) => s.at)
  const windows = useAlarms((s) => s.windows)
  const edit = canEdit(useMe((s) => s.role))

  const [tab, setTab] = useQueryState<AlarmTab>('tab', 'aktif', TABS)
  const [statusFilter, setStatusFilter] = useQueryState<TriageFilter>('status', 'semua', TRIAGE_FILTERS)
  const [q, setQ] = useQueryState<string>('q', '')

  const [done, setDone] = useState<Alarm[]>([])
  const [doneLoading, setDoneLoading] = useState(true)
  const [doneError, setDoneError] = useState<string | null>(null)
  const [initTried, setInitTried] = useState(false)

  const anomalyHist = useMetricsGet<AnomalyHistory>('anomalies/history')
  const activeAnomalies = useMemo(
    () => (anomalyHist?.items ?? []).filter((a) => a.state === 'aktif').length,
    [anomalyHist],
  )

  const loadDone = useCallback((showLoading = true) => {
    if (showLoading) {
      setDoneLoading(true)
      setDoneError(null)
    }
    return fetchAlarms('state=resolved&limit=100')
      .then((rows) => {
        setDone(rows)
        setDoneError(null)
        setDoneLoading(false)
      })
      .catch(() => {
        setDoneError('Gagal mengambil riwayat alarm dari server.')
        setDoneLoading(false)
      })
  }, [])

  useEffect(() => {
    let activeEffect = true
    void refreshAlarms().finally(() => {
      if (activeEffect) setInitTried(true)
    })
    void fetchAlarms('state=resolved&limit=100')
      .then((rows) => {
        if (!activeEffect) return
        setDone(rows)
        setDoneError(null)
        setDoneLoading(false)
      })
      .catch(() => {
        if (!activeEffect) return
        setDoneError('Gagal mengambil riwayat alarm dari server.')
        setDoneLoading(false)
      })
    return () => { activeEffect = false }
  }, [])

  const activeMaintWindows = useMemo(() => windows.filter((w) => w.start <= now && w.end > now), [windows, now])

  const openRootCount = active.filter(isOpen).length
  const ackCount = active.filter((a) => a.state === 'ack' && !a.suppressed && !a.parent).length
  const mutedCount = active.filter((a) => a.suppressed).length
  const childCount = active.filter((a) => a.parent && !a.suppressed).length

  const filteredActive = useMemo(() => {
    const query = q.trim().toLowerCase()
    return active.filter((a) => {
      if (statusFilter === 'open' && (a.state !== 'open' || !!a.suppressed)) return false
      if (statusFilter === 'ack' && (a.state !== 'ack' || !!a.suppressed)) return false
      if (statusFilter === 'suppressed' && !a.suppressed) return false
      if (query && !`${a.name} ${a.device} ${a.note ?? ''} ${a.ack_by ?? ''}`.toLowerCase().includes(query)) return false
      return true
    })
  }, [active, statusFilter, q])

  const filteredDone = useMemo(() => {
    const query = q.trim().toLowerCase()
    if (!query) return done
    return done.filter((a) => `${a.name} ${a.device} ${a.note ?? ''} ${a.ack_by ?? ''}`.toLowerCase().includes(query))
  }, [done, q])

  const tabItems = [
    {
      id: 'aktif' as const,
      label: 'Aktif',
      badge: active.length > 0 ? <Badge tone={openRootCount > 0 ? 'error' : 'neutral'} size="sm">{active.length}</Badge> : undefined,
    },
    {
      id: 'riwayat' as const,
      label: 'Riwayat',
      badge: !doneLoading && done.length > 0 ? <Badge tone="neutral" size="sm">{done.length}</Badge> : undefined,
    },
    {
      id: 'maintenance' as const,
      label: 'Maintenance',
      badge: windows.length > 0 ? <Badge tone={activeMaintWindows.length > 0 ? 'warning' : 'neutral'} size="sm">{windows.length}</Badge> : undefined,
    },
    {
      id: 'anomali' as const,
      label: 'Anomali',
      badge: activeAnomalies > 0 ? <Badge tone="warning" size="sm">{activeAnomalies}</Badge> : undefined,
    },
  ]

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Alarm' }]}>
      <div className="mx-auto flex max-w-[1440px] flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-page font-title text-(--color-fg)">Alarm & pemeliharaan</h1>
            <p className="text-body text-(--color-muted)">
              Buku besar insiden root-cause: alarm terbuka otomatis saat perangkat mati dan ditutup saat kembali normal.
            </p>
          </div>
          <div className="text-caption tabular-nums text-(--color-muted)">
            {openRootCount} terbuka, {ackCount} ditangani{childCount ? `, ${childCount} terdampak` : ''}{mutedCount ? `, ${mutedCount} diredam` : ''}
          </div>
        </div>

        <Tabs
          value={tab}
          onChange={setTab}
          label="Tampilan alarm"
          items={tabItems}
          variant="underline"
          idPrefix="alarm-tabs"
          className="scroll-fade-x"
        />

        <TabPanel id="aktif" value={tab} idPrefix="alarm-tabs" className="flex flex-col gap-4">
          {activeMaintWindows.length > 0 && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-(--color-warning)/40 bg-(--color-surface-warning) px-3.5 py-2.5 text-caption text-(--color-fg)"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Wrench aria-hidden="true" className="size-4 shrink-0 text-(--color-warning)" />
                <span className="min-w-0">
                  <span className="font-title">Window maintenance aktif: </span>
                  {activeMaintWindows.map((w) => `${w.title} (s.d. ${FMT.format(w.end)})`).join(', ')}
                  {mutedCount > 0 ? `, ${mutedCount} alarm diredam` : ''}
                </span>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setTab('maintenance')}>
                Kelola window
              </Button>
            </div>
          )}

          <Card variant="plain"
            title="Alarm aktif"
            subtitle="Alarm anak otomatis dilipat di bawah perangkat akar penyebabnya"
            meta={<span className="tabular-nums">{filteredActive.length} dari {active.length}</span>}
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <Segmented
                label="Filter status alarm"
                value={statusFilter}
                onChange={setStatusFilter}
                className="max-w-full scroll-fade-x"
                options={[
                  { value: 'semua', label: `Semua (${active.length})` },
                  { value: 'open', label: `Terbuka (${active.filter((a) => a.state === 'open' && !a.suppressed).length})`, tone: 'error' },
                  { value: 'ack', label: `Ditangani (${active.filter((a) => a.state === 'ack' && !a.suppressed).length})`, tone: 'accent' },
                  { value: 'suppressed', label: `Diredam (${mutedCount})` },
                ]}
              />
              <SearchInput
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onClear={() => setQ('')}
                placeholder="Cari perangkat atau catatan"
                aria-label="Cari alarm"
                className="w-64 max-sm:w-full"
              />
            </div>

            {!initTried && now === 0 ? (
              <TableSkeleton rows={5} cols={6} label="Memuat daftar alarm aktif…" />
            ) : !ok && now === 0 ? (
              <ErrorState
                title="Gagal memuat alarm aktif"
                description="Server tidak merespons permintaan /api/alarms."
                onRetry={() => void refreshAlarms()}
              />
            ) : filteredActive.length > 0 ? (
              <AlarmLedger
                rows={filteredActive}
                edit={edit}
                now={now}
                onDone={() => void loadDone()}
                caption="Tabel alarm aktif"
              />
            ) : active.length > 0 ? (
              <EmptyState
                compact
                title="Tidak ada alarm yang cocok"
                description="Coba ubah filter status atau kata kunci pencarian."
                actionLabel="Reset filter"
                onAction={() => { setStatusFilter('semua'); setQ('') }}
              />
            ) : (
              <EmptyState
                compact
                title="Tidak ada alarm aktif"
                description="Semua perangkat yang dipantau saat ini beroperasi normal."
              />
            )}
          </Card>
        </TabPanel>

        <TabPanel id="riwayat" value={tab} idPrefix="alarm-tabs" className="flex flex-col gap-4">
          <Card variant="plain"
            title="Riwayat alarm"
            subtitle="100 alarm terakhir yang sudah selesai"
            meta={
              <SearchInput
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onClear={() => setQ('')}
                placeholder="Cari riwayat"
                aria-label="Cari riwayat alarm"
                className="w-56 max-sm:w-full"
              />
            }
          >
            {doneLoading ? (
              <TableSkeleton rows={5} cols={6} label="Memuat riwayat alarm…" />
            ) : doneError ? (
              <ErrorState title="Gagal memuat riwayat alarm" description={doneError} onRetry={() => void loadDone()} />
            ) : filteredDone.length > 0 ? (
              <AlarmLedger
                rows={filteredDone}
                edit={edit}
                now={now}
                onDone={() => void loadDone()}
                caption="Tabel riwayat alarm"
              />
            ) : done.length > 0 ? (
              <EmptyState
                compact
                title="Tidak ada riwayat yang cocok"
                description="Coba ubah kata kunci pencarian."
                actionLabel="Bersihkan pencarian"
                onAction={() => setQ('')}
              />
            ) : (
              <EmptyState compact title="Belum ada riwayat" description="Alarm yang sudah selesai akan tercatat di sini." />
            )}
          </Card>
        </TabPanel>

        <TabPanel id="maintenance" value={tab} idPrefix="alarm-tabs">
          <MaintenanceTab edit={edit} now={now} />
        </TabPanel>

        <TabPanel id="anomali" value={tab} idPrefix="alarm-tabs">
          <AnomaliesTab />
        </TabPanel>
      </div>
    </Shell>
  )
}
