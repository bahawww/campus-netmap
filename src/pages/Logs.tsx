// Log E: syslog perangkat + naik/turun, aktivitas pengguna (audit), dan perubahan peta. Filter berupa chip, detail di panel kanan.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Popover } from '@astryxdesign/core/Popover'
import { Banner } from '@astryxdesign/core/Banner'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { TextInput } from '@astryxdesign/core/TextInput'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { colorVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import Shell from '../shell/Shell'
import { PageHeader } from '../components/PageHeader'
import { usePhone } from '../shell/phone'
import { FacetList } from '../components/FacetList'
import { DataState } from '../components/DataState'
import { ListSkeleton } from '../components/SplitPane'
import { useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { authed } from '../live'
import { devicePath, navigate, useQueryState } from '../router'
import { c, mq, net, r as rad } from '../styles/app.stylex'
import { fw, t as ty } from '../styles/ui'
import { EmptyFigure } from '../components/EmptyFigure'
import { ChevronDown, Download, Play, Search, X } from '../icons'
import { auditAction } from '../auditLabels'

type Level = 'error' | 'warning' | 'info'
interface Row { id: string; t: number; device: string | null; host: string; ip: string; level: Level; program: string; message: string; alarm: number | null }
interface Bucket { error: number; warning: number; info: number }
interface Data { rows: Row[]; total: number; buckets: Bucket[]; receiver: boolean; syslog: boolean }
interface Audit { seq: number; t: number; user: string | null; action: string; target: string | null; detail: string | null }

const LEVEL_LABEL: Record<Level, string> = { error: 'Galat', warning: 'Peringatan', info: 'Info' }
const LEVEL_DOT: Record<Level, 'error' | 'warning' | 'neutral'> = { error: 'error', warning: 'warning', info: 'neutral' }
const RANGES = [{ id: '15m', label: '15 menit terakhir', ms: 900_000 }, { id: '1j', label: '1 jam terakhir', ms: 3_600_000 }, { id: '24j', label: '24 jam terakhir', ms: 86_400_000 }, { id: '7h', label: '7 hari terakhir', ms: 7 * 86_400_000 }]
type Tab = 'perangkat' | 'aktivitas' | 'peta'

const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
const day = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' })
const hm = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
// withDate: rentang melewati tengah malam, jadi tiap baris memuat tanggal supaya dua "12.31.51" tidak tertukar
const when = (t: number, withDate = false) => (!withDate && new Date(t).toDateString() === new Date().toDateString() ? clock.format(t) : `${day.format(t)}, ${clock.format(t)}`)

// Awalan = + - @ dijalankan sebagai rumus oleh spreadsheet: diberi tanda kutip dulu
const cell = (v: unknown) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` }
export const toCsv = (head: string[], rows: unknown[][]) => [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')
function download(name: string, text: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

// `url` null = sumber ini sedang tidak ditampilkan
function useLoad<T>(url: (() => string) | null, live: boolean, source = '') {
  const [state, set] = useState<{ data: T | null; error: boolean; source: string; url: (() => string) | null }>({ data: null, error: false, source, url })
  const [attempt, setAttempt] = useState(0) // Coba lagi: muat ulang dengan saringan yang sama
  useEffect(() => {
    if (!url) return
    let off = false
    const load = async () => {
      try {
        const r = authed(await fetch(url()))
        if (!r.ok) throw new Error(String(r.status))
        const data = (await r.json()) as T
        if (!off) set({ data, error: false, source, url })
      } catch { if (!off) set((s) => ({ data: s.url === url ? s.data : null, error: true, source, url })) } // saringan baru gagal: baris lama dibuang
    }
    void load()
    const timer = live ? setInterval(() => { if (!document.hidden) void load() }, 5000) : undefined
    return () => { off = true; clearInterval(timer) }
  }, [url, live, attempt]) // eslint-disable-line react-hooks/exhaustive-deps
  const retry = () => setAttempt((n) => n + 1)
  if (state.source !== source) return { data: null, error: false, stale: true, retry } // baris sumber lain tidak ditampilkan atau diekspor
  return { ...state, error: state.url === url && state.error, stale: state.url !== url, retry } // saringan belum terjawab: boleh tampil, tidak boleh diekspor
}

// Sumbu tanpa detik (jam.menit, plus tanggal bila bukan hari ini): tiga tanda, kiri-tengah-kanan
// Tanggal ditulis bila hari berganti dari tik sebelumnya (tik pertama: bila bukan hari ini)
const tick = (t: number, prev?: number) => (new Date(t).toDateString() === new Date(prev ?? Date.now()).toDateString() ? hm.format(t) : `${day.format(t)} ${hm.format(t)}`)

function Histogram({ buckets, total, from, to }: { buckets: Bucket[]; total: number; from: number; to: number }) {
  const max = Math.max(1, ...buckets.map((b) => b.error + b.warning + b.info))
  return (
    <figure {...stylex.props(s.histo)} aria-label={`${total} log dari ${when(from)} sampai ${when(to)}`}>
      <figcaption {...stylex.props(s.histoCap, ty.caption)}>
        <span><strong {...stylex.props(s.num, fw.title)}>{total}</strong> log</span>
        <span {...stylex.props(s.legend)} aria-hidden="true">
          {(['error', 'warning', 'info'] as const).map((l) => <span key={l} {...stylex.props(s.legendItem)}><span {...stylex.props(s.level, s[l])} />{LEVEL_LABEL[l]}</span>)}
        </span>
      </figcaption>
      <div {...stylex.props(s.bars)} aria-hidden="true">
        {buckets.map((b, i) => (
          <span key={i} {...stylex.props(s.bar)} title={`${b.error} error, ${b.warning} peringatan, ${b.info} info`}>
            {/* Ember berisi tetap terlihat: minimal 3px walau jauh di bawah puncak */}
            {(['info', 'warning', 'error'] as const).map((l) => b[l] > 0 && <span key={l} {...stylex.props(s[l], s.seg)} style={{ height: `max(3px, ${(b[l] / max) * 100}%)` }} />)}
          </span>
        ))}
      </div>
      <div {...stylex.props(s.axis, ty.caption)} aria-hidden="true"><span>{tick(from)}</span><span>{tick((from + to) / 2, from)}</span><span>{tick(to, (from + to) / 2)}</span></div>
    </figure>
  )
}

// inline: di bawah barisnya sendiri (ponsel); judul dan pesan sudah tampil di baris, jadi tidak diulang
function Detail({ row, building, onAround, onClose, inline }: { row: Row; building: string; onAround: () => void; onClose?: () => void; inline?: boolean }) {
  const sub = (
    <span {...stylex.props(s.detailSub, ty.caption)}>
      <StatusDot variant={LEVEL_DOT[row.level]} label={LEVEL_LABEL[row.level]} />{LEVEL_LABEL[row.level]} · {new Date(row.t).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'medium' })}
    </span>
  )
  return (
    <div {...stylex.props(s.detail)}>
      <div {...stylex.props(s.detailHead)}>
        {inline ? sub : <PageHeader as="h2" size="detail" density="compact" title={row.host || 'Tanpa nama'} subtitle={sub} />}
        {onClose && <Button size="md" variant="ghost" label="Tutup detail" isIconOnly icon={<X aria-hidden="true" size={16} />} onClick={onClose} />}
      </div>
      {!inline && <p {...stylex.props(s.full, ty.body)}>{row.message}</p>}
      <MetadataList label={{ position: 'start', width: '6rem' }}>
        <MetadataListItem label="IP"><span {...stylex.props(s.mono)}>{row.ip || '-'}</span></MetadataListItem>
        <MetadataListItem label="Gedung">{building || '-'}</MetadataListItem>
        <MetadataListItem label="Program">{row.program || '-'}</MetadataListItem>
      </MetadataList>
      <div {...stylex.props(s.detailActions)}>
        {row.alarm !== null && <Button variant="primary" size="md" label={`Buka alarm #${row.alarm}`} onClick={() => navigate(`/alarm/${row.alarm}`)} />}
        {row.device && <Button variant="secondary" size="md" label="Buka perangkat" onClick={() => navigate(devicePath(row.device!))} />}
        <Button variant="secondary" size="md" label="Lihat 5 menit di sekitarnya" onClick={onAround} />
      </div>
    </div>
  )
}

