// Alarm, Riwayat & Pemeliharaan. Alarm aktif dan riwayat berupa panel terbelah (AlarmSplit, /alarm/:id); pemeliharaan tetap halaman penuh.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { fetchAlarms, maintAction, refreshAlarms, useAlarms, type Alarm, type MaintWindow } from '../alarms'
import { useDataStore } from '../dataStore'
import { canEdit, useMe } from '../collab'
import { navigate, useQueryState, useRoute, writeQueryParam } from '../router'
import { Search } from '../icons'
import Shell from '../shell/Shell'
import { Panel } from '../components/Panel'
import { PageHeader } from '../components/PageHeader'
import { ChipRow } from '../components/ChipRow'
import { ListRow, Meta, Ticker } from '../components/Row'
import { ListSkeleton, SplitBand } from '../components/SplitPane'
import { DataState } from '../components/DataState'
import { toast, useToastStore } from '../toast'
import { FMT } from '../alarmView'
import { AlarmSplit } from './AlarmSplit'
import { ALARM_BUCKET_HINT, alarmCounts, matchesTriage, type TriageFilter } from '../alarmCounts'
import { usePending } from '../pending'
import { useShallow } from 'zustand/react/shallow'
import { Notice } from '../components/Notice'
import { EmptyFigure } from '../components/EmptyFigure'
import { useMedia, usePhone } from '../shell/phone'
import { Button, DateTimeInput, EmptyState, FormLayout, pixel, proportional, SegmentedControl, SegmentedControlItem, Selector, Skeleton, StatusDot, Tab, Table, TabList, TextInput, type ISODateTimeString } from '../ui'
import { cn } from '../ui/cn'

type AlarmTab = 'aktif' | 'riwayat' | 'maintenance'

const TABS: readonly AlarmTab[] = ['aktif', 'riwayat', 'maintenance']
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

