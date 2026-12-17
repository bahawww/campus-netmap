import type { ComponentType, ReactNode } from 'react'
import { Search } from '../../../src/icons'

// Satu daftar kasus, dua sisi: `Kit` diisi komponen Astryx (rute /astryx) atau src/ui (rute /ui). Props sama persis dengan pemakaian di app.
type Any = ComponentType<any>
export interface Kit {
  TextInput: Any
  Selector: Any
  CheckboxInput: Any
  Switch: Any
  RadioList: Any
  RadioListItem: Any
  DateTimeInput: Any
  FormLayout: Any
  Typeahead: Any
}

const noop = () => {}
const OPTS = [
  { value: 'a', label: 'Gedung A' },
  { value: 'b', label: 'Gedung B' },
  { value: 'c', label: 'Rektorat · Lantai 2' },
  { value: 'd', label: 'Perpustakaan' },
]
const MANY = Array.from({ length: 12 }, (_, i) => ({ value: `r${i}`, label: `Ruang ${i + 1}` }))
const ITEMS = ['Alpha', 'Bravo', 'Charlie', 'Delta'].map((label) => ({ id: label.toLowerCase(), label }))
const SOURCE = {
  bootstrap: () => ITEMS,
  search: (q: string) => ITEMS.filter((i) => i.label.toLowerCase().includes(q.toLowerCase())),
}

export interface Case { id: string; group: string; render: (k: Kit) => ReactNode; open?: 'selector' | 'typeahead'; typed?: string }