export default function Logs() {
  const phone = usePhone()
  const ctl = 'md' // satu tinggi kontrol untuk seluruh bilah saringan; pointer kasar dinaikkan ke 44px oleh token
  const listRef = useRef<HTMLUListElement>(null)
  const admin = useMe((st) => st.role) === 'admin'
  const [tabParam, setTab] = useQueryState<Tab>('tab', 'perangkat', ['perangkat', 'aktivitas', 'peta'])
  const tab = admin ? tabParam : 'perangkat'
  const [level, setLevel] = useQueryState<string>('tingkat', '')
  const [building, setBuilding] = useQueryState<string>('gedung', '')
  const [text, setText] = useQueryState<string>('q', '')
  const [range, setRange] = useQueryState<string>('rentang', '1j')
  const [at, setAt] = useQueryState<string>('sekitar', '') // jendela 5 menit di sekitar satu baris
  const [live, setLive] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const data = useDataStore((st) => st.data)
  const buildings = data?.buildings ?? []
  const levels = level.split(',').filter(Boolean) as Level[]
  const span = RANGES.find((r) => r.id === range) ?? RANGES[1]

  // Alamat dibangun saat diambil supaya jendela "terakhir" ikut bergeser selama mode Live; identitas fungsi = kunci filter
  const logUrl = useMemo(() => () => {
    const q = new URLSearchParams()
    const to = at ? Number(at) + 150_000 : Date.now()
    q.set('to', String(to)); q.set('from', String(at ? Number(at) - 150_000 : to - span.ms))
    if (level) q.set('level', level)
    if (building) q.set('building', building)
    if (text) q.set('q', text)
    return `/api/logs?${q}`
  }, [at, span.ms, level, building, text])
  // Rentang dan tab disaring di server: 500 baris terbaru dari semua aksi bisa menutupi yang dicari
  const auditUrl = useMemo(() => () => {
    const to = at ? Number(at) + 150_000 : Date.now()
    return `/api/audit?limit=500&from=${at ? Number(at) - 150_000 : to - span.ms}&to=${to}&map=${tab === 'peta' ? 1 : 0}`
  }, [at, span.ms, tab])
  const dev = useLoad<Data>(tab === 'perangkat' ? logUrl : null, live && !at)
  const aud = useLoad<Audit[]>(tab !== 'perangkat' ? auditUrl : null, live, tab)

  const rows = dev.data?.rows ?? []
  const to = at ? Number(at) + 150_000 : Date.now()
  const from = at ? Number(at) - 150_000 : to - span.ms
  const picked = rows.find((r) => r.id === selected) ?? null
  const buildingOf = (id: string | null) => buildings.find((b) => b.id === data?.devices.features.find((f) => f.properties.id === id)?.properties.building)?.name ?? ''
  const needle = text.toLowerCase()
  const auditRows = (aud.data ?? []).filter((a) => (!needle || `${a.user} ${a.action} ${auditAction(a.action)} ${a.target} ${a.detail}`.toLowerCase().includes(needle)))

  const sameDay = new Date(from).toDateString() === new Date(to).toDateString()
  // Tutup detail samping: fokus kembali ke baris asalnya
  const closeDetail = () => {
    const id = selected
    setSelected(null)
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id ?? '')}"]`)?.focus())
  }

  const exportCsv = () => {
    if (tab === 'perangkat') download('log-perangkat.csv', toCsv(['waktu', 'perangkat', 'ip', 'tingkat', 'program', 'pesan', 'alarm'], rows.map((r) => [new Date(r.t).toISOString(), r.host, r.ip, r.level, r.program, r.message, r.alarm])))
    else download(`log-${tab}.csv`, toCsv(['waktu', 'pengguna', 'aksi', 'target', 'rincian'], auditRows.map((a) => [new Date(a.t).toISOString(), a.user, a.action, a.target, a.detail])))
  }
  const around = (r: Row) => { setAt(String(r.t)); setSelected(r.id) }
  const clear = () => { setLevel(''); setBuilding(''); setText(''); setAt('') }
  const filtered = !!(level || building || text || at)
  const error = tab === 'perangkat' ? dev.error : aud.error
  const loading = !error && (tab === 'perangkat' ? !dev.data : !aud.data)
  const kept = !!(tab === 'perangkat' ? dev.data : aud.data)
  const retry = tab === 'perangkat' ? dev.retry : aud.retry
  const liveOn = live && !at
  // Kosong: sarankan langkah berikutnya, bukan kalimat polos
  const widen = RANGES.find((r) => r.ms > span.ms)
  const emptyAction = filtered
    ? <Button size={ctl} variant="secondary" label="Bersihkan saringan" onClick={clear} />
    : widen ? <Button size={ctl} variant="secondary" label={`Perluas ke ${widen.label}`} onClick={() => setRange(widen.id)} /> : undefined

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Log' }]}>
      <div {...stylex.props(s.page)}>
        <PageHeader
          title="Log"
          subtitle="Syslog perangkat dan aktivitas pengguna di satu tempat."
          actions={<>
            <ToggleButton
              className="nm-toggle-pill"
              label={liveOn ? 'Live aktif' : 'Live'}
              size={ctl}
              isPressed={liveOn}
              isDisabled={!!at}
              onPressedChange={setLive}
              icon={liveOn ? <span aria-hidden="true" {...stylex.props(s.liveDot)} /> : <Play aria-hidden="true" size={16} />}
            />
            <Button label="Ekspor" size={ctl} variant="secondary" icon={<Download aria-hidden="true" size={16} />} isDisabled={tab === 'perangkat' ? dev.stale || !rows.length : aud.stale || !auditRows.length} onClick={exportCsv} />
          </>}
        />

        {/* Bagian utama halaman = TabList, sama dengan Alarm, Akses, dan detail perangkat */}
        {admin && (
          <div {...stylex.props(s.tabScroll)}>
            <TabList role="tablist" aria-label="Sumber log" value={tab} onChange={(v) => { setTab(v as Tab); setSelected(null) }} xstyle={s.tabs}>
              <Tab value="perangkat" panelId="log-tabpanel" label={phone ? 'Syslog' : 'Perangkat (syslog)'} />
              <Tab value="aktivitas" panelId="log-tabpanel" label={phone ? 'Aktivitas' : 'Aktivitas pengguna'} />
              <Tab value="peta" panelId="log-tabpanel" label={phone ? 'Peta' : 'Perubahan peta'} />
            </TabList>
          </div>
        )}

        <div role={admin ? 'tabpanel' : undefined} id={admin ? 'log-tabpanel' : undefined} aria-label={admin ? 'Log' : undefined} {...stylex.props(s.panel)}>

        <div {...stylex.props(s.filters)}>
          <div {...stylex.props(s.search)}>
            <TextInput type="search" label="Cari log" isLabelHidden size={ctl} hasClear value={text} onChange={setText} placeholder={tab === 'aktivitas' ? 'Cari pengguna atau aksi' : tab === 'peta' ? 'Cari perubahan atau pengguna' : 'Cari pesan, perangkat, atau IP'} startIcon={<Search aria-hidden="true" size={16} />} />
          </div>
          {/* Ponsel: chip saringan satu baris yang bisa digeser, supaya daftar tidak terdorong jauh ke bawah */}
          <div className="nm-scroll-fade-x" {...stylex.props(s.chips)}>
          {tab === 'perangkat' && (
            <>
              <Popover label="Tingkat" placement="below" alignment="start" width={280} content={<div {...stylex.props(s.pop)}><FacetList label="Tingkat" options={(Object.keys(LEVEL_LABEL) as Level[]).map((l) => ({ value: l, label: LEVEL_LABEL[l] }))} selected={levels} onChange={(v: string[]) => setLevel(v.join(','))} /></div>}>
                <Button size={ctl} variant="secondary" label={levels.length ? `Tingkat: ${levels.map((l) => LEVEL_LABEL[l].toLowerCase()).join(', ')}` : 'Tingkat'} endContent={<ChevronDown aria-hidden="true" size={16} />} />
              </Popover>
              <Popover label="Gedung" placement="below" alignment="start" width={280} content={<div {...stylex.props(s.pop)}><FacetList label="Gedung" options={buildings.map((b) => ({ value: b.id, label: b.name }))} selected={building ? [building] : []} onChange={(v: string[]) => setBuilding(v.at(-1) ?? '')} /></div>}>
                <Button size={ctl} variant="secondary" label={building ? `Gedung: ${buildings.find((b) => b.id === building)?.name ?? building}` : 'Gedung'} endContent={<ChevronDown aria-hidden="true" size={16} />} />
              </Popover>
            </>
          )}
          <span {...stylex.props(s.keep)}>{at
            ? <Button size={ctl} variant="secondary" label={`Sekitar ${when(Number(at))}`} endContent={<X aria-hidden="true" size={16} />} onClick={() => setAt('')} />
            : <DropdownMenu button={{ size: ctl, variant: 'secondary', label: span.label }} hasChevron items={RANGES.map((r) => ({ id: r.id, label: r.label, endContent: r.id === span.id ? <span aria-label="dipakai">✓</span> : undefined, onClick: () => setRange(r.id) }))} />}</span>
          {filtered && <Button size={ctl} variant="ghost" label="Bersihkan" onClick={clear} />}
          </div>
        </div>

        {/* Galat dengan data lama: peringatan di atas daftar; tanpa data: DataState (pesan + Coba lagi) menggantikan daftar */}
        {error && kept && <Banner status="warning" collapsible={false} title="Gagal mengambil log terbaru" description="Data terakhir tetap ditampilkan." />}

        {tab === 'perangkat' ? (
          <>
            {dev.data && dev.data.total > 0 && <Histogram buckets={dev.data.buckets} total={dev.data.total} from={from} to={to} />}
            <div {...stylex.props(s.body)}>
              <div {...stylex.props(s.listWrap)}>
                {loading || (error && !kept) ? <DataState label="log" loading={loading} error={error ? 'Server tidak merespons' : null} onRetry={retry} skeleton={<ListSkeleton label="Memuat log" />} /> : !rows.length ? (
                  <div {...stylex.props(s.emptyBox)}>
                    <EmptyState
                      icon={<EmptyFigure name="Terminal" label="Terminal: tidak ada log" wideOnly />}
                      title={filtered ? 'Tidak ada log yang cocok' : 'Tidak ada log pada rentang ini'}
                      description={dev.data && !dev.data.receiver ? 'Penerima syslog belum aktif. Untuk sementara hanya perangkat mati dan pulih yang tercatat.' : filtered ? 'Ubah tingkat, gedung, atau kata kunci.' : 'Coba rentang waktu yang lebih panjang.'}
                      actions={emptyAction}
                    />
                  </div>
                ) : (
                  <>
                    <div {...stylex.props(s.row, s.colHead, ty.caption)} aria-hidden="true"><span>Waktu</span><span>Perangkat</span><span>Pesan</span><span {...stylex.props(s.alarmHead)}>Alarm</span></div>
                    <ul ref={listRef} {...stylex.props(s.list)} aria-label="Daftar log">
                      {rows.map((r) => {
                        const on = selected === r.id
                        return (
                          <li key={r.id} {...stylex.props(s.item)}>
                            <button
                              type="button"
                              data-row={r.id}
                              aria-expanded={phone ? on : undefined}
                              aria-pressed={phone ? undefined : on}
                              onClick={() => setSelected(on ? null : r.id)}
                              {...stylex.props(s.row, ty.body, s.btn, on && s.rowOn)}
                            >
                              <span {...stylex.props(s.time, ty.caption)}>{when(r.t, !sameDay)}</span>
                              <span {...stylex.props(s.host, fw.title)}><StatusDot variant={LEVEL_DOT[r.level]} label={LEVEL_LABEL[r.level]} />{r.host}</span>
                              <span {...stylex.props(s.msg)}>{r.message}</span>
                              <span {...stylex.props(s.alarm)}>{r.alarm !== null ? `#${r.alarm}` : ''}</span>
                            </button>
                            {/* Ponsel: detail terbuka di bawah barisnya sendiri, tanpa lembar modal */}
                            {phone && on && <div {...stylex.props(s.inline)}><Detail row={r} building={buildingOf(r.device)} onAround={() => around(r)} inline /></div>}
                          </li>
                        )
                      })}
                    </ul>
                  </>
                )}
                {dev.data && dev.data.total > rows.length && <p {...stylex.props(s.note, ty.caption)}>Menampilkan {rows.length} terbaru dari {dev.data.total}. Persempit rentang atau filter untuk melihat sisanya.</p>}
              </div>
              {!phone && picked && (
                <aside {...stylex.props(s.side)} aria-label="Detail log" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); closeDetail() } }}>
                  <Detail row={picked} building={buildingOf(picked.device)} onAround={() => around(picked)} onClose={closeDetail} />
                </aside>
              )}
            </div>
          </>
        ) : (
          <div {...stylex.props(s.listWrap)}>
            {loading || (error && !kept) ? <DataState label="catatan aktivitas" loading={loading} error={error ? 'Server tidak merespons' : null} onRetry={retry} skeleton={<ListSkeleton label="Memuat catatan" />} /> : !auditRows.length ? (
              <div {...stylex.props(s.emptyBox)}>
                <EmptyState
                  icon={<EmptyFigure name="Drawer" label="Drawer: tidak ada catatan" wideOnly />}
                  title="Tidak ada catatan pada rentang ini"
                  description={text ? 'Ubah kata kunci pencarian.' : 'Coba rentang waktu yang lebih panjang.'}
                  actions={emptyAction}
                />
              </div>
            ) : (
              <>
              {aud.data?.length === 500 && <p role="status" {...stylex.props(s.note, ty.caption)}>Hanya 500 catatan terbaru pada rentang ini. Persempit rentang untuk yang lebih lama.</p>}
              <div {...stylex.props(s.row, s.rowAudit, s.colHead, ty.caption)} aria-hidden="true"><span>Waktu</span><span>Pengguna</span><span>Aksi</span></div>
              <ul {...stylex.props(s.list)} aria-label="Daftar aktivitas">
                {auditRows.map((a) => (
                  <li key={a.seq} {...stylex.props(s.item, s.row, ty.body, s.rowAudit)}>
                    <span {...stylex.props(s.time, ty.caption)}>{when(a.t, !sameDay)}</span>
                    <span {...stylex.props(s.host, fw.title)}>{a.user ?? 'tak dikenal'}</span>
                    <span {...stylex.props(s.msg)}>{[auditAction(a.action), a.target, a.detail].filter(Boolean).join(' · ')}</span>
                  </li>
                ))}
              </ul>
              </>
            )}
          </div>
        )}
        </div>
      </div>
    </Shell>
  )
}

