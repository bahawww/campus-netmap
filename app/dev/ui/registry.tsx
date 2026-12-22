'use client'
// Daftar galeri primitif src/ui. Primitif baru = SATU entri di REGISTRY (dan namanya di `covers`):
// tests/devUiRegistry.test.ts gagal bila ada ekspor nilai di src/ui/index.ts yang tidak disebut `covers`.
import type { ReactNode } from 'react'
import { Stateful } from './Stateful'
import { useEffect, useState } from 'react'
import { Plus, Search, Wifi, Server, Router, Building2, Trash } from '../../../src/icons'
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger, Collapsible, CollapsibleContent, CollapsibleTrigger, ScrollArea, ScrollBar, Separator, Slider, Textarea,
  Avatar, Badge, BottomSheet, BreadcrumbItem, Breadcrumbs, Button, Card, CheckboxInput, CommandPalette, CommandPaletteFooter, CommandPaletteInput,
  DateTimeInput, Dialog, DropdownMenu, EmptyState, FilterChip, FormLayout, Heading, Icon, IconButton, Kbd, LayerProvider, List, ListItem, MetadataList, MetadataListItem,
  Notice, Popover, ProgressBar, RadioList, RadioListItem, SegmentedControl, SegmentedControlItem, Selector, Skeleton, StatusDot, StatusLabel, Switch, Tab, TabList,
  Table, Text, TextInput, Timestamp, ToggleButton, Tooltip, Typeahead, formatRelative, initials, overlayStrings, pixel, proportional, useCommandPaletteContext,
  useTableSortable, useToast,
} from '../../../src/ui'
import type { ButtonVariant, ControlSize, ISODateTimeString, NoticeStatus, SortState, StatusDotVariant, BadgeVariant } from '../../../src/ui'

export interface Cell { label: string; node: ReactNode }
export interface Entry {
  /** Nama tampil dan id bagian (`data-entry`). */
  name: string
  /** Nama ekspor src/ui/index.ts yang diperagakan entri ini. */
  covers: string[]
  cells: Cell[]
}

const SIZES: ControlSize[] = ['md', 'sm']
const VARIANTS: ButtonVariant[] = ['primary', 'secondary', 'ghost', 'destructive']
const noop = () => {}

/** Satu sel per kombinasi; `state` menambah keadaan (normal, nonaktif, memuat). */
const grid = <A extends string, B extends string>(as: readonly A[], bs: readonly B[], cell: (a: A, b: B) => ReactNode): Cell[] =>
  as.flatMap((a) => bs.map((b) => ({ label: `${a} ${b}`, node: cell(a, b) })))

type Item = { id: string; label: string }
const ITEMS: Item[] = [{ id: '1', label: 'Switch-A1' }, { id: '2', label: 'Router-B2' }, { id: '3', label: 'AP-C3' }]
const filter = (q: string) => ITEMS.filter((i) => i.label.toLowerCase().includes(q.toLowerCase()))
const DEVICE_SOURCE = { search: filter, bootstrap: () => ITEMS }
const PALETTE_SOURCE = { search: filter, bootstrap: () => ITEMS }

const MENU = [
  { id: 'edit', label: 'Ubah', icon: <Building2 aria-hidden="true" /> },
  { id: 'wifi', label: 'Jaringan', icon: <Wifi aria-hidden="true" />, endContent: <Kbd keys="W" /> },
  { type: 'divider' as const },
  { id: 'off', label: 'Nonaktifkan', icon: <Server aria-hidden="true" />, isDisabled: true },
  { id: 'del', label: 'Hapus', icon: <Trash aria-hidden="true" /> },
]

