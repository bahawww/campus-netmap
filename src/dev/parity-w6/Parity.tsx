'use client'

import { useEffect, useState } from 'react'
import { Theme } from '@astryxdesign/core/theme'
import { InternationalizationProvider } from '@astryxdesign/core/i18n'
import { Table as AxTable, pixel as axPixel, proportional as axProportional, useTableSortable as axUseSort, type TableColumn as AxColumn } from '@astryxdesign/core/Table'
import { Tab as AxTab, TabList as AxTabList } from '@astryxdesign/core/TabList'
import { EmptyState as AxEmpty } from '@astryxdesign/core/EmptyState'
import { Text as AxText } from '@astryxdesign/core/Text'
import { Heading as AxHeading } from '@astryxdesign/core/Heading'
import { Card as AxCard } from '@astryxdesign/core/Card'
import { Avatar as AxAvatar } from '@astryxdesign/core/Avatar'
import { MetadataList as AxMeta, MetadataListItem as AxMetaItem } from '@astryxdesign/core/MetadataList'
import { List as AxList, ListItem as AxListItem } from '@astryxdesign/core/List'
import { Breadcrumbs as AxCrumbs, BreadcrumbItem as AxCrumb } from '@astryxdesign/core/Breadcrumbs'
import { Timestamp as AxTimestamp } from '@astryxdesign/core/Timestamp'
import { themes, defaultThemeSlug } from '../../astryx-themes'
import { idID } from '../../astryx-id'
import * as stylex from '@stylexjs/stylex'
import { Cable } from '../../icons'
import { t, fw } from '../../styles/ui'
import * as U from '../../ui'
import { Notice as OldNotice } from '../../components/Notice'

const TS_OFFSETS = [-90, 0, 5, 6, 9, 10, 11, 15, 30, 45, 59, 60, 90, 119, 600, 3599, 3600, 7200, 3 * 3600, 23 * 3600, 30 * 3600, 47 * 3600, 3 * 86400, 6 * 86400, 7 * 86400, 20 * 86400, 29 * 86400, 30 * 86400, 31 * 86400, 365 * 86400, 40 * 86400, 364 * 86400, 400 * 86400, 800 * 86400]
const AVATAR_NAMES = ['admin', 'e2e-admin', 'bahar.putra', 'Ani Budi Citra', 'x', 'Édith Piaf', '  ']
const sx = stylex.create({ h: { margin: 0 } })
type PortRow = { name: string; vlan: string; status: 'up' | 'down' | 'warn'; util: number; errors: string }
const PORTS: PortRow[] = Array.from({ length: 10 }, (_, i) => ({
  name: `Gi1/0/${i + 1}`,
  vlan: i % 3 === 0 ? '10,20' : '10',
  status: i === 3 ? 'down' : i === 6 ? 'warn' : 'up',
  util: [12, 48, 3, 0, 91, 27, 66, 8, 35, 54][i]!,
  errors: i === 6 ? '214' : '0',
}))
type Rep = { id: string; name: string; uptime: number; rtt: number; incidents: number }
const REPS: Rep[] = Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, name: ['Gedung A', 'Gedung B', 'Rektorat', 'Perpustakaan', 'Lab Komputer', 'Asrama'][i]!, uptime: [99.98, 99.2, 97.5, 100, 98.8, 95.1][i]!, rtt: [3, 8, 21, 2, 11, 40][i]!, incidents: [0, 2, 5, 0, 3, 9][i]! }))

const TONE = { up: 'Normal', down: 'Mati', warn: 'Peringatan' } as const
const portCols = (cell: { mono: string; num: string }): AxColumn<PortRow>[] => [
  { key: 'name', header: 'Antarmuka', renderCell: (p) => p.name },
  { key: 'vlan', header: 'VLAN', renderCell: (p) => <span className={cell.mono}>{p.vlan}</span> },
  { key: 'status', header: 'Status', renderCell: (p) => TONE[p.status] },
  { key: 'util', header: 'Utilisasi', align: 'end', renderCell: (p) => <span className={cell.num}>{p.util}%</span> },
  { key: 'errors', header: 'Galat', align: 'end', renderCell: (p) => <span className={cell.num}>{p.errors}</span> },
]