export const CASES: Case[] = [
  { id: 'ti-sm-ph', group: 'TextInput', render: (k) => <k.TextInput label="Nama" size="sm" value="" onChange={noop} placeholder="mis. Ganti UPS gedung A" /> },
  { id: 'ti-sm-val', group: 'TextInput', render: (k) => <k.TextInput label="Nama" size="sm" value="Server A" onChange={noop} /> },
  { id: 'ti-md-val', group: 'TextInput', render: (k) => <k.TextInput label="Nama tampil" size="md" value="Budi" onChange={noop} htmlName="name" /> },
  { id: 'ti-sm-hidden', group: 'TextInput', render: (k) => <k.TextInput label="Cari" isLabelHidden size="sm" value="" onChange={noop} placeholder="Cari…" /> },
  { id: 'ti-sm-desc', group: 'TextInput', render: (k) => <k.TextInput label="Alamat IP" size="sm" value="10.0.0.1" onChange={noop} description="Format IPv4" isRequired /> },
  { id: 'ti-sm-err', group: 'TextInput', render: (k) => <k.TextInput label="Judul" size="sm" value="" onChange={noop} isRequired status={{ type: 'error', message: 'Wajib diisi' }} /> },
  { id: 'ti-md-err-desc', group: 'TextInput', render: (k) => <k.TextInput label="Kata sandi" size="md" value="abc" onChange={noop} description="Minimal 8 karakter" status={{ type: 'error', message: 'Terlalu pendek' }} /> },
  { id: 'ti-sm-search', group: 'TextInput', render: (k) => <k.TextInput label="Cari perangkat" isLabelHidden size="sm" type="search" hasClear startIcon={<Search aria-hidden="true" size={16} />} value="" onChange={noop} placeholder="Cari perangkat…" /> },
  { id: 'ti-sm-search-val', group: 'TextInput', render: (k) => <k.TextInput label="Cari perangkat" isLabelHidden size="sm" type="search" hasClear startIcon={<Search aria-hidden="true" size={16} />} value="switch" onChange={noop} /> },
  { id: 'ti-md-search-val', group: 'TextInput', render: (k) => <k.TextInput label="Cari" isLabelHidden size="md" type="search" hasClear startIcon={<Search aria-hidden="true" size={16} />} value="ap lt2" onChange={noop} /> },
  { id: 'ti-sm-width', group: 'TextInput', render: (k) => <k.TextInput label="Port" size="sm" value="22" onChange={noop} width={120} inputMode="numeric" /> },

  { id: 'sel-sm-val', group: 'Selector', render: (k) => <k.Selector label="Gedung" size="sm" value="a" onChange={noop} options={OPTS} /> },
  { id: 'sel-sm-ph', group: 'Selector', render: (k) => <k.Selector label="Gedung" size="sm" value={undefined} onChange={noop} options={OPTS} placeholder="pilih tujuan" /> },
  { id: 'sel-md-val', group: 'Selector', render: (k) => <k.Selector label="Gedung" size="md" value="b" onChange={noop} options={OPTS} /> },
  { id: 'sel-sm-hidden', group: 'Selector', render: (k) => <k.Selector label="Gedung" isLabelHidden size="sm" value="c" onChange={noop} options={OPTS} width={220} /> },
  { id: 'sel-sm-ghost', group: 'Selector', render: (k) => <k.Selector label="Gedung" isLabelHidden variant="ghost" size="sm" value="a" onChange={noop} options={OPTS} width={180} /> },
  { id: 'sel-md-ghost', group: 'Selector', render: (k) => <k.Selector label="Gedung dan lantai" isLabelHidden variant="ghost" size="md" value="c" onChange={noop} options={OPTS} width={260} renderValue={() => <span>Rektorat · L2</span>} /> },
  { id: 'sel-sm-err', group: 'Selector', render: (k) => <k.Selector label="Peran" size="sm" value={undefined} onChange={noop} options={OPTS} isRequired status={{ type: 'error', message: 'Pilih salah satu' }} /> },
  { id: 'sel-sm-open', group: 'Selector', open: 'selector', render: (k) => <k.Selector label="Gedung" size="sm" value="a" onChange={noop} options={OPTS} /> },
  { id: 'sel-md-open', group: 'Selector', open: 'selector', render: (k) => <k.Selector label="Gedung" size="md" value="b" onChange={noop} options={OPTS} /> },
  { id: 'sel-search-open', group: 'Selector', open: 'selector', render: (k) => <k.Selector label="Ruangan" size="sm" hasSearch value="r1" onChange={noop} options={MANY} searchPlaceholder="Cari ruangan…" emptySearchText="Tidak ditemukan" /> },
  { id: 'sel-search-typed', group: 'Selector', open: 'selector', typed: 'ruang 1', render: (k) => <k.Selector label="Ruangan" size="sm" hasSearch value="r1" onChange={noop} options={MANY} searchPlaceholder="Cari ruangan…" emptySearchText="Tidak ditemukan" /> },
  { id: 'sel-search-empty', group: 'Selector', open: 'selector', typed: 'zzz', render: (k) => <k.Selector label="Ruangan" size="sm" hasSearch value="r1" onChange={noop} options={MANY} searchPlaceholder="Cari ruangan…" emptySearchText="Tidak ditemukan" /> },
  { id: 'sel-ghost-search-open', group: 'Selector', open: 'selector', render: (k) => <k.Selector label="Gedung" isLabelHidden variant="ghost" size="sm" value="a" onChange={noop} options={OPTS} hasSearch searchPlaceholder="Cari gedung…" emptySearchText="Gedung tidak ditemukan" width={180} /> },

  { id: 'cb-md-off', group: 'CheckboxInput', render: (k) => <k.CheckboxInput label="Baca saja (agen tidak bisa menyunting peta)" value={false} onChange={noop} /> },
  { id: 'cb-md-on', group: 'CheckboxInput', render: (k) => <k.CheckboxInput label="Baca saja" value onChange={noop} /> },
  { id: 'cb-sm-off', group: 'CheckboxInput', render: (k) => <k.CheckboxInput label="Port hampir penuh" size="sm" value={false} onChange={noop} /> },
  { id: 'cb-sm-on', group: 'CheckboxInput', render: (k) => <k.CheckboxInput label="Port hampir penuh" size="sm" value onChange={noop} /> },
  { id: 'cb-sm-dis', group: 'CheckboxInput', render: (k) => <k.CheckboxInput label="Tidak tersedia" size="sm" value={false} isDisabled onChange={noop} /> },
  { id: 'cb-sm-dis-on', group: 'CheckboxInput', render: (k) => <k.CheckboxInput label="Tidak tersedia" size="sm" value isDisabled onChange={noop} /> },

  { id: 'sw-sm-off', group: 'Switch', render: (k) => <k.Switch label="Snap" isLabelHidden size="sm" value={false} onChange={noop} /> },
  { id: 'sw-sm-on', group: 'Switch', render: (k) => <k.Switch label="Snap" isLabelHidden size="sm" value onChange={noop} /> },
  { id: 'sw-sm-dis', group: 'Switch', render: (k) => <k.Switch label="Snap" isLabelHidden size="sm" value isDisabled onChange={noop} /> },
  { id: 'sw-sm-label', group: 'Switch', render: (k) => <k.Switch label="Tembok 3D" size="sm" value onChange={noop} /> },

  { id: 'radio-role', group: 'RadioList', render: (k) => (
    <k.RadioList label="Peran" value="viewer" onChange={noop} htmlName="role">
      <k.RadioListItem value="viewer" label="Pemantau" description="Hanya melihat peta dan alarm" />
      <k.RadioListItem value="editor" label="Penyunting" description="Mengubah peta dan perangkat" />
      <k.RadioListItem value="admin" label="Admin" description="Mengelola pengguna dan token" />
    </k.RadioList>
  ) },

  { id: 'dt-sm-val', group: 'DateTimeInput', render: (k) => <k.DateTimeInput size="sm" label="Mulai" isRequired value="2026-12-17T10:00" onChange={noop} /> },
  { id: 'dt-sm-empty', group: 'DateTimeInput', render: (k) => <k.DateTimeInput size="sm" label="Selesai" isRequired value="" onChange={noop} /> },
  { id: 'dt-sm-err', group: 'DateTimeInput', render: (k) => <k.DateTimeInput size="sm" label="Selesai" isRequired value="2026-12-17T08:30" onChange={noop} status={{ type: 'error', message: 'Selesai harus setelah mulai' }} /> },

  { id: 'form-md', group: 'FormLayout', render: (k) => (
    <k.FormLayout>
      <k.TextInput label="Nama tampil" size="md" value="Budi" onChange={noop} />
      <k.TextInput label="Kata sandi" size="md" value="" onChange={noop} description="Minimal 8 karakter" />
    </k.FormLayout>
  ) },
  { id: 'form-sm', group: 'FormLayout', render: (k) => (
    <k.FormLayout>
      <k.TextInput label="Judul" size="sm" value="" onChange={noop} isRequired />
      <k.Selector label="Gedung" size="sm" value="a" onChange={noop} options={OPTS} />
      <k.DateTimeInput size="sm" label="Mulai" isRequired value="2026-12-17T10:00" onChange={noop} />
    </k.FormLayout>
  ) },

  { id: 'ta-closed', group: 'Typeahead', render: (k) => <k.Typeahead label="Cari" size="sm" searchSource={SOURCE} value={null} onChange={noop} placeholder="Ketik…" /> },
  { id: 'ta-open', group: 'Typeahead', open: 'typeahead', render: (k) => <k.Typeahead label="Cari" size="sm" searchSource={SOURCE} value={null} onChange={noop} placeholder="Ketik…" hasEntriesOnFocus /> },
  { id: 'ta-typed', group: 'Typeahead', open: 'typeahead', typed: 'l', render: (k) => <k.Typeahead label="Cari" size="sm" searchSource={SOURCE} value={null} onChange={noop} placeholder="Ketik…" emptySearchText="Tidak ada hasil" /> },
  { id: 'ta-empty', group: 'Typeahead', open: 'typeahead', typed: 'zzz', render: (k) => <k.Typeahead label="Cari" size="sm" searchSource={SOURCE} value={null} onChange={noop} placeholder="Ketik…" emptySearchText="Tidak ada hasil" /> },
]
