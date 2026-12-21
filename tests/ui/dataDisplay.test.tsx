/** @jest-environment @happy-dom/jest-environment */
import './setup'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  Avatar, BreadcrumbItem, Breadcrumbs, Card, EmptyState, Heading, initials, List, ListItem, MetadataList, MetadataListItem, Tab, TabList,
  Table, Text, Timestamp, formatRelative, pixel, proportional, useTableSortable, type TableColumn, type TableSortPlugin,
} from '../../src/ui/index'
import { columnWidths } from '../../src/ui/Table'

afterEach(cleanup)

type Row = { id: string; name: string; n: number }
const ROWS: Row[] = [{ id: 'a', name: 'Gedung A', n: 1 }, { id: 'b', name: 'Gedung B', n: 2 }, { id: 'c', name: 'Gedung C', n: 3 }]
const COLS: TableColumn<Row>[] = [
  { key: 'name', header: 'Nama', sortable: true, width: proportional(1), renderCell: (r) => r.name },
  { key: 'n', header: 'Jumlah', align: 'end', sortable: true, width: pixel(96), renderCell: (r) => r.n },
]

describe('Table', () => {
  it('header, baris, align end, garis antar baris (baris terakhir tanpa garis)', () => {
    const { container } = render(<Table data={ROWS} idKey="id" columns={COLS} density="compact" />)
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Nama', 'Jumlah'])
    expect(screen.getAllByRole('row')).toHaveLength(4)
    const th = screen.getByRole('columnheader', { name: 'Jumlah' })
    expect(th.className).toContain('text-end')
    expect(th.className).toContain('px-2')
    expect(th.className).toContain('border-line')
    const cells = container.querySelectorAll('tbody tr:last-child td')
    cells.forEach((c) => expect(c.className).not.toContain('border-b'))
    container.querySelectorAll('tbody tr:first-child td').forEach((c) => expect(c.className).toContain('border-b'))
  })
  it('density bawaan = kepala 40, baris 52, padding 16 (kolom pertama 24), angka tabular; idKey fungsi', () => {
    const { container } = render(<Table data={ROWS} idKey={(r) => `k${r.id}`} columns={COLS} />)
    const th = screen.getByRole('columnheader', { name: 'Nama' }).className
    for (const k of ['h-10', 'px-4', 'first:pl-6', 'text-caption', 'text-fg-subtle']) expect(th).toContain(k)
    expect(container.querySelector('td')!.className).toContain('h-13')
    expect(container.querySelector('table')!.className).toContain('tabular-nums slashed-zero')
  })
  it('emptyState menggantikan baris saat data kosong', () => {
    render(<Table data={[] as Row[]} idKey="id" columns={COLS} emptyState={<EmptyState isCompact title="Kosong" />} />)
    expect(screen.getByText('Kosong')).toBeTruthy()
    expect(screen.getAllByRole('row')).toHaveLength(2)
  })
  it('colgroup: pixel tetap, proportional calc() saat lebar belum terukur', () => {
    const { container } = render(<Table data={ROWS} idKey="id" columns={COLS} />)
    const cols = [...container.querySelectorAll('col')] as HTMLElement[]
    expect(cols[1]!.style.width).toBe('96px')
    expect(cols[0]!.style.width).toContain('calc')
  })

  describe('urut', () => {
    const run = (sort: TableSortPlugin<Row, string>['sort'], allowUnsortedState = false) => {
      const onSortChange = jest.fn()
      const Harness = () => {
        const plugin = useTableSortable<Row, string>({ sort, onSortChange, allowUnsortedState })
        return <Table data={ROWS} idKey="id" columns={COLS} plugins={{ sort: plugin }} />
      }
      render(<Harness />)
      return onSortChange
    }
    it('indikator dan aria-sort mengikuti state', () => {
      run([{ sortKey: 'n', direction: 'descending' }])
      expect(screen.getByRole('columnheader', { name: /Jumlah/ }).getAttribute('aria-sort')).toBe('descending')
      expect(screen.getByRole('columnheader', { name: /Nama/ }).getAttribute('aria-sort')).toBeNull()
      expect(screen.getByRole('columnheader', { name: /Jumlah/ }).querySelector('svg')!.getAttribute('class')).toContain('tabler-icon-arrow-down')
      expect(screen.getByRole('columnheader', { name: /Nama/ }).querySelector('svg')!.getAttribute('class')).toContain('tabler-icon-arrows-up-down')
    })
    it('klik: kolom baru naik, lalu turun, lalu naik lagi', () => {
      const f = run([{ sortKey: 'n', direction: 'descending' }])
      fireEvent.click(screen.getByRole('button', { name: /Nama/ }))
      expect(f).toHaveBeenLastCalledWith([{ sortKey: 'name', direction: 'ascending' }])
      fireEvent.click(screen.getByRole('button', { name: /Jumlah/ }))
      expect(f).toHaveBeenLastCalledWith([{ sortKey: 'n', direction: 'ascending' }])
    })
    it('allowUnsortedState: klik pada urutan turun mengosongkan; tanpa itu kembali naik', () => {
      const on = run([{ sortKey: 'n', direction: 'ascending' }], true)
      fireEvent.click(screen.getByRole('button', { name: /Jumlah/ }))
      expect(on).toHaveBeenLastCalledWith([{ sortKey: 'n', direction: 'descending' }])
      cleanup()
      const dn = run([{ sortKey: 'n', direction: 'descending' }], true)
      fireEvent.click(screen.getByRole('button', { name: /Jumlah/ }))
      expect(dn).toHaveBeenLastCalledWith([])
      cleanup()
      const off = run([{ sortKey: 'n', direction: 'descending' }], false)
      fireEvent.click(screen.getByRole('button', { name: /Jumlah/ }))
      expect(off).toHaveBeenLastCalledWith([{ sortKey: 'n', direction: 'ascending' }])
    })
    it('tombol header bisa diaktifkan papan ketik (button native)', () => {
      run([])
      const b = screen.getByRole('button', { name: /Nama/ })
      expect(b.tagName).toBe('BUTTON')
      expect(b.getAttribute('type')).toBe('button')
    })
    it('kolom tidak aktif: petunjuk urut hanya saat disorot/fokus tanpa geser tata letak', () => {
      run([{ sortKey: 'n', direction: 'descending' }])
      const icon = (name: RegExp) => screen.getByRole('button', { name }).querySelector('svg')!.parentElement!.className
      expect(icon(/Nama/)).toContain('opacity-0')
      expect(icon(/Nama/)).toContain('group-hover:opacity-100')
      expect(icon(/Jumlah/)).toContain('opacity-100')
    })
    it('tanpa plugin atau tanpa sortable: header polos', () => {
      render(<Table data={ROWS} idKey="id" columns={COLS} />)
      expect(screen.queryByRole('button')).toBeNull()
    })
  })
})

