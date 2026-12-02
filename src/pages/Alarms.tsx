// Alarm, Riwayat, Maintenance & Anomali. Alarm aktif dan riwayat berupa panel terbelah (AlarmSplit, /alarm/:id); maintenance dan anomali tetap halaman penuh.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Wrench } from '../icons'
import { fetchAlarms, isOpen, maintAction, refreshAlarms, useAlarms, type Alarm, type MaintWindow } from '../alarms'
import { useDataStore } from '../dataStore'
import { canEdit, useMe } from '../collab'
import { refreshMetrics, useMetrics, useMetricsGet } from '../metrics/client'
import type { AnomalyHistory, AnomalyRecord } from '../metrics/types'
import { devicePath, navigate, onLinkClick, useQueryState, useRoute, writeQueryParam } from '../router'
import Shell from '../shell/Shell'
import { Card } from '../formwork/ui'
import { cx } from '../components/ui/cx'
import { PageHeader } from '../components/ui/PageHeader'
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  InlineConfirm,
  Input,
  ListSkeleton,
  SearchInput,
  Segmented,
  Select,
  StatusBadge,
  TabPanel,
  TableSkeleton,
  Tabs,
  buttonCls,
  toast,
  type DataColumn,
} from '../components/ui'
import { num } from '../format'
import { FMT } from '../alarmView'
import { AlarmSplit } from './AlarmSplit'

type AlarmTab = 'aktif' | 'riwayat' | 'maintenance' | 'anomali'
type TriageFilter = 'semua' | 'open' | 'ack' | 'suppressed'

const TABS: readonly AlarmTab[] = ['aktif', 'riwayat', 'maintenance', 'anomali']
const TRIAGE_FILTERS: readonly TriageFilter[] = ['semua', 'open', 'ack', 'suppressed']
const MAX_MAINT_MS = 7 * 24 * 3_600_000

const SCOPE: Record<MaintWindow['scope'], string> = { device: 'Perangkat', building: 'Gedung', all: 'Semua' }

function toLocal(t: number) {
  const d = new Date(t - new Date(t).getTimezoneOffset() * 60_000)
  return d.toISOString().slice(0, 16)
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
      cell: (w) => <time dateTime={new Date(w.start).toISOString()} className="text-caption tabular-nums">{FMT(w.start)}</time>,
    },
    {
      key: 'end',
      header: 'Selesai',
      muted: true,
      cell: (w) => <time dateTime={new Date(w.end).toISOString()} className="text-caption tabular-nums">{FMT(w.end)}</time>,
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
              icon={<Wrench aria-hidden="true" className="size-4 shrink-0" />}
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
                <span>Mulai: {FMT(w.start)}</span>
                <span>Selesai: {FMT(w.end)}</span>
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
          {num(a.score, 2)}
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
          ? <Badge tone="error" dot size="sm">Aktif</Badge>
          : a.state === 'ditangani'
            ? <Badge tone="accent" dot size="sm">Ditangani</Badge>
            : <Badge tone="neutral" dot size="sm">Ditutup</Badge>,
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
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusBadge
                    status={a.severity === 'critical' ? 'down' : 'warning'}
                    label={a.severity === 'critical' ? 'Kritis' : 'Peringatan'}
                    compact
                  />
                  <Badge tone="neutral" size="sm">{a.durationMin} mnt</Badge>
                </div>
              </div>
              <span className={cx('text-body font-figure tabular-nums', a.severity === 'critical' ? 'text-(--color-error)' : 'text-(--color-warning)')}>
                {num(a.score, 2)}
              </span>
            </div>
          )}
        />
      )}
    </Card>
  )
}

