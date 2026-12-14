// Log E: syslog perangkat + naik/turun, aktivitas pengguna (audit), dan perubahan peta. Filter berupa chip, detail di panel kanan.
import { useEffect, useMemo, useState } from 'react'
import { BottomSheet } from '@astryxdesign/core/BottomSheet'
import { Button } from '@astryxdesign/core/Button'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Popover } from '@astryxdesign/core/Popover'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { TextInput } from '@astryxdesign/core/TextInput'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { colorVars, radiusVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import Shell from '../shell/Shell'
import { usePhone } from '../shell/phone'
import { FacetList } from '../components/FacetList'
import { useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { authed } from '../live'
import { devicePath, navigate, useQueryState } from '../router'
import { mq, net } from '../styles/app.stylex'
import { ChevronDown, Download, Search, X } from '../icons'

type Level = 'error' | 'warning' | 'info'
interface Row { id: string; t: number; device: string | null; host: string; ip: string; level: Level; program: string; message: string; alarm: number | null }
interface Bucket { error: number; warning: number; info: number }
interface Data { rows: Row[]; total: number; buckets: Bucket[]; receiver: boolean; syslog: boolean }
interface Audit { seq: number; t: number; user: string | null; action: string; target: string | null; detail: string | null }

const LEVEL_LABEL: Record<Level, string> = { error: 'Error', warning: 'Peringatan', info: 'Info' }
const RANGES = [{ id: '15m', label: '15 menit terakhir', ms: 900_000 }, { id: '1j', label: '1 jam terakhir', ms: 3_600_000 }, { id: '24j', label: '24 jam terakhir', ms: 86_400_000 }, { id: '7h', label: '7 hari terakhir', ms: 7 * 86_400_000 }]
type Tab = 'perangkat' | 'aktivitas' | 'peta'

const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
const day = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' })
const when = (t: number) => (new Date(t).toDateString() === new Date().toDateString() ? clock.format(t) : `${day.format(t)} ${clock.format(t)}`)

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
  }, [url, live]) // eslint-disable-line react-hooks/exhaustive-deps
  if (state.source !== source) return { data: null, error: false, stale: true } // baris sumber lain tidak ditampilkan atau diekspor
  return { ...state, error: state.url === url && state.error, stale: state.url !== url } // saringan belum terjawab: boleh tampil, tidak boleh diekspor
}

function Histogram({ buckets, total, from, to }: { buckets: Bucket[]; total: number; from: number; to: number }) {
  const max = Math.max(1, ...buckets.map((b) => b.error + b.warning + b.info))
  return (
    <figure {...stylex.props(s.histo)} aria-label={`${total} log dari ${when(from)} sampai ${when(to)}`}>
      <figcaption {...stylex.props(s.histoCap)}><strong {...stylex.props(s.num)}>{total}</strong> log</figcaption>
      <div {...stylex.props(s.bars)} aria-hidden="true">
        {buckets.map((b, i) => (
          <span key={i} {...stylex.props(s.bar)} title={`${b.error} error, ${b.warning} peringatan, ${b.info} info`}>
            {(['info', 'warning', 'error'] as const).map((l) => b[l] > 0 && <span key={l} {...stylex.props(s[l])} style={{ height: `${(b[l] / max) * 100}%` }} />)}
          </span>
        ))}
      </div>
      <div {...stylex.props(s.axis)} aria-hidden="true"><span>{when(from)}</span><span>{when(to)}</span></div>
    </figure>
  )
}

function Detail({ row, building, onAround, onClose }: { row: Row; building: string; onAround: () => void; onClose?: () => void }) {
  return (
    <div {...stylex.props(s.detail)}>
      <div {...stylex.props(s.detailHead)}>
        <h2 {...stylex.props(s.h)}>{row.host || 'Tanpa nama'}</h2>
        {onClose && <Button size="sm" variant="ghost" label="Tutup detail" isIconOnly icon={<X aria-hidden="true" width={16} height={16} />} onClick={onClose} />}
      </div>
      <p {...stylex.props(s.full)}>{row.message}</p>
      <MetadataList>
        <MetadataListItem label="Waktu">{new Date(row.t).toLocaleString('id-ID')}</MetadataListItem>
        <MetadataListItem label="IP">{row.ip || '-'}</MetadataListItem>
        <MetadataListItem label="Gedung">{building || '-'}</MetadataListItem>
        <MetadataListItem label="Tingkat">{LEVEL_LABEL[row.level]}</MetadataListItem>
        <MetadataListItem label="Program">{row.program || '-'}</MetadataListItem>
      </MetadataList>
      <div {...stylex.props(s.detailActions)}>
        {row.alarm !== null && <Button variant="primary" size="sm" label={`Buka alarm #${row.alarm}`} onClick={() => navigate(`/alarm/${row.alarm}`)} />}
        <Button variant="secondary" size="sm" label="Lihat 5 menit di sekitarnya" onClick={onAround} />
        {row.device && <Button variant="secondary" size="sm" label="Buka perangkat" onClick={() => navigate(devicePath(row.device!))} />}
      </div>
    </div>
  )
}