describe('columnWidths', () => {
  it('equal share tanpa min; pixel dikurangkan', () => {
    expect(columnWidths([{ type: 'proportional', value: 1 }, { type: 'proportional', value: 1 }], 400)).toEqual([200, 200])
    expect(columnWidths([proportional(1, { minWidth: 0 }), pixel(100)], 400)).toEqual([300, 100])
  })
  it('bobot 2:1 pada sisa lebar', () => {
    const w = columnWidths([proportional(2, { minWidth: 0 }), pixel(128), proportional(1, { minWidth: 0 })], 688)
    expect(w[1]).toBe(128)
    expect(w[0]).toBeCloseTo(373.33, 1)
    expect(w[2]).toBeCloseTo(186.67, 1)
  })
  it('minWidth menahan kolom dan sisa dibagi ulang', () => {
    expect(columnWidths([proportional(1, { minWidth: 112 }), pixel(168), pixel(88), pixel(88)], 358)).toEqual([112, 168, 88, 88])
    expect(columnWidths([proportional(2), pixel(128), proportional(1, { minWidth: 120 })], 358)).toEqual([240, 128, 120])
  })
  it('proportional() bawaan minWidth = 120 per bobot', () => {
    expect(proportional(2)).toEqual({ type: 'proportional', value: 2, minWidth: 240 })
    expect(proportional(1, { minWidth: 112 }).type === 'proportional' && proportional(1, { minWidth: 112 }).minWidth).toBe(112)
    expect(pixel(88)).toEqual({ type: 'pixel', value: 88 })
  })
})

