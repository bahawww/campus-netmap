// Alarm, Riwayat dan Pemeliharaan. Aktif dan Riwayat berupa daftar + detail (AlarmSplit, /alarm/:id); pemeliharaan halaman penuh.
// Bilah alat: segmen tampilan, filter tingkat (Kritis/Peringatan), gedung, dan cari; filter status ada di kepala daftar. Semua di URL.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { fetchAlarms, maintAction, refreshAlarms, useAlarms, type Alarm, type MaintWindow } from '../alarms'
import { useDataStore } from '../dataStore'
import { canEdit, useMe } from '../collab'
import { navigate, onLinkClick, useQueryState, useRoute, writeQueryParam } from '../router'
import { ArrowRight, Calendar, Check, CheckCircle2, MapPin, Search, SlidersHorizontal } from '../icons'
import Shell from '../shell/Shell'
import { Panel } from '../components/Panel'
import { PageHeader } from '../components/PageHeader'
import { ListRow, Meta } from '../components/Row'
import { ListSkeleton } from '../components/SplitPane'
import { DataState } from '../components/DataState'
import { toast, useToastStore } from '../toast'
import { FMT } from '../alarmView'
import { AlarmSplit } from './AlarmSplit'
import { alarmCounts, matchesTriage, type TriageFilter } from '../alarmCounts'
import { usePending } from '../pending'
import { useShallow } from 'zustand/react/shallow'
import { Notice } from '../components/Notice'
import { EmptyFigure } from '../components/EmptyFigure'
import { alarmKindLabel } from '../labels'
import { time } from '../format'
import { Button, Card, DateTimeInput, DropdownMenu, EmptyState, IconButton, FormLayout, pixel, proportional, SegmentedControl, SegmentedControlItem, Selector, Skeleton, StatusDot, Table, TextInput, type ISODateTimeString } from '../ui'
import { cn } from '../ui/cn'
import { FRAME, LEVELS, LINK, alarmTitle, dur, levelOf, recoveryStats, shortDur, useDevicePlaces, zone, type AlarmLevel } from './alarmFormat'
import { LevelChip } from './alarmParts'
import { useWide } from '../splitNav'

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

type LevelFilter = 'semua' | AlarmLevel
const LEVEL_FILTERS: readonly LevelFilter[] = ['semua', ...LEVELS]

// Baris filter: tingkat, gedung, teks. Anak (Terputus) ikut induknya; anak yang cocok dengan pencarian tetap tampil walau induknya tidak.
function filterTree(list: readonly Alarm[], pred: (a: Alarm) => boolean, byText: boolean): Alarm[] {
  const ids = new Set(list.map((a) => a.id))
  const roots = new Set(list.filter((a) => (!a.parent || !ids.has(a.parent)) && pred(a)).map((a) => a.id))
  return list.filter((a) => roots.has(a.id) || (!!a.parent && ids.has(a.parent) && (roots.has(a.parent) || (byText && pred(a)))))
}

const isRoot = (a: Alarm, ids: ReadonlySet<number>) => !a.parent || !ids.has(a.parent)