export default function Logs() {
  const phone = usePhone()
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
  const auditRows = (aud.data ?? []).filter((a) => (!needle || `${a.user} ${a.action} ${a.target} ${a.detail}`.toLowerCase().includes(needle)))

  const exportCsv = () => {
    if (tab === 'perangkat') download('log-perangkat.csv', toCsv(['waktu', 'perangkat', 'ip', 'tingkat', 'program', 'pesan', 'alarm'], rows.map((r) => [new Date(r.t).toISOString(), r.host, r.ip, r.level, r.program, r.message, r.alarm])))
    else download(`log-${tab}.csv`, toCsv(['waktu', 'pengguna', 'aksi', 'target', 'rincian'], auditRows.map((a) => [new Date(a.t).toISOString(), a.user, a.action, a.target, a.detail])))
  }
  const around = (r: Row) => { setAt(String(r.t)); setSelected(r.id) }
  const filtered = !!(level || building || text || at)
  const error = tab === 'perangkat' ? dev.error : aud.error
  const loading = !error && (tab === 'perangkat' ? !dev.data : !aud.data)
  const kept = !!(tab === 'perangkat' ? dev.data : aud.data)

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Log' }]}>
      <div {...stylex.props(s.page)}>
        <header {...stylex.props(s.head)}>
          <div>
            <h1 {...stylex.props(s.h1)}>Log</h1>
            <p {...stylex.props(s.sub)}>Syslog perangkat dan aktivitas pengguna di satu tempat.</p>
          </div>
          <div {...stylex.props(s.headActions)}>
            <ToggleButton label="Live" size="sm" isPressed={live && !at} isDisabled={!!at} onPressedChange={setLive} icon={<span aria-hidden="true" {...stylex.props(s.liveDot, live && !at && s.liveOn)} />} />
            <Button label="Ekspor" size="sm" variant="secondary" icon={<Download aria-hidden="true" width={16} height={16} />} isDisabled={tab === 'perangkat' ? dev.stale || !rows.length : aud.stale || !auditRows.length} onClick={exportCsv} />
          </div>
        </header>

        {admin && (
          <SegmentedControl label="Sumber log" size="sm" value={tab} onChange={(v) => { setTab(v as Tab); setSelected(null) }}>
            <SegmentedControlItem value="perangkat" label={phone ? 'Syslog' : 'Perangkat (syslog)'} />
            <SegmentedControlItem value="aktivitas" label={phone ? 'Aktivitas' : 'Aktivitas pengguna'} />
            <SegmentedControlItem value="peta" label={phone ? 'Peta' : 'Perubahan peta'} />
          </SegmentedControl>
        )}

        <div {...stylex.props(s.filters)}>
          {tab === 'perangkat' && (
            <>
              <Popover label="Tingkat" placement="below" alignment="start" width={220} content={<div {...stylex.props(s.pop)}><FacetList label="Tingkat" options={(Object.keys(LEVEL_LABEL) as Level[]).map((l) => ({ value: l, label: LEVEL_LABEL[l] }))} selected={levels} onChange={(v: string[]) => setLevel(v.join(','))} /></div>}>
                <Button size="sm" variant="secondary" label={levels.length ? `Tingkat: ${levels.map((l) => LEVEL_LABEL[l].toLowerCase()).join(', ')}` : 'Tingkat'} endContent={<ChevronDown aria-hidden="true" width={14} height={14} />} />
              </Popover>
              <Popover label="Gedung" placement="below" alignment="start" width={240} content={<div {...stylex.props(s.pop)}><FacetList label="Gedung" options={buildings.map((b) => ({ value: b.id, label: b.name }))} selected={building ? [building] : []} onChange={(v: string[]) => setBuilding(v.at(-1) ?? '')} /></div>}>
                <Button size="sm" variant="secondary" label={building ? `Gedung: ${buildings.find((b) => b.id === building)?.name ?? building}` : 'Gedung'} endContent={<ChevronDown aria-hidden="true" width={14} height={14} />} />
              </Popover>
            </>
          )}
          <div {...stylex.props(s.search)}>
            <TextInput label="Cari log" isLabelHidden size="sm" value={text} onChange={setText} placeholder="Ketik teks untuk menyaring" startIcon={<Search aria-hidden="true" width={14} height={14} />} />
          </div>
          {at
            ? <Button size="sm" variant="secondary" label={`Sekitar ${when(Number(at))}`} endContent={<X aria-hidden="true" width={14} height={14} />} onClick={() => setAt('')} />
            : <DropdownMenu button={{ size: 'sm', variant: 'secondary', label: span.label }} hasChevron items={RANGES.map((r) => ({ id: r.id, label: r.label, onClick: () => setRange(r.id) }))} />}
          {filtered && <Button size="sm" variant="ghost" label="Bersihkan" onClick={() => { setLevel(''); setBuilding(''); setText(''); setAt('') }} />}
        </div>

        {error && <p role="alert" {...stylex.props(s.error_)}>Gagal mengambil log.{kept && ' Data terakhir tetap ditampilkan.'}</p>}

        {tab === 'perangkat' ? (
          <>
            {dev.data && dev.data.total > 0 && <Histogram buckets={dev.data.buckets} total={dev.data.total} from={from} to={to} />}
            <div {...stylex.props(s.body)}>
              <div {...stylex.props(s.listWrap)}>
                {loading ? <p {...stylex.props(s.empty)}>Memuat…</p> : error && !kept ? null : !rows.length ? (
                  <p {...stylex.props(s.empty)}>
                    {filtered ? 'Tidak ada log yang cocok dengan saringan.' : 'Tidak ada log pada rentang ini.'}
                    {dev.data && !dev.data.receiver && ' Penerima syslog belum dinyalakan (NETMAP_SYSLOG_PORT); yang tercatat hanya perangkat mati dan hidup.'}
                  </p>
                ) : (
                  <ul {...stylex.props(s.list)} aria-label="Daftar log">
                    {rows.map((r) => (
                      <li key={r.id}>
                        <button type="button" aria-pressed={selected === r.id} onClick={() => setSelected(r.id)} {...stylex.props(s.row, selected === r.id && s.rowOn)}>
                          <span {...stylex.props(s.time)}>{when(r.t)}</span>
                          <span {...stylex.props(s.host)}><span {...stylex.props(s.level, s[r.level])} role="img" aria-label={LEVEL_LABEL[r.level]} />{r.host}</span>
                          <span {...stylex.props(s.msg)}>{r.message}</span>
                          <span {...stylex.props(s.alarm)}>{r.alarm !== null ? `#${r.alarm}` : ''}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {dev.data && dev.data.total > rows.length && <p {...stylex.props(s.note)}>Menampilkan {rows.length} terbaru dari {dev.data.total}. Persempit rentang atau filter untuk melihat sisanya.</p>}
              </div>
              {!phone && picked && <aside {...stylex.props(s.side)} aria-label="Detail log"><Detail row={picked} building={buildingOf(picked.device)} onAround={() => around(picked)} onClose={() => setSelected(null)} /></aside>}
            </div>
            {phone && picked && (
              <BottomSheet isOpen onOpenChange={(v) => !v && setSelected(null)} label="Detail log" height="70dvh">
                <Detail row={picked} building={buildingOf(picked.device)} onAround={() => { around(picked); setSelected(null) }} />
              </BottomSheet>
            )}
          </>
        ) : (
          <div {...stylex.props(s.listWrap)}>
            {loading ? <p {...stylex.props(s.empty)}>Memuat…</p> : error && !kept ? null : !auditRows.length ? <p {...stylex.props(s.empty)}>Tidak ada catatan pada rentang ini.</p> : (
              <>
              {aud.data?.length === 500 && <p role="status" {...stylex.props(s.sub)}>Hanya 500 catatan terbaru pada rentang ini. Persempit rentang untuk yang lebih lama.</p>}
              <ul {...stylex.props(s.list)} aria-label="Daftar aktivitas">
                {auditRows.map((a) => (
                  <li key={a.seq} {...stylex.props(s.row, s.static)}>
                    <span {...stylex.props(s.time)}>{when(a.t)}</span>
                    <span {...stylex.props(s.host)}>{a.user ?? 'tak dikenal'}</span>
                    <span {...stylex.props(s.msg)}>{[a.action, a.target, a.detail].filter(Boolean).join(' · ')}</span>
                  </li>
                ))}
              </ul>
              </>
            )}
          </div>
        )}
      </div>
    </Shell>
  )
}

const s = stylex.create({
  page: { display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-3'], maxWidth: 1280, marginInline: 'auto', minWidth: 0 },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacingVars['--spacing-2'] },
  h1: { margin: 0, fontSize: 24, fontWeight: 600, color: colorVars['--color-text-primary'] },
  sub: { margin: 0, color: colorVars['--color-text-secondary'] },
  headActions: { display: 'flex', gap: spacingVars['--spacing-2'] },
  liveDot: { width: 8, height: 8, borderRadius: 999, backgroundColor: net.none },
  liveOn: { backgroundColor: net.up },
  filters: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: spacingVars['--spacing-2'] },
  pop: { padding: spacingVars['--spacing-2'], maxHeight: '50dvh', overflowY: 'auto' },
  search: { flex: { default: '1 1 200px', [mq.phone]: '1 1 100%' }, maxWidth: { default: 320, [mq.phone]: 'none' } },
  histo: { margin: 0, display: 'flex', flexDirection: 'column', gap: 2 },
  histoCap: { fontSize: 13, color: colorVars['--color-text-secondary'] },
  num: { color: colorVars['--color-text-primary'], fontVariantNumeric: 'tabular-nums' },
  bars: { display: 'flex', alignItems: 'stretch', gap: 2, height: 48, borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: colorVars['--color-border'] },
  bar: { display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', flex: 1, minWidth: 0 },
  axis: { display: 'flex', justifyContent: 'space-between', fontSize: 11, color: colorVars['--color-text-secondary'], fontVariantNumeric: 'tabular-nums' },
  error: { backgroundColor: net.down },
  warning: { backgroundColor: net.warn },
  info: { backgroundColor: net.none },
  error_: { margin: 0, color: 'var(--color-error)' },
  body: { display: 'flex', alignItems: 'flex-start', gap: spacingVars['--spacing-3'], minWidth: 0 },
  listWrap: { flex: 1, minWidth: 0, borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-container'], overflow: 'hidden', backgroundColor: colorVars['--color-background-surface'] },
  list: { margin: 0, padding: 0, listStyle: 'none' },
  row: {
    display: 'grid', width: '100%', columnGap: spacingVars['--spacing-3'], alignItems: 'baseline', textAlign: 'left', font: 'inherit', fontSize: 13, color: colorVars['--color-text-primary'],
    gridTemplateColumns: { default: '108px 140px minmax(0, 1fr) 48px', [mq.phone]: 'minmax(0, 1fr) auto' },
    paddingBlock: 6, paddingInline: spacingVars['--spacing-3'], borderWidth: 0, borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: colorVars['--color-border'],
    backgroundColor: { default: 'transparent', ':hover': colorVars['--color-background-muted'] }, cursor: 'pointer', outlineColor: colorVars['--color-accent'], outlineOffset: -2,
  },
  static: { cursor: 'default', backgroundColor: { default: 'transparent', ':hover': 'transparent' } },
  rowOn: { backgroundColor: { default: colorVars['--color-background-muted'], ':hover': colorVars['--color-background-muted'] } },
  time: { color: colorVars['--color-text-secondary'], fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', order: { default: 0, [mq.phone]: 2 }, fontSize: 12 },
  host: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', order: { default: 0, [mq.phone]: 1 } },
  level: { width: 8, height: 8, flexShrink: 0, borderRadius: 2 },
  msg: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', order: { default: 0, [mq.phone]: 3 }, gridColumn: { default: null, [mq.phone]: '1 / -1' } },
  alarm: { textAlign: 'right', color: colorVars['--color-accent'], fontVariantNumeric: 'tabular-nums', display: { default: null, [mq.phone]: 'none' } },
  empty: { margin: 0, padding: spacingVars['--spacing-6'], textAlign: 'center', color: colorVars['--color-text-secondary'] },
  note: { margin: 0, padding: spacingVars['--spacing-2'], fontSize: 12, textAlign: 'center', color: colorVars['--color-text-secondary'] },
  side: { position: 'sticky', top: spacingVars['--spacing-3'], width: 300, flexShrink: 0, borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-container'], backgroundColor: colorVars['--color-background-surface'] },
  detail: { display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-3'], padding: spacingVars['--spacing-3'] },
  detailHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: spacingVars['--spacing-2'] },
  h: { margin: 0, fontSize: 15, fontWeight: 600, color: colorVars['--color-text-primary'], overflowWrap: 'anywhere' },
  full: { margin: 0, fontSize: 13, overflowWrap: 'anywhere', color: colorVars['--color-text-primary'] },
  detailActions: { display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-2'] },
})