function AxTables() {
  const [sort, setSort] = useState<{ key: string; dir: 'ascending' | 'descending' }>({ key: 'uptime', dir: 'descending' })
  const rows = [...REPS].sort((a, b) => {
    const k = sort.key as 'name' | 'uptime' | 'rtt'
    const d = typeof a[k] === 'string' ? String(a[k]).localeCompare(String(b[k])) : (a[k] as number) - (b[k] as number)
    return sort.dir === 'ascending' ? d : -d
  })
  const plugin = axUseSort<Rep, string>({
    sort: [{ sortKey: sort.key, direction: sort.dir }],
    onSortChange: (n) => { const s = n[0]; if (s) setSort({ key: s.sortKey, dir: s.direction }) },
    allowUnsortedState: false,
  })
  const cols: AxColumn<Rep>[] = [
    { key: 'name', header: 'Gedung', sortable: true, width: axProportional(1, { minWidth: 112 }), renderCell: (r) => r.name },
    { key: 'uptime', header: 'Uptime', align: 'end', sortable: true, width: axPixel(168), renderCell: (r) => `${r.uptime}%` },
    { key: 'rtt', header: 'RTT', align: 'end', sortable: true, width: axPixel(88), renderCell: (r) => `${r.rtt} ms` },
    { key: 'incidents', header: 'Insiden', align: 'end', width: axPixel(88), renderCell: (r) => r.incidents },
  ]
  return (
    <>
      <div data-case="table-devices" data-side="astryx"><AxTable data={PORTS} idKey="name" density="compact" columns={portCols({ mono: '', num: '' })} /></div>
      <div data-case="table-default" data-side="astryx"><AxTable data={PORTS.slice(0, 4)} idKey={(p) => p.name} columns={[{ key: 'name', header: 'Judul', width: axProportional(2), renderCell: (p: PortRow) => p.name }, { key: 'vlan', header: 'Mulai', width: axPixel(128), renderCell: (p: PortRow) => p.vlan }, { key: 'st', header: 'Status', width: axProportional(1, { minWidth: 120 }), renderCell: (p: PortRow) => TONE[p.status] }]} /></div>
      <div data-case="table-sort" data-side="astryx"><AxTable data={rows} idKey={(r) => r.id} columns={cols} density="compact" plugins={{ sort: plugin }} /></div>
      <div data-case="table-empty" data-side="astryx"><AxTable data={[] as PortRow[]} idKey="name" density="compact" columns={portCols({ mono: '', num: '' })} emptyState={<AxEmpty icon={<Cable size={32} />} isCompact title="Tidak ada antarmuka" description="Belum ada data antarmuka dari perangkat ini." />} /></div>
    </>
  )
}

function AxTabs() {
  const [a, setA] = useState('aktif')
  const [b, setB] = useState('pengguna')
  return (
    <>
      <div data-case="tabs-alarm" data-side="astryx">
        <AxTabList role="tablist" aria-label="Tampilan alarm" value={a} onChange={setA}>
          <AxTab value="aktif" label="Aktif" endContent={<span>12</span>} />
          <AxTab value="riwayat" label="Riwayat" endContent={<span>48</span>} />
          <AxTab value="maintenance" label="Pemeliharaan" />
        </AxTabList>
      </div>
      <div data-case="tabs-tight" data-side="astryx">
        <AxTabList role="tablist" value={a} onChange={setA} style={{ '--spacing-3': '4px' } as React.CSSProperties}>
          <AxTab value="aktif" label="Aktif" endContent={<span>12</span>} />
          <AxTab value="riwayat" label="Riwayat" endContent={<span>48</span>} />
          <AxTab value="maintenance" label="Pemeliharaan" />
        </AxTabList>
      </div>
      <div data-case="tabs-access" data-side="astryx">
        <AxTabList role="tablist" value={b} onChange={setB}>
          <AxTab value="pengguna" label="Pengguna" endContent={<span>7</span>} />
          <AxTab value="peran" label="Peran" />
          <AxTab value="log" label="Log aktivitas" />
        </AxTabList>
      </div>
    </>
  )
}