const TAB_LABEL: Record<AlarmTab, string> = { aktif: 'Aktif', riwayat: 'Riwayat', maintenance: 'Pemeliharaan' }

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
    if (!title) errs.title = 'Judul jadwal pemeliharaan wajib diisi.'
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
      else if (endMs - startMs > MAX_MAINT_MS) errs.end = 'Durasi pemeliharaan maksimal 7 hari.'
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
    setFieldErr({}) // baris baru di tabel sudah jadi umpan balik; toast sukses hanya akan bertabrakan dengan toast gagal
  }

  const status = (msg?: string) => (msg ? { type: 'error' as const, message: msg } : undefined)

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={submit}>
      {failed.map((o) => <Notice key={o.id} status="error" title="Jadwal ditolak server" description={o.error ?? ''} />)}

      <FormLayout>
        <TextInput
          size="sm"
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
          size="sm"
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
            size="sm"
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
          size="sm"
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
          size="sm"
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
        <Button size="sm" label="Jadwalkan" variant="primary" type="submit" />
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
  const failed = ops.filter((o) => o.kind === 'maint.remove' && o.status === 'failed') // gagal buat sudah tampil di form

  // Baris hilang seketika; Urungkan membuat ulang window dengan op baru
  const remove = (w: MaintWindow) => {
    const opId = maintAction({ remove: w.id })
    const tid = toast.success(`Jendela "${w.title}" dihapus`, {
      action: { label: 'Urungkan', onClick: () => { maintAction({ create: { title: w.title, scope: w.scope, target: w.target, start: w.start, end: w.end } }) } },
    })
    // Server menolak: toast Urungkan ditarik, tinggal toast gagal dengan Coba lagi
    const off = usePending.subscribe((st) => {
      const o = st.ops.find((x) => x.id === opId)
      if (!o) return off()
      if (o.status === 'failed') { off(); useToastStore.getState().dismiss(tid) }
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
      width: proportional(2),
      renderCell: (w: MaintWindow) => <span data-pending={ops.find((o) => o.target === `maint:${w.id}`)?.status} className="font-title text-fg">{w.title}</span>,
    },
    {
      key: 'scope',
      header: 'Cakupan',
      width: proportional(2),
      renderCell: (w: MaintWindow) => (
        <span>
          <span className="text-muted">{SCOPE[w.scope]}</span>
          {w.scope !== 'all' && <span className="text-fg">: {targetName(w)}</span>}
        </span>
      ),
    },
    {
      key: 'start',
      header: 'Mulai',
      width: pixel(128),
      renderCell: (w: MaintWindow) => <time dateTime={new Date(w.start).toISOString()} className="text-caption tabular-nums whitespace-nowrap text-muted">{FMT(w.start)}</time>,
    },
    {
      key: 'end',
      header: 'Selesai',
      width: pixel(128),
      renderCell: (w: MaintWindow) => <time dateTime={new Date(w.end).toISOString()} className="text-caption tabular-nums whitespace-nowrap text-muted">{FMT(w.end)}</time>,
    },
    {
      key: 'status',
      header: 'Status',
      width: proportional(1, { minWidth: 120 }),
      renderCell: (w: MaintWindow) => {
        const live = w.start <= now
        return (
          <span className="inline-flex flex-wrap items-center gap-x-2 text-fg text-caption">
            <StatusDot variant={live ? 'warning' : 'neutral'} label={live ? 'Aktif' : 'Terjadwal'} />
            {live ? 'Aktif' : 'Terjadwal'}
            {w.created_by && <span className="text-muted">oleh {w.created_by}</span>}
          </span>
        )
      },
    },
    ...(edit
      ? [{
          key: 'action',
          header: 'Aksi',
          width: pixel(96),
          align: 'end' as const,
          // Tanpa dialog konfirmasi: hapus seketika, Urungkan di toast membuat ulang window
          renderCell: (w: MaintWindow) => <Button label="Hapus" variant="ghost" size="sm" onClick={() => remove(w)} />,
        }]
      : []),
  ]

  const activeCount = windows.filter((w) => w.start <= now).length
  const scheduledCount = windows.length - activeCount

  return (
    <div className="flex flex-col gap-4">
      <Panel
        title="Jadwal pemeliharaan"
        subtitle="Selama jendela aktif, alarm perangkat tercakup diredam dan Telegram tidak dikirim."
        meta={<Meta className="tabular-nums" items={[`${activeCount} aktif`, `${scheduledCount} terjadwal`]} />}
      >
        {failed.map((o) => <Notice key={o.id} status="error" title="Gagal memperbarui pemeliharaan" description={o.error ?? ''} />)}
        {rows.length === 0 ? (
          <EmptyState
            isCompact
            icon={<EmptyFigure name="Cabinet" label="Cabinet: belum ada jendela pemeliharaan" wideOnly />}
            title="Belum ada jadwal pemeliharaan"
            description="Jendela aktif dan terjadwal muncul di sini."
          />
        ) : (
          // D5: tabel hanya bila wadah >= 48rem; di bawahnya baris bertumpuk
          <div className="@container">
            <div className="hidden @3xl:block">
              <Table data={rows} columns={columns} idKey={(w) => String(w.id)} />
            </div>
            <ul className="nm-divide-rule flex flex-col @3xl:hidden">
              {rows.map((w) => {
                const live = w.start <= now
                return (
                  <li key={w.id} data-pending={ops.find((o) => o.target === `maint:${w.id}`)?.status} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <ListRow
                      className="min-w-0 flex-1"
                      lead={<StatusDot variant={live ? 'warning' : 'neutral'} label={live ? 'Aktif' : 'Terjadwal'} />}
                      title={w.title}
                      meta={
                        <>
                          <Meta items={[live ? 'Aktif' : 'Terjadwal', w.scope === 'all' ? SCOPE.all : `${SCOPE[w.scope]}: ${targetName(w)}`, w.created_by && `oleh ${w.created_by}`]} />
                          <Meta className="tabular-nums" items={[`${FMT(w.start)} s.d. ${FMT(w.end)}`]} />
                        </>
                      }
                    />
                    {edit && <Button label="Hapus" variant="ghost" size="sm" onClick={() => remove(w)} />}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </Panel>

      {edit && (
        <Panel title="Buat jendela pemeliharaan" subtitle="Durasi maksimal 7 hari">
          <div className="max-w-160"><MaintForm /></div>
        </Panel>
      )}
    </div>
  )
}

export default function Alarms({ id }: { id?: string }) {
  const phone = usePhone()
  // Panel daftar baru lega untuk 'Terbuka 12' di xl (25,5rem); di bawahnya (tablet, desktop kecil, ponsel) kata saja
  const roomy = useMedia('(min-width: 1280px)')
  const segWords = phone || !roomy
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

  // F6: satu partisi hitungan; terbuka + ditangani + terdampak + diredam = semua (= tab Aktif)
  const counts = useMemo(() => alarmCounts(active), [active])
  const { terbuka: openRootCount, ditangani: ackCount, diredam: mutedCount, terdampak: childCount } = counts

  const filteredActive = useMemo(() => {
    const query = q.trim().toLowerCase()
    return active.filter((a) => {
      if (!matchesTriage(a, statusFilter)) return false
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
  // Hitungan tab riwayat tiba belakangan dan melebarkan tab: baris tab tampil sekali saat semuanya siap (maks 1,5 dtk), bukan bergeser (CLS)
  const [tabsWait, setTabsWait] = useState(true)
  useEffect(() => { const t = setTimeout(() => setTabsWait(false), 1500); return () => clearTimeout(t) }, [])
  const tabsReady = loaded || !tabsWait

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

  const triageOptions = [
    ['semua', 'Semua', counts.semua],
    ['open', 'Terbuka', openRootCount],
    ['ack', 'Ditangani', ackCount],
    ['suppressed', 'Diredam', mutedCount],
  ] as const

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
      <div className="flex min-h-0 flex-col lg:h-full">
        {/* Pita di luar SplitPane agar TabList tetap terpasang lintas tab (garis tab meluncur). Layar sempit dengan detail terbuka: seluruh tinggi untuk detail. */}
        <SplitBand hideNarrow={selectedId !== null}>
          <PageHeader
            density="compact"
            title="Alarm & pemeliharaan"
            subtitle="Daftar insiden dan penyebab utamanya. Alarm terbuka otomatis saat perangkat mati dan tertutup saat normal kembali."
            actions={
              // M5: selama alarm pertama belum tiba, angka diganti kerangka, bukan 0
              !initTried && now === 0 ? (
                <span role="status" aria-label="Memuat hitungan alarm"><Skeleton width={200} height={16} /></span>
              ) : (
                <Meta
                  items={[
                    <span title="Semua alarm aktif, sama dengan tab Aktif"><Ticker value={counts.semua} /> aktif</span>,
                    <span title={ALARM_BUCKET_HINT.terbuka}><Ticker value={openRootCount} /> terbuka</span>,
                    <span title={ALARM_BUCKET_HINT.ditangani}><Ticker value={ackCount} /> ditangani</span>,
                    childCount > 0 && <span title={ALARM_BUCKET_HINT.terdampak}><Ticker value={childCount} /> terdampak</span>,
                    mutedCount > 0 && <span title={ALARM_BUCKET_HINT.diredam}><Ticker value={mutedCount} /> diredam</span>,
                  ]}
                  lastTitle={mutedCount ? `${mutedCount} diredam` : childCount ? `${childCount} terdampak` : `${ackCount} ditangani`}
                />
              )
            }
          />

          {tab === 'aktif' && activeMaintWindows.length > 0 && (
            <Notice
                status="warning"
                title="Jendela pemeliharaan aktif"
                description={`${activeMaintWindows.map((w) => `${w.title} (s.d. ${FMT(w.end)})`).join(', ')}${mutedCount > 0 ? `, ${mutedCount} alarm diredam` : ''}`}
                action={<Button size="sm" label="Kelola jendela" variant="secondary" onClick={() => onTab('maintenance')} />}
              />
          )}

          {/* Di bawah sm ketiga tab muat tanpa gulir: token jarak tab (padding dan inset garis) dirapatkan lokal */}
          {/* M4: bila tab tetap tidak muat (layar sempit), tab bisa digeser horizontal, tidak terpotong */}
          {/* -mb-3: SplitBand memberi padding bawah 12 px kecuali berisi .astryx-tab-list (:has); selektor itu tak lagi cocok dengan TabList baru */}
          <div className="-mx-1 -mb-3 overflow-x-auto px-1 no-scrollbar">
          <TabList role="tablist" aria-label="Tampilan alarm" value={tab} onChange={(v) => onTab(v as AlarmTab)} className={cn('w-max min-w-full', tabsReady ? 'fade-in' : 'invisible')}>
            <Tab value="aktif" panelId="alarm-tabpanel" label="Aktif" endContent={counts.semua > 0 ? <Ticker value={counts.semua} /> : undefined} />
            <Tab value="riwayat" panelId="alarm-tabpanel" label="Riwayat" endContent={!doneLoading && done.length > 0 ? <Ticker value={done.length} /> : undefined} />
            <Tab value="maintenance" panelId="alarm-tabpanel" label="Pemeliharaan" endContent={windows.length > 0 ? <Ticker value={windows.length} /> : undefined} />
          </TabList>
          </div>
        </SplitBand>

        <div role="tabpanel" id="alarm-tabpanel" aria-label={TAB_LABEL[tab]} className="min-h-0 flex-1">
          {tab === 'aktif' && (
            <div className="h-full">
              <AlarmSplit
                {...split}
                rows={filteredActive}
                listKey={statusFilter}
                scrollKey={`${statusFilter}|${q}`}
                listHeader={
                  <>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-body font-title text-fg">Alarm aktif</span>
                      <span className="text-caption tabular-nums text-muted"><Ticker value={filteredActive.length} /> dari {active.length}</span>
                    </div>
                    <TextInput
                      size="sm"
                      type="search"
                      label="Cari alarm"
                      isLabelHidden
                      startIcon={<Search aria-hidden="true" size={phone ? 20 : 16} />}
                      hasClear
                      value={q}
                      onChange={(v) => setQ(v)}
                      placeholder="Cari perangkat atau catatan"
                    />
                    {/* Hitungan per status tampil di layar lebar (Diredam 0 terlihat kosong); di ponsel kata saja supaya angka tiga digit tidak memotong label, hitungan tetap di aria-label. Semua tanpa angka karena sudah ada di 'N dari M' */}
                    {phone ? (
                      // Ponsel: 4 filter > 3 segmen, jadi baris chip yang digeser; hitungan jadi teks di dalam chip
                      <ChipRow
                        label="Filter status alarm"
                        value={statusFilter}
                        onChange={setStatusFilter}
                        chips={triageOptions.map(([v, word, n]) => ({ value: v, label: v === 'semua' ? word : `${word} ${n}` }))}
                      />
                    ) : (
                      <SegmentedControl label="Filter status alarm" size="sm" layout="fill" className="w-full tabular-nums" value={statusFilter} onChange={(v) => setStatusFilter(v as TriageFilter)}>
                        {triageOptions.map(([v, word, n]) => (
                          <SegmentedControlItem key={v} value={v} label={v === 'semua' || segWords ? word : `${word} ${n}`} aria-label={v === 'semua' ? word : `${word} ${n}`} />
                        ))}
                      </SegmentedControl>
                    )}
                  </>
                }
                listState={
                  // Tunggu riwayat juga: hitungan "N terdampak" ikut anak yang sudah selesai, jadi baris tidak berubah lebar sesudah tampil
                  (!initTried && now === 0) || (doneLoading && done.length === 0 && tabsWait) ? (
                    <ListSkeleton label="Memuat daftar alarm aktif…" />
                  ) : !ok && now === 0 ? (
                    <DataState label="alarm aktif" loading={false} error="Server tidak merespons permintaan /api/alarms" onRetry={() => void refreshAlarms()} className="mx-split my-3" skeleton={null} />
                  ) : null
                }
                empty={
                  active.length > 0 ? (
                    <EmptyState icon={<EmptyFigure name="Sieve" label="Sieve: filter tanpa hasil" />}
                      isCompact
                      title="Tidak ada alarm yang cocok"
                      description="Coba ubah filter status atau kata kunci pencarian."
                      actions={<Button size="sm" label="Reset filter" variant="secondary" onClick={() => { setStatusFilter('semua'); setQ('') }} />}
                    />
                  ) : (
                    <EmptyState
                      isCompact
                      icon={<EmptyFigure name="Router" label="Router: antena mengikuti penunjuk" />}
                      title="Tidak ada alarm aktif"
                      description="Semua perangkat yang dipantau saat ini beroperasi normal."
                      actions={<Button size="sm" label="Lihat riwayat" variant="secondary" onClick={() => setTab('riwayat')} />}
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
                      <span className="text-body font-title text-fg">Riwayat alarm</span>
                      <span className="text-caption tabular-nums text-muted">100 terakhir</span>
                    </div>
                    <TextInput
                      size="sm"
                      type="search"
                      label="Cari riwayat alarm"
                      isLabelHidden
                      startIcon={<Search aria-hidden="true" size={phone ? 20 : 16} />}
                      hasClear
                      value={q}
                      onChange={(v) => setQ(v)}
                      placeholder="Cari riwayat"
                    />
                  </>
                }
                listState={
                  // Satu pola galat/batas waktu (DataState): kerangka tidak menunggu tanpa akhir
                  doneLoading || doneError ? (
                    <DataState label="riwayat alarm" loading={doneLoading} error={doneError} onRetry={() => void loadDone()} className="mx-split my-3" skeleton={<ListSkeleton label="Memuat riwayat alarm…" />} />
                  ) : null
                }
                empty={
                  done.length > 0 ? (
                    <EmptyState icon={<EmptyFigure name="Loupe" label="Loupe: pencarian riwayat tanpa hasil" />}
                      isCompact
                      title="Tidak ada riwayat yang cocok"
                      description="Coba ubah kata kunci pencarian."
                      actions={<Button size="sm" label="Bersihkan pencarian" variant="secondary" onClick={() => setQ('')} />}
                    />
                  ) : (
                    <EmptyState icon={<EmptyFigure name="Drawer" label="Drawer: belum ada riwayat" />} isCompact title="Belum ada riwayat" description="Alarm yang sudah selesai akan tercatat di sini." />
                  )
                }
              />
            </div>
          )}

          {tab === 'maintenance' && (
            <div className="h-full overflow-y-auto px-split pt-4 pb-6 sm:pt-6 sm:pb-8">
              <div className="mx-auto max-w-360"><MaintenanceTab edit={edit} now={now} /></div>
            </div>
          )}
        </div>
      </div>
    </Shell>
  )
}
