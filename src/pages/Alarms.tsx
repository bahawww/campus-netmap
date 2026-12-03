// Alarm, Riwayat, Pemeliharaan & Anomali. Alarm aktif dan riwayat berupa panel terbelah (AlarmSplit, /alarm/:id); pemeliharaan dan anomali tetap halaman penuh.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Wrench } from '../icons'
import { fetchAlarms, isOpen, maintAction, refreshAlarms, useAlarms, type Alarm, type MaintWindow } from '../alarms'
import { useDataStore } from '../dataStore'
import { canEdit, useMe } from '../collab'
import { refreshMetrics, useMetrics, useMetricsGet } from '../metrics/client'
import type { AnomalyHistory, AnomalyRecord } from '../metrics/types'
import { devicePath, navigate, onLinkClick, useQueryState, useRoute, writeQueryParam } from '../router'
import Shell from '../shell/Shell'
import { Panel } from '../components/Panel'
import { cx } from '../ui'
import { PageHeader } from '../components/PageHeader'
import { TableSkeleton } from '../components/Skeletons'
import { ListSkeleton } from '../components/SplitPane'
import { toast } from '../toast'
import { num } from '../format'
import { FMT, anomalyStateLabel, sevDot, sevLabel } from '../alarmView'
import { AlarmSplit } from './AlarmSplit'
import { usePending } from '../pending'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@astryxdesign/core/Button'
import { Banner } from '@astryxdesign/core/Banner'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { EmptyFigure } from '../components/EmptyFigure'
import { FormLayout } from '@astryxdesign/core/FormLayout'
import { DateTimeInput, type ISODateTimeString } from '@astryxdesign/core/DateTimeInput'
import { Selector } from '@astryxdesign/core/Selector'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Table } from '@astryxdesign/core/Table'
import { TextInput } from '@astryxdesign/core/TextInput'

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

// Konfirmasi hapus: AlertDialog, bukan tombol merah penuh di setiap baris
const TAB_LABEL: Record<AlarmTab, string> = { aktif: 'Aktif', riwayat: 'Riwayat', maintenance: 'Pemeliharaan', anomali: 'Anomali' }