// Tidak ada alarm aktif: keadaan tenang di kiri, alarm yang selesai hari ini di kanan (HP: bertumpuk)
function CalmView({ done, now, deviceCount, onHistory }: { done: readonly Alarm[]; now: number; deviceCount: number; onHistory: () => void }) {
  const placeOf = useDevicePlaces()
  const { today, avg } = recoveryStats(done, now)
  const avgText = avg === null ? 'Belum ada' : dur(avg)
  return (
    <div className="flex min-h-0 flex-col gap-4 lg:h-full lg:flex-row">
      <Card padding={0} className={cn('flex min-w-0 flex-1 flex-col items-center justify-center px-10 py-10 text-center max-lg:px-0 max-lg:py-8', FRAME)}>
        <span className="flex size-12 items-center justify-center rounded-full bg-surface-success text-success">
          <CheckCircle2 aria-hidden="true" className="size-6 shrink-0" />
        </span>
        <h2 className="mt-4 text-detail font-title text-fg">Tidak ada alarm aktif</h2>
        <p className="mt-1 max-w-96 text-secondary text-muted">
          {deviceCount > 0 ? `Semua ${deviceCount} perangkat membalas ping. ` : ''}Alarm baru akan muncul di sini dan di lonceng.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button size="md" variant="secondary" label="Lihat riwayat" onClick={onHistory} />
          <Button size="md" variant="secondary" label="Buka digital twin" icon={<MapPin aria-hidden="true" className="size-4 shrink-0" />} onClick={() => navigate('/digital-twin')} className="phone:hidden" />
        </div>
      </Card>
      <Card padding={0} className={cn('flex min-h-0 flex-col lg:w-100 lg:flex-none', FRAME)}>
        <section aria-label="Selesai hari ini" className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-hairline px-5 max-lg:hidden">
            <span className="flex items-center gap-2 text-body font-title text-fg">
              Selesai hari ini
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-pill bg-surface-success px-2 text-hint font-ctl text-success tabular-nums">{today.length}</span>
            </span>
            <button type="button" onClick={onHistory} className={LINK}>Riwayat <ArrowRight aria-hidden="true" className="size-4 shrink-0" /></button>
          </div>
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-y border-hairline text-caption text-muted tabular-nums lg:hidden">
            <span>Selesai hari ini <span className="font-title text-fg">{today.length}</span></span>
            <span>Rata-rata pulih <span className="font-title text-fg">{avgText}</span></span>
          </div>
          <div className="lg:min-h-0 lg:flex-1 nm-toast-pad lg:overflow-y-auto">
            {today.length === 0 ? (
              <p className="px-5 py-6 text-secondary text-muted max-lg:px-0">Belum ada alarm yang selesai hari ini.</p>
            ) : (
              <ul className="flex flex-col">
                {today.map((a) => {
                  const p = placeOf(a.device)
                  return (
                    <li key={a.id} className="border-b border-hairline">
                      <a
                        href={`/alarm/${a.id}?tab=riwayat`}
                        onClick={(e) => onLinkClick(e)}
                        className="grid gap-x-3 py-3 pr-5 pl-5 hover:bg-background-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent max-lg:px-0"
                        style={{ gridTemplateColumns: '1rem minmax(0,1fr) auto' }}
                      >
                        <span className="flex h-5 items-center text-success"><CheckCircle2 aria-label="Selesai" className="size-4 shrink-0" /></span>
                        <span className="min-w-0 text-body font-title text-fg wrap-anywhere">{alarmTitle(a)}</span>
                        <span className="flex h-5 items-center text-hint text-text-tertiary tabular-nums">{time(a.resolved_at ?? a.opened)}</span>
                        <span className="col-start-2 col-end-4 min-w-0 text-caption text-muted wrap-anywhere">
                          {[p.place || alarmKindLabel(a.kind), a.note, `lama ${shortDur((a.resolved_at ?? now) - a.opened)}`].filter(Boolean).join(' · ')}
                        </span>
                      </a>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-t border-hairline px-5 text-caption text-muted tabular-nums max-lg:hidden">
            <span>Rata-rata pulih 7 hari</span>
            <span className="font-title text-fg">{avgText}</span>
          </div>
        </section>
      </Card>
    </div>
  )
}

export default function Alarms({ id }: { id?: string }) {
  const active = useAlarms((s) => s.active)
  const ok = useAlarms((s) => s.ok)
  const now = useAlarms((s) => s.at)
  const windows = useAlarms((s) => s.windows)
  const deviceCount = useDataStore((s) => s.data?.devices.features.length ?? 0)
  const buildings = useDataStore((s) => s.data?.buildings)
  const edit = canEdit(useMe((s) => s.role))
  const search = useRoute((s) => s.search)
  const wide = useWide()
  const placeOf = useDevicePlaces()
  const searchRef = useRef<HTMLInputElement>(null)

  const [tab, setTab] = useQueryState<AlarmTab>('tab', 'aktif', TABS)
  const [statusFilter, setStatusFilter] = useQueryState<TriageFilter>('status', 'semua', TRIAGE_FILTERS)
  const [level, setLevel] = useQueryState<LevelFilter>('level', 'semua', LEVEL_FILTERS)
  const [gedung, setGedung] = useQueryState<string>('gedung', '')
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

  // "/" memfokuskan kolom cari (bukan saat mengetik di isian lain)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (!searchRef.current || searchRef.current.offsetParent === null) return
      e.preventDefault()
      searchRef.current.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const activeMaintWindows = useMemo(() => windows.filter((w) => w.start <= now && w.end > now), [windows, now])

  // F6: satu partisi hitungan; terbuka + ditangani + terdampak + diredam = semua (filter status di kepala daftar)
  const counts = useMemo(() => alarmCounts(active), [active])

  // Hitungan tingkat dan judul: alarm penyebab saja (anak Terputus digabung ke induknya)
  const base = tab === 'riwayat' ? done : active
  const baseIds = useMemo(() => new Set(base.map((a) => a.id)), [base])
  const activeIds = useMemo(() => new Set(active.map((a) => a.id)), [active])
  const activeRoots = useMemo(() => active.filter((a) => isRoot(a, activeIds)), [active, activeIds])
  const critCount = activeRoots.filter((a) => levelOf(a) === 'kritis').length
  const levelCount = (l: AlarmLevel) => base.filter((a) => isRoot(a, baseIds) && levelOf(a) === l).length

  const query = q.trim().toLowerCase()
  const textOf = (a: Alarm) => {
    const p = placeOf(a.device)
    return `${alarmTitle(a)} ${a.device} ${a.note ?? ''} ${a.ack_by ?? ''} #${a.id} ${p.device?.ip ?? ''} ${p.place}`.toLowerCase()
  }
  const facets = (a: Alarm) => (level === 'semua' || levelOf(a) === level) && (!gedung || placeOf(a.device).buildingId === gedung) && (!query || textOf(a).includes(query))
  const filteredActive = filterTree(active, (a) => matchesTriage(a, statusFilter) && facets(a), !!query)
  const filteredDone = filterTree(done, facets, !!query)
  const shownRoots = (list: readonly Alarm[]) => { const ids = new Set(list.map((a) => a.id)); return list.filter((a) => isRoot(a, ids)).length }
  const filtering = statusFilter !== 'semua' || level !== 'semua' || !!gedung || !!query
  const resetFilters = () => { setStatusFilter('semua'); setLevel('semua'); setGedung(''); setQ('') }

  // Seleksi hidup di URL (/alarm/:id). Id bukan angka dianggap tidak ada (-1).
  const selectedId = id === undefined ? null : /^\d+$/.test(id) ? Number(id) : -1
  const all = useMemo(() => {
    const seen = new Set(active.map((a) => a.id))
    return [...active, ...done.filter((a) => !seen.has(a.id))]
  }, [active, done])
  const inActive = selectedId !== null && active.some((a) => a.id === selectedId)
  const inDone = selectedId !== null && done.some((a) => a.id === selectedId)
  const loaded = initTried && !doneLoading
  const activeLoading = !initTried && now === 0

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
    ['open', 'Terbuka', counts.terbuka],
    ['ack', 'Ditangani', counts.ditangani],
    ['suppressed', 'Diredam', counts.diredam],
  ] as const
  const triageWord = triageOptions.find(([v]) => v === statusFilter)?.[1] ?? 'Semua'

  // Filter status: di kepala kartu daftar (desktop); HP tanpa kepala kartu (mockup), jadi ikon yang sama di ujung baris chip
  const statusMenu = (
    <DropdownMenu
      alignment="end"
      button={{ size: 'sm', variant: 'ghost', label: `Filter status alarm: ${triageWord}` }}
      // Pemicu ikon saja (nama = aria-label); teks sr-only di dalam tombol terbaca sebagai teks terpotong oleh cek mobileFit
      trigger={<IconButton size="sm" variant="ghost" label={`Filter status alarm: ${triageWord}`} icon={<SlidersHorizontal aria-hidden="true" className="size-4 shrink-0" />} />}
      items={triageOptions.map(([v, word, n]) => ({
        id: v,
        label: word,
        onClick: () => setStatusFilter(v),
        endContent: (
          <span className="flex items-center gap-2 text-hint text-muted tabular-nums">
            {n}
            <Check aria-hidden="true" className={cn('size-4 shrink-0 text-accent', v !== statusFilter && 'invisible')} />
          </span>
        ),
      }))}
    />
  )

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

  const { today, avg } = recoveryStats(done, now)
  const buildingName = buildings?.find((b) => b.id === gedung)?.name.trim()
  const listEmpty = (
    <EmptyState
      isCompact
      icon={tab === 'riwayat' && done.length === 0 ? <EmptyFigure name="Loupe" label="Loupe: riwayat alarm masih kosong" /> : <EmptyFigure name="Sieve" label="Sieve: filter tanpa hasil" />}
      title={tab === 'riwayat' && done.length === 0 ? 'Belum ada riwayat' : 'Tidak ada alarm yang cocok'}
      description={tab === 'riwayat' && done.length === 0 ? 'Alarm yang sudah selesai akan tercatat di sini.' : 'Coba ubah filter tingkat, gedung, status, atau kata kunci pencarian.'}
      actions={filtering ? <Button size="md" label="Reset filter" variant="secondary" onClick={resetFilters} /> : undefined}
    />
  )

  const calm = tab === 'aktif' && !activeLoading && ok && active.length === 0 && selectedId === null
  const subtitle = activeLoading
    ? <span role="status" aria-label="Memuat hitungan alarm"><Skeleton width={200} height={16} /></span>
    : activeRoots.length === 0
      ? <>Tidak ada alarm aktif{now ? <> · dicek {time(now)}<span className="phone:hidden">{zone()}</span></> : null}</>
      : <>{activeRoots.length} aktif · {critCount} kritis<span className="phone:hidden"> · alarm turunan digabung ke penyebabnya</span></>

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Alarm', href: selectedId !== null ? `/alarm${search}` : undefined }, ...(selectedId !== null ? [{ label: `Alarm #${selectedId}` }] : [])]} bleed="split">
      {/* Talang dan lebar seragam dengan halaman lain: luar maks 1520 (isi 1440 + padding 40/sisi) */}
      <div className="mx-auto flex w-full max-w-380 min-h-0 flex-col px-split pt-1 pb-12 sm:pt-4 lg:h-full lg:px-10 lg:pt-8 lg:pb-6">
        {/* Kepala dan bilah alat; layar sempit dengan detail terbuka: seluruh tinggi untuk detail */}
        <div className={cn('flex shrink-0 flex-col', selectedId !== null && 'max-lg:hidden')}>
          <PageHeader
            title="Alarm"
            subtitle={subtitle}
            actions={<Button size="md" variant="secondary" label="Jadwal pemeliharaan" icon={<Calendar aria-hidden="true" className="size-4 shrink-0" />} onClick={() => onTab('maintenance')} className="phone:hidden" />}
          />

          {tab === 'aktif' && activeMaintWindows.length > 0 && (
            <Notice
              className="mt-4"
              status="warning"
              title="Jendela pemeliharaan aktif"
              description={`${activeMaintWindows.map((w) => `${w.title} (s.d. ${FMT(w.end)})`).join(', ')}${counts.diredam > 0 ? `, ${counts.diredam} alarm diredam` : ''}`}
              action={<Button size="sm" label="Kelola jendela" variant="secondary" onClick={() => onTab('maintenance')} />}
            />
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-5">
            {/* Mockup: segmen 40 dengan hitungan di ketiga segmen (desktop); HP segmen 32, hitungan hanya di Aktif supaya muat 320 px.
                Layar sentuh tetap 44 lewat primitif. */}
            <SegmentedControl label="Tampilan alarm" size={wide ? 'md' : 'sm'} value={tab} onChange={(v) => onTab(v as AlarmTab)} className="tabular-nums">
              {/* Hitungan 400 tersier di kanan label (prop count primitif), bukan bagian label medium */}
              <SegmentedControlItem value="aktif" label="Aktif" count={activeLoading ? undefined : activeRoots.length} aria-label={TAB_LABEL.aktif} />
              <SegmentedControlItem value="riwayat" label="Riwayat" count={doneLoading || !wide ? undefined : shownRoots(done)} aria-label={TAB_LABEL.riwayat} />
              <SegmentedControlItem value="maintenance" label={TAB_LABEL.maintenance} count={wide ? windows.length : undefined} aria-label={TAB_LABEL.maintenance} />
            </SegmentedControl>
            {tab !== 'maintenance' && (
              // Mockup HP kosong: tanpa baris chip (tidak ada yang disaring); desktop kosong tetap menampilkan chip 0
              <div role="group" aria-label="Filter alarm" className={cn('flex flex-wrap items-center gap-2 phone:basis-full lg:ml-4', calm && 'phone:hidden')}>
                {LEVELS.map((l) => (
                  <LevelChip key={l} level={l} count={levelCount(l)} pressed={level === l} onPressedChange={(on) => setLevel(on ? l : 'semua')} />
                ))}
                <DropdownMenu
                  hasChevron
                  button={{ size: 'sm', variant: 'secondary', label: buildingName ? `Gedung: ${buildingName}` : 'Filter gedung', children: buildingName ?? 'Gedung' }}
                  items={[
                    { id: '', label: 'Semua gedung', endContent: !gedung ? <Check aria-hidden="true" className="size-4 shrink-0 text-accent" /> : undefined, onClick: () => setGedung('') },
                    { type: 'divider' },
                    ...(buildings ?? []).map((b) => ({ id: b.id, label: b.name.trim() || b.id, endContent: gedung === b.id ? <Check aria-hidden="true" className="size-4 shrink-0 text-accent" /> : undefined, onClick: () => setGedung(b.id) })),
                  ]}
                />
                {tab === 'aktif' && <span className="lg:hidden">{statusMenu}</span>}
              </div>
            )}
            {tab !== 'maintenance' && (
              <>
                <span className="flex-1 max-lg:hidden" />
                <TextInput
                  ref={searchRef}
                  size="md"
                  type="search"
                  label={tab === 'riwayat' ? 'Cari riwayat alarm' : 'Cari alarm'}
                  isLabelHidden
                  startIcon={<Search aria-hidden="true" size={16} />}
                  hasClear
                  shortcut="/"
                  aria-keyshortcuts="/"
                  value={q}
                  onChange={(v) => setQ(v)}
                  placeholder="Cari perangkat, gedung, nomor"
                  className={cn('w-full lg:w-75', !q && 'phone:hidden')}
                />
              </>
            )}
          </div>
        </div>

        <section aria-label={TAB_LABEL[tab]} className="mt-4 min-h-0 flex-1">
          {tab === 'aktif' && (calm ? (
            <CalmView done={done} now={now} deviceCount={deviceCount} onHistory={() => onTab('riwayat')} />
          ) : (
            <AlarmSplit
              {...split}
              rows={filteredActive}
              sortByLevel
              listKey={`${statusFilter}|${level}|${gedung}`}
              scrollKey={`${statusFilter}|${level}|${gedung}|${q}`}
              listHeader={
                <>
                  <span className="min-w-0 truncate tabular-nums">
                    <span className="font-title text-fg">{filtering ? `${shownRoots(filteredActive)} dari ${activeRoots.length}` : `${activeRoots.length} aktif`}</span>
                    {statusFilter !== 'semua' ? ` · ${triageWord}` : ' · urut menurut urgensi'}
                  </span>
                  {statusMenu}
                </>
              }
              listFooter={
                <>
                  <span>Selesai hari ini <span className="font-title text-fg">{doneLoading ? '…' : today.length}</span></span>
                  <span>Rata-rata pulih <span className="font-title text-fg">{doneLoading ? '…' : avg === null ? 'belum ada' : dur(avg)}</span></span>
                </>
              }
              listState={
                activeLoading ? (
                  <ListSkeleton label="Memuat daftar alarm aktif…" />
                ) : !ok && now === 0 ? (
                  <DataState label="alarm aktif" loading={false} error="Server tidak merespons permintaan /api/alarms" onRetry={() => void refreshAlarms()} className="mx-5 my-3 max-lg:mx-0" skeleton={null} />
                ) : null
              }
              empty={listEmpty}
            />
          ))}

          {tab === 'riwayat' && (
            <AlarmSplit
              {...split}
              rows={filteredDone}
              listKey={`${level}|${gedung}`}
              scrollKey={`${level}|${gedung}|${q}`}
              listHeader={
                <span className="min-w-0 truncate tabular-nums">
                  <span className="font-title text-fg">{filtering ? `${shownRoots(filteredDone)} dari ${shownRoots(done)}` : `${shownRoots(done)} selesai`}</span> · 100 terakhir
                </span>
              }
              listState={
                // Satu pola galat/batas waktu (DataState): kerangka tidak menunggu tanpa akhir
                doneLoading || doneError ? (
                  <DataState label="riwayat alarm" loading={doneLoading} error={doneError} onRetry={() => void loadDone()} className="mx-5 my-3 max-lg:mx-0" skeleton={<ListSkeleton label="Memuat riwayat alarm…" />} />
                ) : null
              }
              empty={listEmpty}
            />
          )}

          {tab === 'maintenance' && (
            <div className="lg:h-full nm-toast-pad lg:overflow-y-auto">
              <div className="w-full max-w-360"><MaintenanceTab edit={edit} now={now} /></div>
            </div>
          )}
        </section>
      </div>
    </Shell>
  )
}