function AxMisc() {
  const [NOW] = useState(() => Math.floor(Date.now() / 1000))
  const t0 = NOW - 7200
  return (
    <>
      <div data-case="empty" data-side="astryx"><AxEmpty icon={<Cable size={32} />} title="Belum ada aktivitas tercatat" description="Aktivitas login, perubahan akun, alarm, dan edit peta akan muncul di sini." actions={<button type="button">Reset filter</button>} /></div>
      <div data-case="empty-compact" data-side="astryx"><AxEmpty isCompact title="Belum ada pola topologi" description="Tambahkan kabel antar perangkat di mode edit Digital Twin." /></div>
      <div data-case="text" data-side="astryx">
        <AxText type="supporting" color="secondary">Supporting secondary</AxText>
        <AxText type="body" color="secondary">Body secondary</AxText>
        <AxText type="body" weight="semibold">Body semibold</AxText>
        <AxText type="large" weight="semibold" hasTabularNumbers>1.234</AxText>
        <AxText type="supporting" color="secondary" hasTabularNumbers>12 dari 40 cocok</AxText>
      </div>
      <div data-case="heading" data-side="astryx"><AxHeading level={1} weight="semibold" xstyle={[sx.h, t.page, fw.title]}>Judul halaman</AxHeading><AxHeading level={2} weight="semibold" xstyle={[sx.h, t.detail, fw.title]}>Judul detail</AxHeading></div>
      <div data-case="card" data-side="astryx"><AxCard padding={4}><span>Isi kartu</span></AxCard></div>
      <div data-case="avatar" data-side="astryx" style={{ display: 'flex', gap: 12 }}>
        <AxAvatar name="Bahar Putra" size="sm" tooltip={false} /><AxAvatar name="Bahar Putra" size="md" tooltip={false} /><AxAvatar name="Sari Dewi" size="lg" tooltip={false} />
        {AVATAR_NAMES.map((n) => <AxAvatar key={n} name={n} size="md" tooltip={false} />)}
      </div>
      <div data-case="metadata" data-side="astryx">
        <AxMeta label={{ position: 'start', width: '9rem' }}>
          <AxMetaItem label="Peran">Core switch</AxMetaItem>
          <AxMetaItem label="Model">Catalyst 9300-48P</AxMetaItem>
          <AxMetaItem label="Firmware">17.9.4</AxMetaItem>
          <AxMetaItem label="VLAN"><span style={{ fontFamily: 'var(--font-family-code)' }}>10,20,30</span></AxMetaItem>
          <AxMetaItem label="Uplink">Gi1/1/1 ke Rektorat</AxMetaItem>
          <AxMetaItem label="Polling">30 detik</AxMetaItem>
        </AxMeta>
      </div>
      <div data-case="list" data-side="astryx">
        <AxList hasDividers edge="padded">
          {['Gedung A', 'Gedung B', 'Rektorat'].map((n, i) => (
            <AxListItem key={n} label={n} onClick={() => undefined} endContent={i === 1 ? <span>2 mati</span> : undefined} description={<span>{i + 2} lantai, {10 * (i + 1)} perangkat</span>} />
          ))}
        </AxList>
      </div>
      <div data-case="breadcrumbs" data-side="astryx">
        <AxCrumbs label="Breadcrumb" separator={<span aria-hidden="true">/</span>}>
          <AxCrumb href="/perangkat" onClick={(e) => e.preventDefault()}>Perangkat</AxCrumb>
          <AxCrumb href="/perangkat/sw-a1" onClick={(e) => e.preventDefault()}>Gedung A</AxCrumb>
          <AxCrumb isCurrent>SW-A1</AxCrumb>
        </AxCrumbs>
      </div>
      <div data-case="timestamp-scale" data-side="astryx" style={{ display: 'grid', gap: 4 }}>
        {TS_OFFSETS.map((o) => <span key={o}><AxTimestamp value={NOW - o} format="relative" isLive={false} /></span>)}
        {TS_OFFSETS.map((o) => <span key={'a' + o}><AxTimestamp value={NOW - o} format="date_time" /></span>)}
      </div>
      <div data-case="timestamp" data-side="astryx">
        <AxTimestamp value={t0} format="relative" isLive={false} /> | <AxTimestamp value={t0} format="relative" isLive hasTooltip={false} /> | <AxTimestamp value={t0} />
      </div>
    </>
  )
}