function RemoveWindow({ w, onConfirm }: { w: MaintWindow; onConfirm: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button label="Hapus" variant="ghost" size="sm" onClick={() => setOpen(true)} />
      <AlertDialog
        isOpen={open}
        onOpenChange={setOpen}
        title={`Hapus window "${w.title}"?`}
        description="Alarm perangkat yang tercakup tidak lagi diredam dan notifikasi Telegram aktif kembali."
        actionLabel="Hapus"
        cancelLabel="Batal"
        onAction={() => { setOpen(false); onConfirm() }}
      />
    </>
  )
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
  const failed = usePending(useShallow((s) => s.ops.filter((o) => o.kind === 'maint.create' && o.status === 'failed'))) // filter = array baru tiap baca; tanpa useShallow render berulang tanpa henti

  const opts = f.scope === 'building'
    ? buildings.map((b) => ({ value: b.id, label: b.name || b.id }))
    : f.scope === 'device'
      ? devices.map((d) => ({ value: d.properties.id, label: d.properties.name || d.properties.id }))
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

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const errs = validate()
    setFieldErr(errs)
    if (Object.keys(errs).length > 0) return

    // Window langsung tampil dan perangkatnya langsung maintenance; gagal ditangani alarms.ts
    maintAction({
      create: {
        title: f.title.trim(),
        scope: f.scope,
        target: f.scope === 'all' ? null : f.target,
        start: new Date(f.start).getTime(),
        end: new Date(f.end).getTime(),
      },
    })
    setF((prev) => ({ ...prev, title: '' }))
    setFieldErr({})
    toast.success('Jadwal maintenance berhasil dibuat.')
  }

  const status = (msg?: string) => (msg ? { type: 'error' as const, message: msg } : undefined)

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={submit}>
      {failed.map((o) => <Banner key={o.id} status="error" title="Jadwal ditolak server" description={o.error ?? ''} />)}

      <FormLayout>
        <TextInput
          label="Judul"
          isRequired
          value={f.title}
          placeholder="mis. Ganti UPS gedung A"
          status={status(fieldErr.title)}
          onChange={(v) => {
            setF({ ...f, title: v.slice(0, 100) })
            if (fieldErr.title) setFieldErr((p) => ({ ...p, title: undefined }))
          }}
        />

        <Selector
          label="Cakupan"
          isRequired
          value={f.scope}
          options={Object.entries(SCOPE).map(([value, label]) => ({ value, label }))}
          onChange={(v) => {
            setF({ ...f, scope: v as MaintWindow['scope'], target: '' })
            setFieldErr((p) => ({ ...p, target: undefined }))
          }}
        />

        {f.scope !== 'all' && (
          <Selector
            label="Target"
            isRequired
            hasSearch={opts.length > 8}
            placeholder={f.scope === 'building' ? 'Pilih gedung' : 'Pilih perangkat'}
            options={opts}
            value={f.target || undefined}
            status={status(fieldErr.target)}
            onChange={(v) => {
              setF({ ...f, target: v })
              if (fieldErr.target) setFieldErr((p) => ({ ...p, target: undefined }))
            }}
          />
        )}

        <DateTimeInput
          label="Mulai"
          isRequired
          value={f.start as ISODateTimeString}
          status={status(fieldErr.start)}
          onChange={(v) => {
            setF({ ...f, start: v ?? '' })
            if (fieldErr.start || fieldErr.end) setFieldErr((p) => ({ ...p, start: undefined, end: undefined }))
          }}
        />

        <DateTimeInput
          label="Selesai"
          isRequired
          value={f.end as ISODateTimeString}
          status={status(fieldErr.end)}
          onChange={(v) => {
            setF({ ...f, end: v ?? '' })
            if (fieldErr.end) setFieldErr((p) => ({ ...p, end: undefined }))
          }}
        />
      </FormLayout>

      <div className="flex justify-end">
        <Button label="Jadwalkan" variant="primary" type="submit" />
      </div>
    </form>
  )
}

