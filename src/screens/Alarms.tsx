// Alarm dan Riwayat: daftar + detail (AlarmSplit, /alarm/:id).
// Bilah alat: segmen tampilan, filter tingkat (Kritis/Peringatan), gedung, dan cari; filter status ada di kepala daftar. Semua di URL.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchAlarms, refreshAlarms, useAlarms, type Alarm } from '../alarms'
import { useDataStore } from '../dataStore'
import { canEdit, useMe } from '../collab'
import { navigate, onLinkClick, useQueryState, useRoute, writeQueryParam } from '../router'
import { ArrowRight, Check, CheckCircle2, MapPin, Search, SlidersHorizontal } from '../icons'
import Shell from '../shell/Shell'
import { PageHeader } from '../components/PageHeader'
import { ListSkeleton } from '../components/SplitPane'
import { DataState } from '../components/DataState'
import { AlarmSplit } from './AlarmSplit'
import { alarmCounts, matchesTriage, type TriageFilter } from '../alarmCounts'
import { EmptyFigure } from '../components/EmptyFigure'
import { alarmKindLabel } from '../labels'
import { time } from '../format'
import { Button, Card, DropdownMenu, EmptyState, IconButton, SegmentedControl, SegmentedControlItem, Skeleton, TextInput } from '../ui'
import { cn } from '../ui/cn'
import { FRAME, LEVELS, LINK, alarmTitle, dur, levelOf, recoveryStats, shortDur, useDevicePlaces, zone, type AlarmLevel } from './alarmFormat'
import { LevelChip } from './alarmParts'
import { useWide } from '../splitNav'

type AlarmTab = 'aktif' | 'riwayat'