function UiTables() {
  const [sort, setSort] = useState<{ key: string; dir: U.SortDirection }>({ key: 'uptime', dir: 'descending' })
  const rows = [...REPS].sort((a, b) => {
    const k = sort.key as 'name' | 'uptime' | 'rtt'
    const d = typeof a[k] === 'string' ? String(a[k]).localeCompare(String(b[k])) : (a[k] as number) - (b[k] as number)
    return sort.dir === 'ascending' ? d : -d
  })
  const plugin = U.useTableSortable<Rep, string>({
    sort: [{ sortKey: sort.key, direction: sort.dir }],
    onSortChange: (n) => { const s = n[0]; if (s) setSort({ key: s.sortKey, dir: s.direction }) },
    allowUnsortedState: false,
  })
  const cols: U.TableColumn<Rep>[] = [
    { key: 'name', header: 'Gedung', sortable: true, width: U.proportional(1, { minWidth: 112 }), renderCell: (r) => r.name },
    { key: 'uptime', header: 'Uptime', align: 'end', sortable: true, width: U.pixel(168), renderCell: (r) => `${r.uptime}%` },
    { key: 'rtt', header: 'RTT', align: 'end', sortable: true, width: U.pixel(88), renderCell: (r) => `${r.rtt} ms` },
    { key: 'incidents', header: 'Insiden', align: 'end', width: U.pixel(88), renderCell: (r) => r.incidents },
  ]
  const pc: U.TableColumn<PortRow>[] = [
    { key: 'name', header: 'Antarmuka', renderCell: (p) => p.name },
    { key: 'vlan', header: 'VLAN', renderCell: (p) => <span>{p.vlan}</span> },
    { key: 'status', header: 'Status', renderCell: (p) => TONE[p.status] },
    { key: 'util', header: 'Utilisasi', align: 'end', renderCell: (p) => <span>{p.util}%</span> },
    { key: 'errors', header: 'Galat', align: 'end', renderCell: (p) => <span>{p.errors}</span> },
  ]
  return (
    <>
      <div data-case="table-devices" data-side="ui"><U.Table data={PORTS} idKey="name" density="compact" columns={pc} /></div>
      <div data-case="table-default" data-side="ui"><U.Table data={PORTS.slice(0, 4)} idKey={(p) => p.name} columns={[{ key: 'name', header: 'Judul', width: U.proportional(2), renderCell: (p: PortRow) => p.name }, { key: 'vlan', header: 'Mulai', width: U.pixel(128), renderCell: (p: PortRow) => p.vlan }, { key: 'st', header: 'Status', width: U.proportional(1, { minWidth: 120 }), renderCell: (p: PortRow) => TONE[p.status] }]} /></div>
      <div data-case="table-sort" data-side="ui"><U.Table data={rows} idKey={(r) => r.id} columns={cols} density="compact" plugins={{ sort: plugin }} /></div>
      <div data-case="table-empty" data-side="ui"><U.Table data={[] as PortRow[]} idKey="name" density="compact" columns={pc} emptyState={<U.EmptyState icon={<Cable size={32} />} isCompact title="Tidak ada antarmuka" description="Belum ada data antarmuka dari perangkat ini." />} /></div>
    </>
  )
}