function MaintenanceTab({ edit, now }: { edit: boolean; now: number }) {
  const windows = useAlarms((s) => s.windows)
  const data = useDataStore((s) => s.data)
  const buildings = data?.buildings ?? []
  const devices = data?.devices.features ?? []
  const ops = usePending((s) => s.ops)
  const failed = ops.filter((o) => o.kind.startsWith('maint.') && o.status === 'failed')

  // Baris hilang seketika; Urungkan membuat ulang window dengan op baru
  const remove = (w: MaintWindow) => {
    maintAction({ remove: w.id })
    toast.success(`Window "${w.title}" dihapus.`, {
      action: { label: 'Urungkan', onClick: () => { maintAction({ create: { title: w.title, scope: w.scope, target: w.target, start: w.start, end: w.end } }) } },
    })
  }

  const targetName = (w: MaintWindow) => {
    if (w.scope === 'all') return 'Semua perangkat'
    if (w.scope === 'building') return buildings.find((b) => b.id === w.target)?.name ?? w.target ?? '-'
    return devices.find((d) => d.properties.id === w.target)?.properties.name ?? w.target ?? '-'
  }

  // Kolom Oleh dilipat ke sel status; kolom yang kosong untuk semua baris tidak ditampilkan (S8)
  const rows = useMemo(() => windows.map((w) => ({ ...w })), [windows])
  const columns = [
    {
      key: 'title',
      header: 'Judul',
      renderCell: (w: MaintWindow) => <span data-pending={ops.find((o) => o.target === `maint:${w.id}`)?.status} className="font-title text-(--color-fg)">{w.title}</span>,
    },
    {
      key: 'scope',
      header: 'Cakupan',
      renderCell: (w: MaintWindow) => (
        <span>
          <span className="text-(--color-muted)">{SCOPE[w.scope]}</span>
          {w.scope !== 'all' && <span className="text-(--color-fg)">: {targetName(w)}</span>}
        </span>
      ),
    },
    {
      key: 'start',
      header: 'Mulai',
      renderCell: (w: MaintWindow) => <time dateTime={new Date(w.start).toISOString()} className="text-caption tabular-nums text-(--color-muted)">{FMT(w.start)}</time>,
    },
    {
      key: 'end',
      header: 'Selesai',
      renderCell: (w: MaintWindow) => <time dateTime={new Date(w.end).toISOString()} className="text-caption tabular-nums text-(--color-muted)">{FMT(w.end)}</time>,
    },
    {
      key: 'status',
      header: 'Status',
      renderCell: (w: MaintWindow) => {
        const live = w.start <= now
        return (
          <span className="inline-flex flex-wrap items-center gap-x-2 text-caption text-(--color-fg)">
            <StatusDot variant={live ? 'warning' : 'neutral'} label={live ? 'Aktif' : 'Terjadwal'} />
            {live ? 'Aktif' : 'Terjadwal'}
            {w.created_by && <span className="text-(--color-muted)">oleh {w.created_by}</span>}
          </span>
        )
      },
    },
    ...(edit
      ? [{
          key: 'action',
          header: 'Aksi',
          renderCell: (w: MaintWindow) => (
            <RemoveWindow w={w} onConfirm={() => remove(w)} />
          ),
        }]
      : []),
  ]

  const activeCount = windows.filter((w) => w.start <= now).length
  const scheduledCount = windows.length - activeCount

  return (
    <div className="flex flex-col gap-4">
      <Panel
        title="Jadwal maintenance"
        subtitle="Selama window aktif, alarm perangkat yang tercakup diredam dan notifikasi Telegram tidak dikirim"
        meta={<span className="tabular-nums">{activeCount} aktif, {scheduledCount} terjadwal</span>}
      >
        {failed.map((o) => <Banner key={o.id} status="error" title="Gagal memperbarui maintenance" description={o.error ?? ''} />)}
        <Table
          data={rows}
          columns={columns}
          idKey={(w) => String(w.id)}
          emptyState={
            <EmptyState
              isCompact
              icon={<Wrench aria-hidden="true" className="size-4 shrink-0" />}
              title="Tidak ada maintenance"
              description="Window aktif dan terjadwal muncul di sini."
            />
          }
        />
      </Panel>

      {edit && (
        <Panel title="Buat window" subtitle="Durasi maksimal 7 hari">
          <MaintForm />
        </Panel>
      )}
    </div>
  )
}