const TABS: readonly AlarmTab[] = ['aktif', 'riwayat']
const TRIAGE_FILTERS: readonly TriageFilter[] = ['semua', 'open', 'ack']
const TAB_LABEL: Record<AlarmTab, string> = { aktif: 'Aktif', riwayat: 'Riwayat' }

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
        <span className="flex size-12 items-center justify-center rounded-full bg-status-ok-surface text-status-ok">
          <CheckCircle2 aria-hidden="true" className="size-6 shrink-0" />
        </span>
        <h2 className="mt-4 text-heading font-emphasis text-fg">Tidak ada alarm aktif</h2>
        <p className="mt-1 max-w-96 text-body text-fg-muted">
          {deviceCount > 0 ? `Semua ${deviceCount} perangkat membalas ping. ` : ''}Alarm baru akan muncul di sini dan di lonceng.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button size="md" variant="secondary" label="Lihat riwayat" onClick={onHistory} />
          <Button size="md" variant="secondary" label="Buka digital twin" icon={<MapPin aria-hidden="true" className="size-4 shrink-0" />} onClick={() => navigate('/digital-twin')} className="phone:hidden" />
        </div>
      </Card>
      <Card padding={0} className={cn('flex min-h-0 flex-col lg:w-100 lg:flex-none', FRAME)}>
        <section aria-label="Selesai hari ini" className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-line px-5 max-lg:hidden">
            <span className="flex items-center gap-2 text-body font-emphasis text-fg">
              Selesai hari ini
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-pill bg-status-ok-surface px-2 text-caption font-emphasis text-status-ok tabular-nums">{today.length}</span>
            </span>
            <button type="button" onClick={onHistory} className={LINK}>Riwayat <ArrowRight aria-hidden="true" className="size-4 shrink-0" /></button>
          </div>
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-y border-line text-caption text-fg-muted tabular-nums lg:hidden">
            <span>Selesai hari ini <span className="font-emphasis text-fg">{today.length}</span></span>
            <span>Rata-rata pulih <span className="font-emphasis text-fg">{avgText}</span></span>
          </div>
          <div className="lg:min-h-0 lg:flex-1 nm-toast-pad lg:overflow-y-auto">
            {today.length === 0 ? (
              <p className="px-5 py-6 text-body text-fg-muted max-lg:px-0">Belum ada alarm yang selesai hari ini.</p>
            ) : (
              <ul className="flex flex-col">
                {today.map((a) => {
                  const p = placeOf(a.device)
                  return (
                    <li key={a.id} className="border-b border-line">
                      <a
                        href={`/alarm/${a.id}?tab=riwayat`}
                        onClick={(e) => onLinkClick(e)}
                        className="grid gap-x-3 py-3 pr-5 pl-5 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive max-lg:px-0"
                        style={{ gridTemplateColumns: '1rem minmax(0,1fr) auto' }}
                      >
                        <span className="flex h-5 items-center text-status-ok"><CheckCircle2 aria-label="Selesai" className="size-4 shrink-0" /></span>
                        <span className="min-w-0 text-body font-emphasis text-fg wrap-anywhere">{alarmTitle(a)}</span>
                        <span className="flex h-5 items-center text-caption text-fg-subtle tabular-nums">{time(a.resolved_at ?? a.opened)}</span>
                        <span className="col-start-2 col-end-4 min-w-0 text-caption text-fg-muted wrap-anywhere">
                          {[p.place || alarmKindLabel(a.kind), `lama ${shortDur((a.resolved_at ?? now) - a.opened)}`].filter(Boolean).join(', ')}
                        </span>
                      </a>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-t border-line px-5 text-caption text-fg-muted tabular-nums max-lg:hidden">
            <span>Rata-rata pulih 7 hari</span>
            <span className="font-emphasis text-fg">{avgText}</span>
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

  // F6: satu partisi hitungan; terbuka + ditangani + terdampak = semua (filter status di kepala daftar)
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
    return `${alarmTitle(a)} ${a.device} ${a.ack_by ?? ''} #${a.id} ${p.device?.ip ?? ''} ${p.place}`.toLowerCase()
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
          <span className="flex items-center gap-2 text-caption text-fg-muted tabular-nums">
            {n}
            <Check aria-hidden="true" className={cn('size-4 shrink-0 text-interactive', v !== statusFilter && 'invisible')} />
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
      ? <>Tidak ada alarm aktif{now ? <>, dicek {time(now)}<span className="phone:hidden">{zone()}</span></> : null}</>
      : <>{activeRoots.length} aktif, {critCount} kritis<span className="phone:hidden">, alarm turunan digabung ke penyebabnya</span></>

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Alarm', href: selectedId !== null ? `/alarm${search}` : undefined }, ...(selectedId !== null ? [{ label: `Alarm #${selectedId}` }] : [])]} bleed="split">
      {/* Talang dan lebar seragam dengan halaman lain: luar maks 1520 (isi 1440 + padding 40/sisi) */}
      <div className="mx-auto flex w-full max-w-380 min-h-0 flex-col px-split pt-1 pb-12 sm:pt-4 lg:h-full lg:px-10 lg:pt-8 lg:pb-6">
        {/* Kepala dan bilah alat; layar sempit dengan detail terbuka: seluruh tinggi untuk detail */}
        <div className={cn('flex shrink-0 flex-col', selectedId !== null && 'max-lg:hidden')}>
          <PageHeader title="Alarm" subtitle={subtitle} />

          <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-5">
            <SegmentedControl label="Tampilan alarm" size={wide ? 'md' : 'sm'} value={tab} onChange={(v) => onTab(v as AlarmTab)} className="tabular-nums">
              <SegmentedControlItem value="aktif" label="Aktif" count={activeLoading ? undefined : activeRoots.length} aria-label={TAB_LABEL.aktif} />
              <SegmentedControlItem value="riwayat" label="Riwayat" count={doneLoading || !wide ? undefined : shownRoots(done)} aria-label={TAB_LABEL.riwayat} />
            </SegmentedControl>
            <div role="group" aria-label="Filter alarm" className={cn('flex flex-wrap items-center gap-2 phone:basis-full lg:ml-4', calm && 'phone:hidden')}>
              {LEVELS.map((l) => (
                <LevelChip key={l} level={l} count={levelCount(l)} pressed={level === l} onPressedChange={(on) => setLevel(on ? l : 'semua')} />
              ))}
              <DropdownMenu
                hasChevron
                button={{ size: 'sm', variant: 'secondary', label: buildingName ? `Gedung: ${buildingName}` : 'Filter gedung', children: buildingName ?? 'Gedung' }}
                items={[
                  { id: '', label: 'Semua gedung', endContent: !gedung ? <Check aria-hidden="true" className="size-4 shrink-0 text-interactive" /> : undefined, onClick: () => setGedung('') },
                  { type: 'divider' },
                  ...(buildings ?? []).map((b) => ({ id: b.id, label: b.name.trim() || b.id, endContent: gedung === b.id ? <Check aria-hidden="true" className="size-4 shrink-0 text-interactive" /> : undefined, onClick: () => setGedung(b.id) })),
                ]}
              />
              {tab === 'aktif' && <span className="lg:hidden">{statusMenu}</span>}
            </div>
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
                    <span className="font-emphasis text-fg">{filtering ? `${shownRoots(filteredActive)} dari ${activeRoots.length}` : `${activeRoots.length} aktif`}</span>
                    {statusFilter !== 'semua' ? `, ${triageWord}` : ', urut menurut urgensi'}
                  </span>
                  {statusMenu}
                </>
              }
              listFooter={
                <>
                  <span>Selesai hari ini <span className="font-emphasis text-fg">{doneLoading ? '…' : today.length}</span></span>
                  <span>Rata-rata pulih <span className="font-emphasis text-fg">{doneLoading ? '…' : avg === null ? 'belum ada' : dur(avg)}</span></span>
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
                  <span className="font-emphasis text-fg">{filtering ? `${shownRoots(filteredDone)} dari ${shownRoots(done)}` : `${shownRoots(done)} selesai`}</span>, 100 terakhir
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
        </section>
      </div>
    </Shell>
  )
}