function UiTabs() {
  const [a, setA] = useState('aktif')
  const [b, setB] = useState('pengguna')
  const [c, setC] = useState('aktif')
  return (
    <>
      <div data-case="tabs-alarm" data-side="ui">
        <U.TabList role="tablist" aria-label="Tampilan alarm" value={a} onChange={setA}>
          <U.Tab value="aktif" label="Aktif" endContent={<span>12</span>} />
          <U.Tab value="riwayat" label="Riwayat" endContent={<span>48</span>} />
          <U.Tab value="maintenance" label="Pemeliharaan" />
        </U.TabList>
      </div>
      <div data-case="tabs-tight" data-side="ui">
        <U.TabList role="tablist" value={c} onChange={setC}>
          <U.Tab value="aktif" label="Aktif" endContent={<span>12</span>} />
          <U.Tab value="riwayat" label="Riwayat" endContent={<span>48</span>} />
          <U.Tab value="maintenance" label="Pemeliharaan" />
        </U.TabList>
      </div>
      <div data-case="tabs-access" data-side="ui">
        <U.TabList role="tablist" value={b} onChange={setB}>
          <U.Tab value="pengguna" label="Pengguna" endContent={<span>7</span>} />
          <U.Tab value="peran" label="Peran" />
          <U.Tab value="log" label="Log aktivitas" />
        </U.TabList>
      </div>
    </>
  )
}