type Row = { id: string; name: string; type: string; ip: string }
const ROWS: Row[] = [
  { id: '1', name: 'Switch-A1', type: 'Switch', ip: '10.0.0.2' },
  { id: '2', name: 'Router-B2', type: 'Router', ip: '10.0.0.1' },
  { id: '3', name: 'AP-C3', type: 'AP', ip: '10.0.0.9' },
]
const COLUMNS = [
  { key: 'name', header: 'Nama', width: proportional(2), sortable: true, renderCell: (r: Row) => <span className="inline-flex items-center gap-2"><Router aria-hidden="true" size={16} className="shrink-0" />{r.name}</span> },
  { key: 'type', header: 'Jenis', width: pixel(96), renderCell: (r: Row) => r.type },
  { key: 'ip', header: 'Alamat IP', width: pixel(120), align: 'end' as const, sortable: true, renderCell: (r: Row) => r.ip },
]

function DeviceTable({ density }: { density: 'default' | 'compact' }) {
  const [sort, setSort] = useState<SortState[]>([{ sortKey: 'name', direction: 'ascending' }])
  const plugin = useTableSortable<Row>({ sort, onSortChange: setSort })
  const key = sort[0]?.sortKey as 'name' | 'ip'
  const dir = sort[0]?.direction === 'descending' ? -1 : 1
  const data = [...ROWS].sort((a, b) => a[key].localeCompare(b[key]) * dir)
  return <div className="w-96"><Table<Row> data={data} idKey="id" columns={COLUMNS} density={density} plugins={{ sort: plugin }} /></div>
}

/** Timestamp memakai zona waktu browser: di SSR (UTC) teksnya beda dari klien (Asia/Jakarta), jadi hanya dirender setelah mount. */
function ClientOnly({ children }: { children: ReactNode }) {
  const [on, set] = useState(false)
  useEffect(() => set(true), [])
  return on ? <>{children}</> : null
}

/** Pemicu + keadaan buka untuk overlay terkendali. */
function OpenWith({ label, children }: { label: string; children: (open: boolean, set: (v: boolean) => void) => ReactNode }) {
  const [open, set] = useState(false)
  return <>
    <Button label={label} variant="secondary" size="md" onClick={() => set(true)} />
    {children(open, set)}
  </>
}

function PaletteCount() {
  const ctx = useCommandPaletteContext()
  return <span>{ctx?.searchResults.length ?? 0} hasil</span>
}

function ToastButtons() {
  const show = useToast()
  return (
    <div className="flex gap-2">
      <Button label="Toast info" variant="secondary" size="md" onClick={() => show({ body: 'Perangkat tersimpan' })} />
      <Button label="Toast galat" variant="secondary" size="md" onClick={() => show({ body: 'Gagal menyimpan', type: 'error', isAutoHide: false })} />
    </div>
  )
}