describe('TabList', () => {
  const Tabs = ({ onChange = () => {}, value = 'a' }: { onChange?: (v: string) => void; value?: string }) => (
    <TabList value={value} onChange={onChange} aria-label="Bagian">
      <Tab value="a" label="Aktif" endContent={<span>12</span>} panelId="panel" />
      <Tab value="b" label="Riwayat" />
      <Tab value="c" label="Pemeliharaan" />
    </TabList>
  )
  const state = () => screen.getAllByRole('tab').map((t) => `${t.getAttribute('aria-selected')}/${t.tabIndex}${document.activeElement === t ? '*' : ''}`)

  it('peran, label, aria-controls, tabindex bergulir', () => {
    render(<Tabs />)
    expect(screen.getByRole('tablist', { name: 'Bagian' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Aktif/ }).getAttribute('aria-controls')).toBe('panel')
    expect(state()).toEqual(['true/0', 'false/-1', 'false/-1'])
    expect(screen.getByText('12')).toBeTruthy()
  })
  it('panah menggeser fokus (bergulir) tanpa memilih; Home/End', () => {
    const onChange = jest.fn()
    render(<Tabs onChange={onChange} />)
    const [a] = screen.getAllByRole('tab')
    a!.focus()
    fireEvent.keyDown(a!, { key: 'ArrowRight' })
    expect(state()).toEqual(['true/-1', 'false/0*', 'false/-1'])
    fireEvent.keyDown(document.activeElement!, { key: 'End' })
    expect(state()).toEqual(['true/-1', 'false/-1', 'false/0*'])
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(state()).toEqual(['true/0*', 'false/-1', 'false/-1'])
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
    expect(state()).toEqual(['true/-1', 'false/-1', 'false/0*'])
    fireEvent.keyDown(document.activeElement!, { key: 'Home' })
    expect(state()[0]).toBe('true/0*')
    expect(onChange).not.toHaveBeenCalled()
  })
  it('klik (juga Enter/Spasi pada button) memilih', () => {
    const onChange = jest.fn()
    render(<Tabs onChange={onChange} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Riwayat' }))
    expect(onChange).toHaveBeenCalledWith('b')
  })
  it('label kembar tak terlihat menjaga lebar; indikator hanya pada tab terpilih', () => {
    render(<Tabs />)
    const tab = screen.getByRole('tab', { name: /Aktif/ })
    expect(tab.querySelectorAll('span[aria-hidden="true"].invisible')).toHaveLength(1)
    const ind = (el: HTMLElement) => el.querySelector('span[aria-hidden="true"]')!.className
    expect(ind(tab)).toContain('opacity-100')
    expect(ind(screen.getByRole('tab', { name: 'Riwayat' }))).not.toContain('opacity-100')
    expect(ind(tab)).toContain('bg-surface-active')
  })
  it('rupa contained dan underline; count dan ikon', () => {
    const { rerender } = render(<TabList value="a" onChange={() => {}} variant="contained" aria-label="Akses"><Tab value="a" label="Pengguna" count={7} icon={<svg data-testid="ti" />} /><Tab value="b" label="Peran" /></TabList>)
    expect(screen.getByRole('tablist').className).toContain('bg-surface-subtle')
    const ind = (el: HTMLElement) => el.querySelector('span[aria-hidden="true"]')!.className
    expect(ind(screen.getByRole('tab', { name: /Pengguna/ }))).toContain('bg-surface')
    expect(screen.getByText('7').className).toContain('text-fg-subtle')
    expect(screen.getByTestId('ti')).toBeTruthy()
    rerender(<TabList value="a" onChange={() => {}} variant="underline" aria-label="Notif"><Tab value="a" label="Semua" /><Tab value="b" label="Alarm" /></TabList>)
    expect(ind(screen.getByRole('tab', { name: 'Semua' }))).toContain('bg-action')
  })
  it('tab pill tanpa garis (mockup tab detail perangkat)', () => {
    render(<Tabs />)
    expect(screen.getByRole('tab', { name: 'Riwayat' }).className).not.toMatch(/\bborder\b/)
  })
  it('Tab di luar TabList melempar', () => {
    const e = console.error
    console.error = () => {}
    expect(() => render(<Tab value="x" label="x" />)).toThrow()
    console.error = e
  })
})

describe('Timestamp', () => {
  const now = Date.UTC(2026, 11, 17, 4, 26, 0)
  const rel = (sec: number) => formatRelative(now + sec * 1000, now)
  it('relatif id-ID: ambang detik, menit, jam, hari, bulan, tahun', () => {
    expect(rel(0)).toBe('sekarang')
    expect(rel(-9)).toBe('sekarang')
    expect(rel(-10)).toBe('10 detik yang lalu')
    expect(rel(-59)).toBe('59 detik yang lalu')
    expect(rel(-60)).toBe('1 menit yang lalu')
    expect(rel(-119)).toBe('1 menit yang lalu')
    expect(rel(-3599)).toBe('59 menit yang lalu')
    expect(rel(-3600)).toBe('1 jam yang lalu')
    expect(rel(-23 * 3600)).toBe('23 jam yang lalu')
    expect(rel(-30 * 3600)).toBe('kemarin')
    expect(rel(-3 * 86400)).toBe('3 hari yang lalu')
    expect(rel(-29 * 86400)).toBe('29 hari yang lalu')
    expect(rel(-31 * 86400)).toBe('1 bulan yang lalu')
    expect(rel(-364 * 86400)).toBe('12 bulan yang lalu')
    expect(rel(-400 * 86400)).toBe('1 tahun yang lalu')
    expect(rel(-800 * 86400)).toBe('2 tahun yang lalu')
    expect(rel(90)).toBe('dalam 1 menit')
  })
  it('<time dateTime> dari detik Unix atau ISO; tooltip membuat time fokus', () => {
    const { container, rerender } = render(<Timestamp value={1_800_000_000} />)
    const t = container.querySelector('time')!
    expect(t.getAttribute('dateTime')).toBe('2027-01-15T08:00:00.000Z')
    expect(t.tabIndex).toBe(0)
    rerender(<Timestamp value="2027-01-15T08:00:00Z" hasTooltip={false} />)
    expect(container.querySelector('time')!.getAttribute('dateTime')).toBe('2027-01-15T08:00:00.000Z')
    expect(container.querySelector('time')!.getAttribute('tabindex')).toBeNull()
  })
  it('date_time: "17 Des 2026, 4.26" (zona browser)', () => {
    const { container } = render(<Timestamp value={now / 1000} format="date_time" hasTooltip={false} />)
    expect(container.querySelector('time')!.textContent).toMatch(/^17 Des 2026, \d{1,2}\.\d{2}$/)
  })
  it('nilai tak valid tidak dirender', () => {
    const { container } = render(<Timestamp value="bukan tanggal" />)
    expect(container.firstChild).toBeNull()
  })
})

describe('Avatar', () => {
  it('inisial: huruf pertama kata pertama dan terakhir, kapital', () => {
    expect(initials('Bahar Putra')).toBe('BP')
    expect(initials('Ani Budi Citra')).toBe('AC')
    expect(initials('admin')).toBe('A')
    expect(initials('e2e-admin')).toBe('E')
    expect(initials('édith piaf')).toBe('ÉP')
    expect(initials('   ')).toBe('')
  })
  it('role img + label; ukuran sm/md/lg; kosong = ikon pengguna', () => {
    const { container, rerender } = render(<Avatar name="Bahar Putra" size="sm" />)
    const img = screen.getByRole('img', { name: 'Bahar Putra' })
    expect(img.className).toContain('size-6')
    expect(img.className).toContain('rounded-full')
    expect(img.textContent).toBe('BP')
    rerender(<Avatar name="Bahar Putra" size="lg" />)
    expect(screen.getByRole('img').className).toContain('size-12')
    rerender(<Avatar name=" " size="md" />)
    expect(container.querySelector('svg')).toBeTruthy()
  })
})

describe('Text, Heading, Card', () => {
  it('Text: tipe, warna, bobot, angka tabular', () => {
    const { container } = render(<Text type="supporting" color="secondary" weight="emphasis" hasTabularNumbers>x</Text>)
    const c = (container.firstElementChild as HTMLElement).className
    for (const k of ['text-caption', 'text-fg-muted', 'font-emphasis', 'tabular-nums']) expect(c).toContain(k)
    expect((container.firstElementChild as HTMLElement).tagName).toBe('SPAN')
  })
  it('Heading: level jadi h1/h2, ukuran eksplisit', () => {
    render(<><Heading level={1} size="page">Satu</Heading><Heading level={2} size="detail">Dua</Heading></>)
    expect(screen.getByRole('heading', { level: 1 }).className).toContain('text-heading')
    expect(screen.getByRole('heading', { level: 2 }).className).toContain('text-heading')
  })
  it('Card: padding 4 = p-4, garis hairline, sudut 16, tanpa bayangan', () => {
    const { container } = render(<Card padding={4}>isi</Card>)
    const c = (container.firstElementChild as HTMLElement).className
    for (const k of ['p-4', 'rounded-card', 'bg-surface', 'border-line']) expect(c).toContain(k)
    expect(c).not.toContain('shadow')
  })
  it('Card: kepala judul + sub + aksi, kaki 44 bergaris atas', () => {
    const { container } = render(<Card padding={0} title="Perangkat" description="12 aktif" action={<button>Lihat</button>} footer="Diperbarui">isi</Card>)
    expect(screen.getByText('Perangkat').className).toContain('text-body')
    expect(screen.getByText('12 aktif').className).toContain('text-caption')
    expect(screen.getByRole('button', { name: 'Lihat' })).toBeTruthy()
    const foot = screen.getByText('Diperbarui')
    for (const k of ['min-h-11', 'border-t']) expect(foot.className).toContain(k)
    expect(container.textContent).toContain('isi')
  })
})

describe('MetadataList, List, Breadcrumbs', () => {
  it('MetadataList: dl dengan lebar kolom label; item = dt + dd', () => {
    const { container } = render(<MetadataList label={{ position: 'start', width: '9rem' }}><MetadataListItem label="Peran">Core</MetadataListItem></MetadataList>)
    const dl = container.querySelector('dl')!
    expect(dl.style.gridTemplateColumns).toBe('9rem minmax(0, 1fr)')
    expect(dl.querySelector('dt')!.textContent).toBe('Peran')
    expect(dl.querySelector('dd')!.textContent).toBe('Core')
  })
  it('List: baris tombol dengan deskripsi dan endContent; garis antar baris', () => {
    const onClick = jest.fn()
    const { container } = render(<List hasDividers edge="padded"><ListItem label="Gedung A" description="2 lantai" endContent={<b>2 mati</b>} onClick={onClick} /><ListItem label="Gedung B" /></List>)
    expect(container.querySelector('ul')!.className).toContain('divide-y')
    fireEvent.click(screen.getByRole('button', { name: /Gedung A/ }))
    expect(onClick).toHaveBeenCalled()
    expect(screen.getByText('2 mati')).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })
  it('Breadcrumbs: nav berlabel, pemisah kecuali item pertama, item terakhir aria-current', () => {
    const { container } = render(
      <Breadcrumbs label="Breadcrumb" separator={<i>/</i>}>
        <BreadcrumbItem href="/a">A</BreadcrumbItem>
        <BreadcrumbItem href="/b">B</BreadcrumbItem>
        <BreadcrumbItem isCurrent>C</BreadcrumbItem>
      </Breadcrumbs>,
    )
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeTruthy()
    expect(container.querySelectorAll('i')).toHaveLength(2)
    expect(screen.getByText('C').getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'A' }).getAttribute('href')).toBe('/a')
    expect(screen.queryByRole('link', { name: 'C' })).toBeNull()
  })
})

describe('EmptyState: ukuran normal dan ringkas', () => {
  it('normal: tinggi min 280, padding 48/32, ikon dalam lingkaran 48, judul 16/24, deskripsi 13/20; ringkas: 16, jarak 8, judul 14/20 dan deskripsi 12/16', () => {
    const { container, rerender } = render(<EmptyState icon={<svg />} title="T" description="D" actions={<i />} />)
    const root = () => container.firstElementChild as HTMLElement
    for (const k of ['min-h-70', 'px-8', 'py-12']) expect(root().className).toContain(k)
    for (const k of ['size-12', 'rounded-full', 'bg-surface-subtle']) expect(container.querySelector('svg')!.parentElement!.className).toContain(k)
    expect(screen.getByText('T').className).toContain('text-body')
    expect(screen.getByText('D').className).toContain('text-caption')
    rerender(<EmptyState title="T" description="D" isCompact />)
    for (const k of ['gap-2', 'p-4']) expect(root().className).toContain(k)
    expect(screen.getByText('T').className).toContain('text-body')
    expect(screen.getByText('D').className).toContain('text-caption')
  })
})