export default function Alarms({ id }: { id?: string }) {
  const active = useAlarms((s) => s.active)
  const ok = useAlarms((s) => s.ok)
  const now = useAlarms((s) => s.at)
  const windows = useAlarms((s) => s.windows)
  const edit = canEdit(useMe((s) => s.role))
  const search = useRoute((s) => s.search)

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

  // Seleksi hidup di URL (/alarm/:id). Id bukan angka dianggap tidak ada (-1).
  const selectedId = id === undefined ? null : /^\d+$/.test(id) ? Number(id) : -1
  const all = useMemo(() => {
    const seen = new Set(active.map((a) => a.id))
    return [...active, ...done.filter((a) => !seen.has(a.id))]
  }, [active, done])
  const inActive = selectedId !== null && active.some((a) => a.id === selectedId)
  const inDone = selectedId !== null && done.some((a) => a.id === selectedId)
  const loaded = initTried && !doneLoading

  // Tautan dalam ke alarm yang sudah selesai (atau sebaliknya) membuka tab yang memuatnya; berlaku saat seleksi atau datanya berubah
  useEffect(() => {
    if (selectedId === null) return
    const want: AlarmTab = inActive ? 'aktif' : inDone ? 'riwayat' : tab === 'riwayat' ? 'riwayat' : 'aktif'
    if (want !== tab) setTab(want)
  }, [selectedId, inActive, inDone]) // eslint-disable-line react-hooks/exhaustive-deps

  // Alarm terpilih baru saja selesai (hilang dari daftar aktif, belum ada di riwayat): muat ulang riwayat sekali
  const reloaded = useRef<number | null>(null)
  useEffect(() => {
    if (selectedId === null || selectedId < 0 || !loaded || inActive || inDone || reloaded.current === selectedId) return
    reloaded.current = selectedId
    void loadDone(false)
  }, [selectedId, loaded, inActive, inDone, loadDone])

  const closeDetail = () => navigate(`/alarm${search}`)
  // Pindah tab melepas seleksi: alarm terpilih milik tab sebelumnya
  const onTab = (t: AlarmTab) => {
    if (selectedId !== null) navigate(`/alarm${writeQueryParam(location.search, 'tab', t, 'aktif')}`, { replace: true })
    else setTab(t)
  }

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

  const split = {
    all,
    selectedId,
    edit,
    now,
    search,
    loaded,
    onDone: () => void loadDone(false),
    onManageMaint: () => onTab('maintenance'),
    onClose: closeDetail,
  }

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Alarm', href: selectedId !== null ? `/alarm${search}` : undefined }, ...(selectedId !== null ? [{ label: `Alarm #${selectedId}` }] : [])]} bleed="split">
      <div className="flex h-full min-h-0 flex-col">
        {/* Layar sempit dengan detail terbuka: seluruh tinggi untuk detail */}
        <div className={cx('flex shrink-0 flex-col gap-3 px-5 pt-4 sm:px-8', selectedId !== null && 'max-lg:hidden')}>
          <PageHeader
            title="Alarm & pemeliharaan"
            subtitle="Buku besar insiden root-cause: alarm terbuka otomatis saat perangkat mati dan ditutup saat kembali normal."
            actions={
              <div className="text-caption tabular-nums text-(--color-muted)">
                {openRootCount} terbuka, {ackCount} ditangani{childCount ? `, ${childCount} terdampak` : ''}{mutedCount ? `, ${mutedCount} diredam` : ''}
              </div>
            }
          />

          {tab === 'aktif' && activeMaintWindows.length > 0 && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-(--color-warning)/40 bg-(--color-surface-warning) px-4 py-3 text-caption text-(--color-fg)"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Wrench aria-hidden="true" className="size-4 shrink-0 text-(--color-warning)" />
                <span className="min-w-0">
                  <span className="font-title">Window maintenance aktif: </span>
                  {activeMaintWindows.map((w) => `${w.title} (s.d. ${FMT(w.end)})`).join(', ')}
                  {mutedCount > 0 ? `, ${mutedCount} alarm diredam` : ''}
                </span>
              </div>
              <Button size="sm" variant="secondary" onClick={() => onTab('maintenance')}>
                Kelola window
              </Button>
            </div>
          )}

          <Tabs
            value={tab}
            onChange={onTab}
            label="Tampilan alarm"
            items={tabItems}
            variant="underline"
            idPrefix="alarm-tabs"
            className="scroll-fade-x"
          />
        </div>

        <div className="min-h-0 flex-1">
          <TabPanel id="aktif" value={tab} idPrefix="alarm-tabs" className="h-full">
            <AlarmSplit
              {...split}
              rows={filteredActive}
              listHeader={
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-body font-title text-(--color-fg)">Alarm aktif</span>
                    <span className="tabular-nums text-caption text-(--color-muted)">{filteredActive.length} dari {active.length}</span>
                  </div>
                  <SearchInput
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onClear={() => setQ('')}
                    placeholder="Cari perangkat atau catatan"
                    aria-label="Cari alarm"
                  />
                  <div className="max-w-full scroll-fade-x">
                    <Segmented
                      label="Filter status alarm"
                      value={statusFilter}
                      onChange={setStatusFilter}
                      options={[
                        { value: 'semua', label: `Semua (${active.length})` },
                        { value: 'open', label: `Terbuka (${active.filter((a) => a.state === 'open' && !a.suppressed).length})`, tone: 'error' },
                        { value: 'ack', label: `Ditangani (${active.filter((a) => a.state === 'ack' && !a.suppressed).length})`, tone: 'accent' },
                        { value: 'suppressed', label: `Diredam (${mutedCount})` },
                      ]}
                    />
                  </div>
                </>
              }
              listState={
                !initTried && now === 0 ? (
                  <ListSkeleton label="Memuat daftar alarm aktif…" />
                ) : !ok && now === 0 ? (
                  <div className="p-3">
                    <ErrorState
                      title="Gagal memuat alarm aktif"
                      description="Server tidak merespons permintaan /api/alarms."
                      onRetry={() => void refreshAlarms()}
                    />
                  </div>
                ) : null
              }
              empty={
                active.length > 0 ? (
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
                )
              }
            />
          </TabPanel>

          <TabPanel id="riwayat" value={tab} idPrefix="alarm-tabs" className="h-full">
            <AlarmSplit
              {...split}
              rows={filteredDone}
              listHeader={
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-body font-title text-(--color-fg)">Riwayat alarm</span>
                    <span className="tabular-nums text-caption text-(--color-muted)">100 terakhir</span>
                  </div>
                  <SearchInput
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onClear={() => setQ('')}
                    placeholder="Cari riwayat"
                    aria-label="Cari riwayat alarm"
                  />
                </>
              }
              listState={
                doneLoading ? (
                  <ListSkeleton label="Memuat riwayat alarm…" />
                ) : doneError ? (
                  <div className="p-3">
                    <ErrorState title="Gagal memuat riwayat alarm" description={doneError} onRetry={() => void loadDone()} />
                  </div>
                ) : null
              }
              empty={
                done.length > 0 ? (
                  <EmptyState
                    compact
                    title="Tidak ada riwayat yang cocok"
                    description="Coba ubah kata kunci pencarian."
                    actionLabel="Bersihkan pencarian"
                    onAction={() => setQ('')}
                  />
                ) : (
                  <EmptyState compact title="Belum ada riwayat" description="Alarm yang sudah selesai akan tercatat di sini." />
                )
              }
            />
          </TabPanel>

          <TabPanel id="maintenance" value={tab} idPrefix="alarm-tabs" className="h-full overflow-y-auto p-5 sm:p-8">
            <div className="mx-auto max-w-[1440px]"><MaintenanceTab edit={edit} now={now} /></div>
          </TabPanel>

          <TabPanel id="anomali" value={tab} idPrefix="alarm-tabs" className="h-full overflow-y-auto p-5 sm:p-8">
            <div className="mx-auto max-w-[1440px]"><AnomaliesTab /></div>
          </TabPanel>
        </div>
      </div>
    </Shell>
  )
}