function AnomaliesTab() {
  const history = useMetricsGet<AnomalyHistory>('anomalies/history')
  const metricsError = useMetrics((s) => s.error)
  const items = useMemo(() => history?.items ?? [], [history?.items])
  const active = useMemo(() => items.filter((a) => a.state === 'aktif'), [items])
  const rows = useMemo(() => (active.length ? active : items.slice(0, 10)).map((a) => ({ ...a })), [active, items])

  const columns = [
    {
      key: 'device',
      header: 'Perangkat',
      renderCell: (a: AnomalyRecord) => (
        <a href={devicePath(a.device)} onClick={(e) => onLinkClick(e)} className="font-title text-(--color-fg) hover:underline">
          {a.deviceName}
        </a>
      ),
    },
    { key: 'title', header: 'Jenis anomali', renderCell: (a: AnomalyRecord) => a.title },
    {
      key: 'sev',
      header: 'Keparahan',
      renderCell: (a: AnomalyRecord) => (
        <span className="inline-flex items-center gap-2 text-caption text-(--color-fg)">
          <StatusDot variant={sevDot(a.severity)} label={sevLabel(a.severity)} />
          {sevLabel(a.severity)}
        </span>
      ),
    },
    {
      key: 'score',
      header: 'Skor',
      renderCell: (a: AnomalyRecord) => (
        <span className={cx('tabular-nums', a.severity === 'critical' ? 'text-(--color-error)' : 'text-(--color-warning)')}>
          {num(a.score, 2)}
        </span>
      ),
    },
    { key: 'dur', header: 'Durasi', renderCell: (a: AnomalyRecord) => <span className="tabular-nums">{a.durationMin} mnt</span> },
    { key: 'state', header: 'Status', renderCell: (a: AnomalyRecord) => anomalyStateLabel(a.state) },
  ]

  return (
    <Panel
      title="Anomali AI terkait"
      subtitle="Deteksi anomali model isolation forest di atas ambang skor 0.80"
      meta={<Button label="Buka halaman Anomali" variant="secondary" size="sm" onClick={() => navigate('/anomali')} />}
    >
      {metricsError && !history ? (
        <Banner
          status="error"
          title="Gagal memuat data anomali"
          description={metricsError}
          endContent={<Button label="Coba lagi" variant="secondary" onClick={() => void refreshMetrics()} />}
        />
      ) : !history ? (
        <TableSkeleton rows={4} cols={6} label="Memuat data anomali AI…" />
      ) : (
        <Table
          data={rows}
          columns={columns}
          idKey={(a) => a.id}
          density="compact"
          emptyState={<EmptyState isCompact title="Tidak ada anomali AI" description="Belum ada perangkat yang melampaui ambang skor anomali 0.80." />}
        />
      )}
    </Panel>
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
            <div role="status">
              <Banner
                status="warning"
                title="Window maintenance aktif"
                description={`${activeMaintWindows.map((w) => `${w.title} (s.d. ${FMT(w.end)})`).join(', ')}${mutedCount > 0 ? `, ${mutedCount} alarm diredam` : ''}`}
                endContent={<Button label="Kelola window" variant="secondary" onClick={() => onTab('maintenance')} />}
              />
            </div>
          )}

          <TabList value={tab} onChange={(v) => onTab(v as AlarmTab)} className="scroll-fade-x">
            <Tab value="aktif" label="Aktif" endContent={active.length > 0 ? <span className="tabular-nums">{active.length}</span> : undefined} />
            <Tab value="riwayat" label="Riwayat" endContent={!doneLoading && done.length > 0 ? <span className="tabular-nums">{done.length}</span> : undefined} />
            <Tab value="maintenance" label="Pemeliharaan" endContent={windows.length > 0 ? <span className="tabular-nums">{windows.length}</span> : undefined} />
            <Tab value="anomali" label="Anomali" endContent={activeAnomalies > 0 ? <span className="tabular-nums">{activeAnomalies}</span> : undefined} />
          </TabList>
        </div>

        <div role="tabpanel" aria-label={TAB_LABEL[tab]} className="min-h-0 flex-1">
          {tab === 'aktif' && (
            <div className="h-full">
              <AlarmSplit
                {...split}
                rows={filteredActive}
                listHeader={
                  <>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-body font-title text-(--color-fg)">Alarm aktif</span>
                      <span className="tabular-nums text-caption text-(--color-muted)">{filteredActive.length} dari {active.length}</span>
                    </div>
                    <TextInput
                      type="search"
                      label="Cari alarm"
                      isLabelHidden
                      size="sm"
                      startIcon="search"
                      hasClear
                      value={q}
                      onChange={(v) => setQ(v)}
                      placeholder="Cari perangkat atau catatan"
                    />
                    <div className="max-w-full scroll-fade-x">
                      <SegmentedControl label="Filter status alarm" size="sm" value={statusFilter} onChange={(v) => setStatusFilter(v as TriageFilter)}>
                        <SegmentedControlItem value="semua" label={`Semua (${active.length})`} />
                        <SegmentedControlItem value="open" label={`Terbuka (${active.filter((a) => a.state === 'open' && !a.suppressed).length})`} />
                        <SegmentedControlItem value="ack" label={`Ditangani (${active.filter((a) => a.state === 'ack' && !a.suppressed).length})`} />
                        <SegmentedControlItem value="suppressed" label={`Diredam (${mutedCount})`} />
                      </SegmentedControl>
                    </div>
                  </>
                }
                listState={
                  !initTried && now === 0 ? (
                    <ListSkeleton label="Memuat daftar alarm aktif…" />
                  ) : !ok && now === 0 ? (
                    <div className="p-3">
                      <Banner
                        status="error"
                        title="Gagal memuat alarm aktif"
                        description="Server tidak merespons permintaan /api/alarms."
                        endContent={<Button label="Coba lagi" variant="secondary" onClick={() => void refreshAlarms()} />}
                      />
                    </div>
                  ) : null
                }
                empty={
                  active.length > 0 ? (
                    <EmptyState
                      isCompact
                      title="Tidak ada alarm yang cocok"
                      description="Coba ubah filter status atau kata kunci pencarian."
                      actions={<Button label="Reset filter" variant="secondary" onClick={() => { setStatusFilter('semua'); setQ('') }} />}
                    />
                  ) : (
                    <EmptyState
                      isCompact
                      icon={<EmptyFigure name="Router" label="Router: antena mengikuti penunjuk" />}
                      title="Tidak ada alarm aktif"
                      description="Semua perangkat yang dipantau saat ini beroperasi normal."
                      actions={<Button label="Lihat riwayat" variant="secondary" onClick={() => setTab('riwayat')} />}
                    />
                  )
                }
              />
            </div>
          )}

          {tab === 'riwayat' && (
            <div className="h-full">
              <AlarmSplit
                {...split}
                rows={filteredDone}
                listHeader={
                  <>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-body font-title text-(--color-fg)">Riwayat alarm</span>
                      <span className="tabular-nums text-caption text-(--color-muted)">100 terakhir</span>
                    </div>
                    <TextInput
                      type="search"
                      label="Cari riwayat alarm"
                      isLabelHidden
                      size="sm"
                      startIcon="search"
                      hasClear
                      value={q}
                      onChange={(v) => setQ(v)}
                      placeholder="Cari riwayat"
                    />
                  </>
                }
                listState={
                  doneLoading ? (
                    <ListSkeleton label="Memuat riwayat alarm…" />
                  ) : doneError ? (
                    <div className="p-3">
                      <Banner
                        status="error"
                        title="Gagal memuat riwayat alarm"
                        description={doneError}
                        endContent={<Button label="Coba lagi" variant="secondary" onClick={() => void loadDone()} />}
                      />
                    </div>
                  ) : null
                }
                empty={
                  done.length > 0 ? (
                    <EmptyState
                      isCompact
                      title="Tidak ada riwayat yang cocok"
                      description="Coba ubah kata kunci pencarian."
                      actions={<Button label="Bersihkan pencarian" variant="secondary" onClick={() => setQ('')} />}
                    />
                  ) : (
                    <EmptyState isCompact title="Belum ada riwayat" description="Alarm yang sudah selesai akan tercatat di sini." />
                  )
                }
              />
            </div>
          )}

          {tab === 'maintenance' && (
            <div className="h-full overflow-y-auto p-5 sm:p-8">
              <div className="mx-auto max-w-[1440px]"><MaintenanceTab edit={edit} now={now} /></div>
            </div>
          )}

          {tab === 'anomali' && (
            <div className="h-full overflow-y-auto p-5 sm:p-8">
              <div className="mx-auto max-w-[1440px]"><AnomaliesTab /></div>
            </div>
          )}
        </div>
      </div>
    </Shell>
  )
}