const s = stylex.create({
  page: { display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-4'], minWidth: 0 },
  panel: { display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-4'], minWidth: 0 },
  tabScroll: { overflowX: 'auto', scrollbarWidth: 'none' },
  tabs: { width: 'max-content', minWidth: '100%' },
  liveDot: { width: 8, height: 8, borderRadius: rad.pill, backgroundColor: net.up },
  filters: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: spacingVars['--spacing-2'] },
  // Ponsel: satu baris chip yang digeser
  chips: {
    display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-2'], minWidth: 0,
    flexWrap: { default: 'wrap', [mq.phone]: 'nowrap' }, overflowX: { default: null, [mq.phone]: 'auto' },
    flex: { default: '0 1 auto', [mq.phone]: '1 1 100%' },
    // Ponsel: baris chip memanjang sampai tepi layar (seperti iOS), jadi chip terpotong di tepi layar, bukan di tengah gutter
    marginInline: { default: null, [mq.phone]: 'calc(var(--split-x) * -1)' },
    paddingInline: { default: null, [mq.phone]: 'var(--split-x)' }, scrollPaddingInline: { default: null, [mq.phone]: 'var(--split-x)' },
  },
  keep: { display: 'inline-flex', flexShrink: 0 },
  // Daftar faset di popover tidak sampai ke bilah tab bawah ponsel
  pop: { padding: spacingVars['--spacing-2'], maxHeight: { default: '50dvh', [mq.phone]: 'min(50dvh, calc(100dvh - 22rem))' }, overflowY: 'auto' },
  search: { flex: { default: '1 1 240px', [mq.phone]: '1 1 100%' }, maxWidth: { default: 360, [mq.phone]: 'none' } },
  histo: { margin: 0, display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-2'] },
  histoCap: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: spacingVars['--spacing-2'], color: c.muted },
  legend: { display: 'flex', gap: spacingVars['--spacing-3'] },
  legendItem: { display: 'inline-flex', alignItems: 'center', gap: spacingVars['--spacing-2'] },
  num: { color: c.fg, fontVariantNumeric: 'tabular-nums' },
  bars: { display: 'flex', alignItems: 'stretch', gap: 2, height: 72, borderBottomWidth: 'var(--rule-w)', borderBottomStyle: 'solid', borderBottomColor: 'var(--rule-color)' },
  bar: { display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', flex: 1, minWidth: 0 },
  seg: { borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  axis: { display: 'flex', justifyContent: 'space-between', color: c.muted, fontVariantNumeric: 'tabular-nums' },
  error: { backgroundColor: net.down },
  warning: { backgroundColor: net.warn },
  info: { backgroundColor: c.muted },
  body: { display: 'flex', alignItems: 'flex-start', gap: spacingVars['--spacing-4'], minWidth: 0 },
  listWrap: { flex: 1, minWidth: 0, borderWidth: 'var(--rule-w)', borderStyle: 'solid', borderColor: 'var(--rule-color)', borderRadius: rad.card, overflow: 'hidden', backgroundColor: colorVars['--color-background-surface'] },
  list: { margin: 0, padding: 0, listStyle: 'none' },
  // Garis rambut menjorok dari kiri (gaya daftar iOS), baris terakhir tanpa garis
  item: { position: 'relative', '::after': { content: '""', position: 'absolute', left: spacingVars['--spacing-4'], right: 0, bottom: 0, borderBottomWidth: 'var(--rule-w)', borderBottomStyle: 'solid', borderBottomColor: 'var(--rule-color)' } },
  row: {
    display: 'grid', width: '100%', columnGap: spacingVars['--spacing-4'], rowGap: spacingVars['--spacing-1'], alignItems: 'baseline', textAlign: 'left', font: 'inherit', color: c.fg,
    gridTemplateColumns: { default: '96px minmax(96px, 160px) minmax(0, 1fr) 56px', [mq.phone]: 'minmax(0, 1fr) auto' },
    paddingBlock: spacingVars['--spacing-3'], paddingInline: spacingVars['--spacing-4'],
  },
  rowAudit: { gridTemplateColumns: { default: '96px minmax(96px, 160px) minmax(0, 1fr)', [mq.phone]: 'minmax(0, 1fr) auto' } },
  btn: {
    borderWidth: 0, minHeight: 48, cursor: 'pointer', outlineColor: c.accent, outlineOffset: -2,
    // Hover hanya untuk penunjuk yang bisa melayang: di layar sentuh baris yang diketuk tidak tertinggal abu-abu
    backgroundColor: { default: 'transparent', ':hover': { default: null, '@media (hover: hover)': colorVars['--color-background-muted'] } },
    transitionProperty: 'background-color', transitionDuration: 'var(--motion-dur-fast)', transitionTimingFunction: 'var(--motion-ease-out)',
  },
  // Terpilih: isian aksen lembut, sama dengan baris terpilih di Perangkat dan Alarm
  rowOn: { backgroundColor: { default: c.surfaceAccent, ':hover': c.surfaceAccent } },
  colHead: { display: { default: 'grid', [mq.phone]: 'none' }, paddingBlock: spacingVars['--spacing-3'], color: c.muted, borderBottomWidth: 'var(--rule-w)', borderBottomStyle: 'solid', borderBottomColor: 'var(--rule-color)' },
  alarmHead: { textAlign: 'right' },
  time: { color: c.muted, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', order: { default: 0, [mq.phone]: 2 } },
  host: { display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-2'], minWidth: 0, overflowWrap: 'anywhere', order: { default: 0, [mq.phone]: 1 } },
  level: { display: 'inline-block', width: 8, height: 8, flexShrink: 0, borderRadius: rad.pill },
  msg: { minWidth: 0, overflowWrap: 'anywhere', order: { default: 0, [mq.phone]: 3 }, gridColumn: { default: null, [mq.phone]: '1 / -1' }, color: { default: c.fg, [mq.phone]: c.muted } },
  alarm: { textAlign: 'right', color: c.accent, fontVariantNumeric: 'tabular-nums', display: { default: null, [mq.phone]: 'none' } },
  emptyBox: { paddingBlock: spacingVars['--spacing-6'], paddingInline: spacingVars['--spacing-4'] },
  note: { margin: 0, padding: spacingVars['--spacing-3'], textAlign: 'center', color: c.muted },
  side: { position: 'sticky', top: spacingVars['--spacing-3'], width: 380, flexShrink: 0, borderWidth: 'var(--rule-w)', borderStyle: 'solid', borderColor: 'var(--rule-color)', borderRadius: rad.card, backgroundColor: colorVars['--color-background-surface'] },
  inline: { paddingInline: spacingVars['--spacing-4'], paddingBottom: spacingVars['--spacing-4'], backgroundColor: c.surfaceAccent },
  detail: { display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-4'], padding: { default: spacingVars['--spacing-5'], [mq.phone]: 0 } },
  detailHead: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacingVars['--spacing-2'] },
  detailSub: { display: 'inline-flex', alignItems: 'center', gap: spacingVars['--spacing-2'], color: c.muted, fontVariantNumeric: 'tabular-nums' },
  full: { margin: 0, overflowWrap: 'anywhere', color: c.fg },
  mono: { fontFamily: 'var(--font-mono)' },
  detailActions: { display: 'flex', flexWrap: 'wrap', gap: spacingVars['--spacing-2'] },
})