export const REGISTRY: Entry[] = [
  {
    name: 'Button',
    covers: ['Button'],
    cells: [
      ...grid(VARIANTS, SIZES, (variant, size) => <Button label="Simpan" variant={variant} size={size} />),
      ...grid(VARIANTS, SIZES, (variant, size) => <Button label="Tambah" variant={variant} size={size} icon={<Plus aria-hidden="true" />} />),
      { label: 'nonaktif', node: <Button label="Nonaktif" variant="primary" size="md" isDisabled /> },
      { label: 'memuat', node: <Button label="Memuat" variant="secondary" size="md" isLoading /> },
      { label: 'tautan', node: <Button label="Tautan" variant="ghost" size="md" href="#" /> },
    ],
  },
  {
    name: 'IconButton',
    covers: ['IconButton'],
    cells: [
      ...grid(VARIANTS, SIZES, (variant, size) => <IconButton label="Cari" variant={variant} size={size} icon={<Search aria-hidden="true" />} />),
      { label: 'nonaktif', node: <IconButton label="Cari" variant="secondary" size="md" icon={<Search aria-hidden="true" />} isDisabled /> },
    ],
  },
  {
    name: 'ToggleButton',
    covers: ['ToggleButton'],
    cells: SIZES.flatMap((size) => [
      { label: `${size} mati`, node: <ToggleButton label="Filter" size={size} isPressed={false} onPressedChange={noop} /> },
      { label: `${size} tertekan`, node: <ToggleButton label="Filter" size={size} isPressed onPressedChange={noop} /> },
      { label: `${size} ikon`, node: <ToggleButton label="Cari" size={size} isPressed={false} onPressedChange={noop} icon={<Search aria-hidden="true" />} isIconOnly /> },
    ]),
  },
  {
    name: 'SegmentedControl',
    covers: ['SegmentedControl', 'SegmentedControlItem'],
    cells: [
      ...SIZES.map((size) => ({
        label: size,
        node: (
          <Stateful init="a">
            {(v, set) => (
              <SegmentedControl label="Tampilan" size={size} value={v} onChange={set}>
                <SegmentedControlItem value="a" label="Daftar" />
                <SegmentedControlItem value="b" label="Peta" />
                <SegmentedControlItem value="c" label="Topologi" />
              </SegmentedControl>
            )}
          </Stateful>
        ),
      })),
      {
        label: 'isi lebar',
        node: (
          <Stateful init="a">
            {(v, set) => (
              <SegmentedControl label="Rentang" size="md" layout="fill" value={v} onChange={set}>
                <SegmentedControlItem value="a" label="Hari" />
                <SegmentedControlItem value="b" label="Minggu" />
              </SegmentedControl>
            )}
          </Stateful>
        ),
      },
    ],
  },
  {
    name: 'Selector',
    covers: ['Selector'],
    cells: [
      ...grid(SIZES, ['input', 'ghost'] as const, (size, variant) => (
        <Stateful<string | undefined> init="a">
          {(v, set) => <Selector label="Gedung" size={size} variant={variant} value={v} onChange={set} options={[{ value: 'a', label: 'Gedung A' }, { value: 'b', label: 'Gedung B' }]} width={180} />}
        </Stateful>
      )),
      { label: 'kosong', node: <Selector label="Lantai" size="md" value={undefined} onChange={noop} options={[{ value: '1', label: 'Lantai 1' }]} placeholder="Pilih lantai" width={180} /> },
      { label: 'galat', node: <Selector label="Lantai" size="md" value={undefined} onChange={noop} options={[]} status={{ type: 'error', message: 'Wajib dipilih' }} width={180} /> },
      { label: 'nonaktif', node: <Selector label="Lantai" size="md" value="1" onChange={noop} options={[{ value: '1', label: 'Lantai 1' }]} isDisabled width={180} /> },
    ],
  },
  {
    name: 'TextInput',
    covers: ['TextInput'],
    cells: [
      ...SIZES.map((size) => ({ label: size, node: <Stateful init="">{(v, set) => <TextInput label="Nama" size={size} value={v} onChange={set} description="Keterangan singkat" width={220} />}</Stateful> })),
      { label: 'ikon dan hapus', node: <Stateful init="router">{(v, set) => <TextInput label="Cari" size="md" value={v} onChange={set} startIcon={<Search aria-hidden="true" />} hasClear width={220} />}</Stateful> },
      { label: 'galat', node: <TextInput label="Alamat IP" size="md" value="999" onChange={noop} status={{ type: 'error', message: 'Alamat tidak valid' }} width={220} /> },
      { label: 'wajib', node: <TextInput label="Kode" size="md" value="" onChange={noop} isRequired width={220} /> },
      { label: 'nonaktif', node: <TextInput label="Nama" size="md" value="Tetap" onChange={noop} isDisabled width={220} /> },
    ],
  },
  {
    name: 'Badge',
    covers: ['Badge'],
    cells: (['neutral', 'info', 'success', 'warning', 'error'] as BadgeVariant[]).map((variant) => ({ label: variant, node: <Badge label="Aktif" variant={variant} /> })),
  },
  {
    name: 'StatusDot',
    covers: ['StatusDot'],
    cells: (['success', 'warning', 'error', 'neutral', 'info'] as StatusDotVariant[]).map((variant) => ({ label: variant, node: <StatusDot variant={variant} label={variant} /> })),
  },
  {
    name: 'StatusLabel',
    covers: ['StatusLabel'],
    cells: [
      { label: 'teks', node: <StatusLabel variant="success" label="Normal" meta="8 ms" /> },
      { label: 'pil + halo', node: <StatusLabel variant="error" label="Mati" isPill hasHalo /> },
    ],
  },
  {
    name: 'FilterChip',
    covers: ['FilterChip'],
    cells: [
      { label: 'sm', node: <FilterChip size="sm" label="Kritis" count={3} isSelected={false} onChange={() => {}} /> },
      { label: 'md terpilih', node: <FilterChip size="md" label="Semua" count={64} isSelected onChange={() => {}} /> },
    ],
  },
  {
    name: 'Notice',
    covers: ['Notice'],
    cells: (['info', 'success', 'warning', 'error'] as NoticeStatus[]).map((status) => ({
      label: status,
      node: <Notice status={status} title="Judul pemberitahuan" description="Penjelasan singkat keadaan yang bertahan." action={<Button label="Tindak" variant="secondary" size="sm" />} />,
    })),
  },
  {
    name: 'EmptyState',
    covers: ['EmptyState'],
    cells: [
      { label: 'biasa', node: <EmptyState icon={<Search aria-hidden="true" className="size-8" />} title="Belum ada perangkat" description="Tambahkan perangkat pertama." actions={<Button label="Tambah" variant="primary" size="md" />} /> },
      { label: 'ringkas', node: <EmptyState isCompact title="Tidak ada hasil" /> },
    ],
  },
  {
    name: 'Skeleton',
    covers: ['Skeleton'],
    cells: [
      { label: 'baris', node: <Skeleton width={160} height={16} /> },
      { label: 'blok', node: <Skeleton width={160} height={64} /> },
      { label: 'bulat', node: <Skeleton width={40} height={40} radius={999} /> },
    ],
  },
  {
    name: 'Tooltip',
    covers: ['Tooltip'],
    cells: [{ label: 'arahkan kursor', node: <Tooltip text="Keterangan alat"><Button label="Arahkan" variant="secondary" size="md" /></Tooltip> }],
  },
  {
    name: 'Avatar',
    covers: ['Avatar', 'initials'],
    cells: (['sm', 'md', 'lg'] as const).map((size) => ({ label: `${size} ${initials('Budi Santoso')}`, node: <Avatar name="Budi Santoso" size={size} /> })),
  },
  {
    name: 'Icon',
    covers: ['Icon'],
    cells: (['xsm', 'sm', 'md', 'lg'] as const).flatMap((size) => (['primary', 'secondary', 'accent'] as const).map((color) => ({ label: `${size} ${color}`, node: <Icon icon={Wifi} size={size} color={color} /> }))),
  },
  {
    name: 'Text',
    covers: ['Text'],
    cells: (['supporting', 'body', 'large'] as const).flatMap((type) => [
      { label: `${type} utama`, node: <Text type={type}>Gedung Rektorat</Text> },
      { label: `${type} sekunder`, node: <Text type={type} color="secondary">Gedung Rektorat</Text> },
    ]).concat([
      { label: 'tebal', node: <Text weight="emphasis">Terhubung</Text> },
      { label: 'angka tabular', node: <Text hasTabularNumbers>1.234.567</Text> },
    ]),
  },
  {
    name: 'Heading',
    covers: ['Heading'],
    cells: [
      { label: 'h2 detail', node: <Heading level={2} size="detail">Ringkasan jaringan</Heading> },
      { label: 'h2 halaman', node: <Heading level={2} size="page">Perangkat</Heading> },
    ],
  },
  {
    name: 'Card',
    covers: ['Card'],
    cells: ([0, 2, 3, 4] as const).map((padding) => ({ label: `padding ${padding}`, node: <Card padding={padding} className="w-40"><Text>Isi kartu</Text></Card> })),
  },
  {
    name: 'Timestamp',
    covers: ['Timestamp', 'formatRelative'],
    cells: [
      { label: `relatif (${formatRelative(0, 90_000)})`, node: <ClientOnly><Timestamp value="2026-12-01T08:00:00Z" /></ClientOnly> },
      { label: 'tanggal-waktu', node: <ClientOnly><Timestamp value="2026-12-01T08:00:00Z" format="date_time" /></ClientOnly> },
    ],
  },
  {
    name: 'Kbd',
    covers: ['Kbd'],
    cells: [{ label: 'satu tombol', node: <Kbd keys="Esc" /> }, { label: 'kombinasi', node: <Kbd keys="Ctrl+K" /> }],
  },
  {
    name: 'ProgressBar',
    covers: ['ProgressBar'],
    cells: (['accent', 'neutral', 'warning', 'error'] as const).map((variant) => ({ label: variant, node: <div className="w-40"><ProgressBar value={60} variant={variant} label={variant} /></div> })),
  },
  {
    name: 'Breadcrumbs',
    covers: ['Breadcrumbs', 'BreadcrumbItem'],
    cells: [{
      label: 'tiga tingkat',
      node: (
        <Breadcrumbs label="Lokasi">
          <BreadcrumbItem href="#">Kampus</BreadcrumbItem>
          <BreadcrumbItem href="#">Gedung A</BreadcrumbItem>
          <BreadcrumbItem isCurrent>Lantai 2</BreadcrumbItem>
        </Breadcrumbs>
      ),
    }],
  },
  {
    name: 'List',
    covers: ['List', 'ListItem'],
    cells: [
      { label: 'bergaris', node: <List hasDividers edge="padded"><ListItem label="Switch-A1" description="Lantai 1" endContent={<Badge label="Aktif" variant="success" />} /><ListItem label="AP-B2" description="Lantai 2" onClick={noop} /></List> },
      { label: 'tanpa garis', node: <List edge="padded"><ListItem label="Router inti" /><ListItem label="Server" endContent={<StatusDot variant="error" label="Mati" />} /></List> },
    ],
  },
  {
    name: 'MetadataList',
    covers: ['MetadataList', 'MetadataListItem'],
    cells: [{
      label: 'label di kiri',
      node: (
        <MetadataList label={{ position: 'start', width: '96px' }}>
          <MetadataListItem label="Alamat IP">10.0.0.1</MetadataListItem>
          <MetadataListItem label="Model">Catalyst 9200</MetadataListItem>
        </MetadataList>
      ),
    }],
  },
  {
    name: 'TabList',
    covers: ['TabList', 'Tab'],
    cells: [{
      label: 'tiga tab',
      node: (
        <Stateful init="a">
          {(v, set) => (
            <TabList value={v} onChange={set} aria-label="Bagian">
              <Tab value="a" label="Ringkasan" />
              <Tab value="b" label="Antarmuka" endContent={<Badge label="3" variant="neutral" />} />
              <Tab value="c" label="Riwayat" />
            </TabList>
          )}
        </Stateful>
      ),
    }],
  },
  {
    name: 'Table',
    covers: ['Table', 'pixel', 'proportional', 'useTableSortable'],
    cells: [
      { label: 'biasa', node: <DeviceTable density="default" /> },
      { label: 'ringkas', node: <DeviceTable density="compact" /> },
      { label: 'kosong', node: <Table<Row> data={[]} idKey="id" columns={COLUMNS} emptyState={<Text color="secondary">Belum ada data</Text>} /> },
    ],
  },
  {
    name: 'Popover',
    covers: ['Popover'],
    cells: [
      { label: 'bawah', node: <Popover label="Detail" content={<div className="p-3"><Text>Isi popover</Text></div>}><Button label="Buka" variant="secondary" size="md" /></Popover> },
      { label: 'atas rata kanan', node: <Popover label="Detail" placement="above" alignment="end" width={200} content={<div className="p-3"><Text>Isi popover</Text></div>}><Button label="Buka" variant="ghost" size="md" /></Popover> },
    ],
  },
  {
    name: 'DropdownMenu',
    covers: ['DropdownMenu'],
    cells: [
      { label: 'dengan chevron', node: <DropdownMenu hasChevron button={{ size: 'md', variant: 'secondary', label: 'Aksi' }} items={MENU} /> },
      { label: 'ikon sm', node: <DropdownMenu button={{ size: 'sm', variant: 'ghost', label: 'Lainnya', icon: <Search aria-hidden="true" /> }} items={MENU} alignment="end" /> },
    ],
  },
  {
    name: 'Dialog',
    covers: ['Dialog', 'overlayStrings'],
    cells: [
      { label: 'tengah', node: <OpenWith label="Dialog tengah">{(open, set) => <Dialog label="Konfirmasi" isOpen={open} onOpenChange={set} width={360}><div className="flex flex-col gap-3 p-4"><Heading level={2} size="detail">Hapus perangkat?</Heading><Button label={overlayStrings.close} variant="secondary" size="md" onClick={() => set(false)} /></div></Dialog>}</OpenWith> },
      { label: 'atas', node: <OpenWith label="Dialog atas">{(open, set) => <Dialog label="Info" position="top" isOpen={open} onOpenChange={set}><div className="p-4"><Text>Isi dialog</Text></div></Dialog>}</OpenWith> },
    ],
  },
  {
    name: 'BottomSheet',
    covers: ['BottomSheet'],
    cells: [{ label: 'tinggi 50%', node: <OpenWith label="Buka lembar">{(open, set) => <BottomSheet label="Filter" isOpen={open} onOpenChange={set} height="50dvh"><div className="p-4"><Text>Isi lembar</Text></div></BottomSheet>}</OpenWith> }],
  },
  {
    name: 'CommandPalette',
    covers: ['CommandPalette', 'CommandPaletteFooter', 'CommandPaletteInput', 'useCommandPaletteContext'],
    cells: [{
      label: 'dengan footer',
      node: (
        <OpenWith label="Buka palet">
          {(open, set) => (
            <CommandPalette
              isOpen={open}
              onOpenChange={set}
              label="Palet"
              searchSource={PALETTE_SOURCE}
              input={<CommandPaletteInput />}
              footer={<CommandPaletteFooter><PaletteCount /></CommandPaletteFooter>}
              renderItem={(item) => <span>{item.label}</span>}
              onValueChange={() => set(false)}
            />
          )}
        </OpenWith>
      ),
    }],
  },
  {
    name: 'Toast',
    covers: ['LayerProvider', 'useToast'],
    cells: [{ label: 'info dan galat', node: <LayerProvider><ToastButtons /></LayerProvider> }],
  },
  {
    name: 'Accordion',
    covers: ['Accordion', 'AccordionItem', 'AccordionTrigger', 'AccordionContent'],
    cells: [{ label: 'dua butir', node: <Accordion className="w-72"><AccordionItem value="a"><AccordionTrigger>Gedung A</AccordionTrigger><AccordionContent>3 lantai</AccordionContent></AccordionItem><AccordionItem value="b"><AccordionTrigger>Gedung B</AccordionTrigger><AccordionContent>5 lantai</AccordionContent></AccordionItem></Accordion> }],
  },
  {
    name: 'Collapsible',
    covers: ['Collapsible', 'CollapsibleTrigger', 'CollapsibleContent'],
    cells: [{ label: 'dasar', node: <Collapsible><CollapsibleTrigger render={<Button size="sm" variant="secondary" label="Detail" />} /><CollapsibleContent><Text>Isi yang bisa dilipat</Text></CollapsibleContent></Collapsible> }],
  },
  {
    name: 'ScrollArea',
    covers: ['ScrollArea', 'ScrollBar'],
    cells: [{ label: 'tinggi 96', node: <ScrollArea className="h-24 w-64"><div className="flex flex-col gap-2 p-2">{ITEMS.concat(ITEMS).map((it, i) => <Text key={i}>{it.label}</Text>)}</div></ScrollArea> }],
  },
  { name: 'Separator', covers: ['Separator'], cells: [{ label: 'horizontal', node: <div className="w-64"><Separator /></div> }, { label: 'vertikal', node: <div className="flex h-8"><Separator orientation="vertical" /></div> }] },
  { name: 'Slider', covers: ['Slider'], cells: [{ label: 'satu pegangan', node: <div className="w-64"><Slider defaultValue={[40]} aria-label="Level" /></div> }, { label: 'rentang', node: <div className="w-64"><Slider defaultValue={[20, 70]} aria-label="Rentang" /></div> }] },
  { name: 'Textarea', covers: ['Textarea'], cells: [{ label: 'dasar', node: <Textarea aria-label="Catatan" placeholder="Catatan" /> }, { label: 'nonaktif', node: <Textarea aria-label="Catatan" disabled /> }] },
  {
    name: 'Switch',
    covers: ['Switch'],
    cells: SIZES.flatMap((size) => [
      { label: `${size} mati`, node: <Stateful<boolean> init={false}>{(v, set) => <Switch label="Pantau" size={size} value={v} onChange={set} />}</Stateful> },
      { label: `${size} nyala`, node: <Stateful<boolean> init>{(v, set) => <Switch label="Pantau" size={size} value={v} onChange={set} />}</Stateful> },
    ]).concat([{ label: 'nonaktif', node: <Switch label="Pantau" value onChange={noop} isDisabled /> }]),
  },
  {
    name: 'CheckboxInput',
    covers: ['CheckboxInput'],
    cells: [
      ...SIZES.map((size) => ({ label: size, node: <Stateful<boolean> init>{(v, set) => <CheckboxInput label="Setuju" size={size} value={v} onChange={set} description="Keterangan singkat" />}</Stateful> })),
      { label: 'kosong', node: <CheckboxInput label="Setuju" value={false} onChange={noop} /> },
      { label: 'nonaktif', node: <CheckboxInput label="Setuju" value={false} onChange={noop} isDisabled /> },
    ],
  },
  {
    name: 'RadioList',
    covers: ['RadioList', 'RadioListItem'],
    cells: [
      { label: 'dengan deskripsi', node: <Stateful init="a">{(v, set) => <RadioList label="Mode" value={v} onChange={set}><RadioListItem value="a" label="Otomatis" description="Ikuti sistem" /><RadioListItem value="b" label="Manual" /><RadioListItem value="c" label="Nonaktif" isDisabled /></RadioList>}</Stateful> },
    ],
  },
  {
    name: 'DateTimeInput',
    covers: ['DateTimeInput'],
    cells: [
      ...SIZES.map((size) => ({ label: size, node: <Stateful<ISODateTimeString | undefined> init={'2026-12-01T08:30' as ISODateTimeString}>{(v, set) => <DateTimeInput label="Mulai" size={size} value={v} onChange={set} description="Waktu setempat" width={220} />}</Stateful> })),
      { label: 'galat', node: <DateTimeInput label="Mulai" value={undefined} onChange={noop} status={{ type: 'error', message: 'Wajib diisi' }} width={220} /> },
      { label: 'nonaktif', node: <DateTimeInput label="Mulai" value={undefined} onChange={noop} isDisabled width={220} /> },
    ],
  },
  {
    name: 'FormLayout',
    covers: ['FormLayout'],
    cells: [{ label: 'dua kolom isian', node: <FormLayout><TextInput label="Nama" size="md" value="" onChange={noop} /><TextInput label="Lokasi" size="md" value="" onChange={noop} /></FormLayout> }],
  },
  {
    name: 'Typeahead',
    covers: ['Typeahead'],
    cells: SIZES.map((size) => ({
      label: size,
      node: <Stateful<Item | null> init={null}>{(v, set) => <Typeahead label="Perangkat" size={size} searchSource={DEVICE_SOURCE} value={v} onChange={set} placeholder="Cari perangkat" width={220} />}</Stateful>,
    })),
  },
]