function UiMisc() {
  const [NOW] = useState(() => Math.floor(Date.now() / 1000))
  const tt = NOW - 7200
  return (
    <>
      <div data-case="empty" data-side="ui"><U.EmptyState icon={<Cable size={32} />} title="Belum ada aktivitas tercatat" description="Aktivitas login, perubahan akun, alarm, dan edit peta akan muncul di sini." actions={<button type="button">Reset filter</button>} /></div>
      <div data-case="empty-compact" data-side="ui"><U.EmptyState isCompact title="Belum ada pola topologi" description="Tambahkan kabel antar perangkat di mode edit Digital Twin." /></div>
      <div data-case="text" data-side="ui">
        <U.Text type="supporting" color="secondary">Supporting secondary</U.Text>
        <U.Text type="body" color="secondary">Body secondary</U.Text>
        <U.Text type="body" weight="semibold">Body semibold</U.Text>
        <U.Text type="large" weight="semibold" hasTabularNumbers>1.234</U.Text>
        <U.Text type="supporting" color="secondary" hasTabularNumbers>12 dari 40 cocok</U.Text>
      </div>
      <div data-case="heading" data-side="ui"><U.Heading level={1} size="page">Judul halaman</U.Heading><U.Heading level={2} size="detail">Judul detail</U.Heading></div>
      <div data-case="card" data-side="ui"><U.Card padding={4}><span>Isi kartu</span></U.Card></div>
      <div data-case="avatar" data-side="ui" style={{ display: 'flex', gap: 12 }}>
        <U.Avatar name="Bahar Putra" size="sm" /><U.Avatar name="Bahar Putra" size="md" /><U.Avatar name="Sari Dewi" size="lg" />
        {AVATAR_NAMES.map((n) => <U.Avatar key={n} name={n} size="md" />)}
      </div>
      <div data-case="metadata" data-side="ui">
        <U.MetadataList label={{ position: 'start', width: '9rem' }}>
          <U.MetadataListItem label="Peran">Core switch</U.MetadataListItem>
          <U.MetadataListItem label="Model">Catalyst 9300-48P</U.MetadataListItem>
          <U.MetadataListItem label="Firmware">17.9.4</U.MetadataListItem>
          <U.MetadataListItem label="VLAN"><span style={{ fontFamily: 'var(--font-family-code)' }}>10,20,30</span></U.MetadataListItem>
          <U.MetadataListItem label="Uplink">Gi1/1/1 ke Rektorat</U.MetadataListItem>
          <U.MetadataListItem label="Polling">30 detik</U.MetadataListItem>
        </U.MetadataList>
      </div>
      <div data-case="list" data-side="ui">
        <U.List hasDividers edge="padded">
          {['Gedung A', 'Gedung B', 'Rektorat'].map((n, i) => (
            <U.ListItem key={n} label={n} onClick={() => undefined} endContent={i === 1 ? <span>2 mati</span> : undefined} description={<span>{i + 2} lantai, {10 * (i + 1)} perangkat</span>} />
          ))}
        </U.List>
      </div>
      <div data-case="breadcrumbs" data-side="ui">
        <U.Breadcrumbs label="Breadcrumb" separator={<span aria-hidden="true">/</span>}>
          <U.BreadcrumbItem href="/perangkat" onClick={(e) => e.preventDefault()}>Perangkat</U.BreadcrumbItem>
          <U.BreadcrumbItem href="/perangkat/sw-a1" onClick={(e) => e.preventDefault()}>Gedung A</U.BreadcrumbItem>
          <U.BreadcrumbItem isCurrent>SW-A1</U.BreadcrumbItem>
        </U.Breadcrumbs>
      </div>
      <div data-case="timestamp-scale" data-side="ui" style={{ display: 'grid', gap: 4 }}>
        {TS_OFFSETS.map((o) => <span key={o}><U.Timestamp value={NOW - o} format="relative" isLive={false} /></span>)}
        {TS_OFFSETS.map((o) => <span key={'a' + o}><U.Timestamp value={NOW - o} format="date_time" /></span>)}
      </div>
      <div data-case="timestamp" data-side="ui">
        <U.Timestamp value={tt} format="relative" isLive={false} /> | <U.Timestamp value={tt} format="relative" isLive hasTooltip={false} /> | <U.Timestamp value={tt} />
      </div>
    </>
  )
}

const NOTICE_ARGS = [
  { status: 'error', title: '3 percobaan masuk gagal dalam 24 jam terakhir.' },
  { status: 'warning', title: 'Jendela pemeliharaan aktif', description: 'Gedung A (s.d. 17 Des 2026, 18.00), 2 alarm diredam' },
  { status: 'info', title: 'Hanya baca', description: 'Akun Anda tidak dapat mengubah peta.' },
  { status: 'success', title: 'Tersimpan' },
] as const
function NoticePair({ ui }: { ui: boolean }) {
  const N = ui ? U.Notice : OldNotice
  return (
    <div data-case="notice" data-side={ui ? 'ui' : 'astryx'} style={{ display: 'grid', gap: 12 }}>
      {NOTICE_ARGS.map((a, i) => <N key={a.status} {...a} action={i < 2 ? <button type="button">Lihat di log</button> : undefined} />)}
    </div>
  )
}

export function Parity() {
  const [ready, setReady] = useState(false)
  const [mode, setMode] = useState<'light' | 'dark'>('light')
  useEffect(() => { void import('../../theme').then((m) => { setMode(m.useTheme.getState().dark ? 'dark' : 'light'); setReady(true) }) }, [])
  if (!ready) return null
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={mode}>
      <InternationalizationProvider locale="id-ID" messages={{ 'id-ID': idID }}>
        <main style={{ padding: 16, width: 'min(720px, 100vw)' }} data-ready="1">
          <AxTables /><UiTables /><AxTabs /><UiTabs /><AxMisc /><UiMisc /><NoticePair ui={false} /><NoticePair ui />
        </main>
      </InternationalizationProvider>
    </Theme>
  )
}
