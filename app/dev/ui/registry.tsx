'use client'
// Daftar galeri primitif src/ui. Primitif baru = SATU entri di REGISTRY (dan namanya di `covers`):
// tests/devUiRegistry.test.ts gagal bila ada ekspor nilai di src/ui/index.ts yang tidak disebut `covers`.
import type { ReactNode } from 'react'
import { Stateful } from './Stateful'
import { Plus, Search } from '../../../src/icons'
import { Badge, Button, EmptyState, IconButton, Notice, SegmentedControl, SegmentedControlItem, Selector, Skeleton, StatusDot, TextInput, ToggleButton, Tooltip } from '../../../src/ui'
import type { ButtonVariant, ControlSize, NoticeStatus, StatusDotVariant, BadgeVariant } from '../../../src/ui'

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
      { label: 'nonaktif', node: <TextInput label="Nama" size="md" value="Tetap" onChange={noop} disabled width={220} /> },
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
]
