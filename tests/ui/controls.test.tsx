/** @jest-environment @happy-dom/jest-environment */
import './setup'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Button, CheckboxInput, FilterChip, IconButton, RadioList, RadioListItem, SegmentedControl, SegmentedControlItem, Selector, StatusLabel, Switch, TextInput, ToggleButton } from '../../src/ui/index'
import '../../src/ui/types.check'

afterEach(cleanup)
const icon = <svg data-testid="ic" />

describe('Button', () => {
  it.each([
    ['sm', 'h-8', 'coarse:h-11', 'text-caption'],
    ['md', 'h-10', 'coarse:h-11', 'text-body'],
    ['lg', 'h-12', undefined, 'text-body'],
  ] as const)('size %s', (size, h, coarse, text) => {
    render(<Button label="Simpan" variant="primary" size={size} />)
    const b = screen.getByRole('button', { name: 'Simpan' })
    const cls = b.className.split(' ')
    expect(cls).toContain(h)
    if (coarse) expect(cls).toContain(coarse)
    else expect(b.className).not.toContain('coarse:h-11')
    expect(cls).toContain(text)
    expect(cls).toContain('rounded-pill')
  })
  it.each([
    ['sm', 'ps-3', 'pe-3', 'ps-2'],
    ['md', 'ps-4', 'pe-4', 'ps-3'],
    ['lg', 'ps-5', 'pe-5', 'ps-4'],
  ] as const)('padding %s 12/16/20, sisi ikon dikurangi 4', (size, ps, pe, psIcon) => {
    const { rerender } = render(<Button label="x" variant="secondary" size={size} />)
    const cls = () => screen.getByRole('button').className.split(' ')
    expect(cls()).toEqual(expect.arrayContaining([ps, pe]))
    rerender(<Button label="x" variant="secondary" size={size} icon={icon} />)
    expect(cls()).toEqual(expect.arrayContaining([psIcon, pe]))
  })
  it.each([
    ['primary', ['bg-action', 'text-on-action', 'hover:not-aria-disabled:bg-action-hover', 'active:not-aria-disabled:bg-action/75']],
    ['secondary', ['border-line-strong', 'bg-surface', 'text-fg']],
    ['ghost', ['bg-transparent', 'text-fg']],
    ['destructive', ['bg-status-danger', 'text-on-danger', 'focus-visible:ring-status-danger']],
  ] as const)('variant %s', (variant, classes) => {
    render(<Button label="x" variant={variant} size="sm" />)
    expect(screen.getByRole('button').className.split(' ')).toEqual(expect.arrayContaining([...classes]))
  })
  it('fokus papan ketik: cincin aksen 2 dengan jarak 2', () => {
    render(<Button label="x" variant="primary" size="md" />)
    expect(screen.getByRole('button').className.split(' ')).toEqual(expect.arrayContaining(['focus-visible:ring-2', 'focus-visible:ring-interactive', 'focus-visible:ring-offset-2', 'focus-visible:ring-offset-canvas']))
  })
  it('memuat dengan ikon: pemuat menggantikan ikon, label tetap terlihat', () => {
    render(<Button label="Masuk" variant="primary" size="lg" icon={icon} isLoading />)
    const b = screen.getByRole('button')
    expect(screen.queryByTestId('ic')).toBeNull()
    expect(b.querySelector('svg')!.getAttribute('class')).not.toContain('absolute')
    expect(screen.getByText('Masuk').className).not.toContain('invisible')
  })
  it('klik, disabled, loading', () => {
    const onClick = jest.fn()
    const { rerender } = render(<Button label="x" variant="secondary" size="sm" onClick={onClick} />)
    fireEvent.click(screen.getByRole('button'))
    expect(onClick).toHaveBeenCalledTimes(1)
    rerender(<Button label="x" variant="secondary" size="sm" onClick={onClick} isDisabled />)
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button'))
    expect(onClick).toHaveBeenCalledTimes(1)
    // Memuat: tetap di urutan Tab, aria-disabled + aria-busy, klik tidak diteruskan, label tetap di DOM (lebar tetap)
    rerender(<Button label="x" variant="secondary" size="sm" isLoading onClick={onClick} />)
    const l = screen.getByRole('button')
    expect(l.getAttribute('aria-busy')).toBe('true')
    expect(l.getAttribute('aria-disabled')).toBe('true')
    expect(l.textContent).toBe('x')
    fireEvent.click(l)
    expect(onClick).toHaveBeenCalledTimes(1)
  })
  it('ikon di kiri label, endContent di kanan', () => {
    render(<Button label="Cari" variant="secondary" size="sm" icon={icon} endContent={<i data-testid="end" />} />)
    const kids = Array.from(screen.getByRole('button').children).map((c) => c.querySelector('[data-testid]')?.getAttribute('data-testid') ?? c.textContent)
    expect(kids).toEqual(['ic', 'Cari', 'end'])
  })
  it('type bawaan button, submit diteruskan', () => {
    const { rerender } = render(<Button label="x" variant="primary" size="md" />)
    expect(screen.getByRole('button').getAttribute('type')).toBe('button')
    rerender(<Button label="x" variant="primary" size="md" type="submit" />)
    expect(screen.getByRole('button').getAttribute('type')).toBe('submit')
  })
  it('href + as: tautan; disabled = aria-disabled tanpa href', () => {
    const Link = ({ href, children, ...r }: { href?: string; children?: React.ReactNode }) => <a data-custom href={href} {...r}>{children}</a>
    const { rerender } = render(<Button label="Semua" variant="ghost" size="sm" href="/alarm" as={Link} />)
    const a = screen.getByRole('link', { name: 'Semua' })
    expect(a.getAttribute('href')).toBe('/alarm')
    expect(a.hasAttribute('data-custom')).toBe(true)
    rerender(<Button label="Semua" variant="ghost" size="sm" href="/alarm" as={Link} isDisabled />)
    const d = screen.getByText('Semua').closest('a')!
    expect(d.getAttribute('aria-disabled')).toBe('true')
    expect(d.hasAttribute('href')).toBe(false)
  })
  it('width inline', () => {
    render(<Button label="x" variant="primary" size="md" width="100%" />)
    expect(screen.getByRole('button').style.width).toBe('100%')
  })
})

describe('Button keadaan', () => {
  it('focusable papan ketik; disabled keluar dari urutan fokus', () => {
    const { rerender } = render(<Button label="Simpan" variant="primary" size="md" />)
    const b = screen.getByRole('button')
    b.focus()
    expect(document.activeElement).toBe(b)
    rerender(<Button label="Simpan" variant="primary" size="md" isDisabled />)
    expect(b.className.split(' ')).toEqual(expect.arrayContaining(['disabled:bg-surface-subtle', 'disabled:text-fg-disabled']))
    expect((b as HTMLButtonElement).disabled).toBe(true)
  })
  it('isIconOnly: label jadi aria-label', () => {
    render(<Button label="Tambah" variant="ghost" size="sm" icon={icon} isIconOnly />)
    expect(screen.getByRole('button', { name: 'Tambah' }).textContent).toBe('')
  })
  it('tautan disabled keluar dari urutan Tab dan tampil nonaktif', () => {
    render(<Button label="Buka" variant="secondary" size="sm" href="/x" isDisabled />)
    const a = screen.getByText('Buka').closest('a')!
    expect(a.getAttribute('tabindex')).toBe('-1')
    expect(a.className).toContain('aria-disabled:bg-surface-subtle')
  })
})

describe('IconButton', () => {
  it('label jadi aria-label, tanpa teks terlihat', () => {
    render(<IconButton label="Layar penuh" variant="ghost" size="sm" icon={icon} />)
    const b = screen.getByRole('button', { name: 'Layar penuh' })
    expect(b.textContent).toBe('')
    expect(b.className.split(' ')).toEqual(expect.arrayContaining(['w-8', 'h-8', 'text-fg-muted']))
  })
  it.each([
    ['sm', 'w-8', 'h-8', 'size-4'],
    ['md', 'w-10', 'h-10', 'size-5'],
    ['lg', 'w-12', 'h-12', 'size-5'],
  ] as const)('kotak %s, ikon 16/20', (size, w, h, box) => {
    render(<IconButton label="Tema" variant="secondary" size={size} icon={icon} />)
    const b = screen.getByRole('button', { name: 'Tema' })
    expect(b.className.split(' ')).toEqual(expect.arrayContaining([w, h, 'border-line-strong']))
    expect(screen.getByTestId('ic').parentElement!.className).toContain(box)
  })
  it('penanda titik 8 dan angka (99+), tidak dibacakan', () => {
    const { rerender } = render(<IconButton label="Notifikasi" variant="ghost" size="md" icon={icon} indicator={{ type: 'dot' }} />)
    const b = screen.getByRole('button', { name: 'Notifikasi' })
    const dot = b.querySelector('span[aria-hidden="true"].absolute')!
    expect(dot.className.split(' ')).toEqual(expect.arrayContaining(['size-2', 'bg-status-danger-dot', 'ring-2', 'ring-canvas']))
    rerender(<IconButton label="Notifikasi, 120 belum dibaca" variant="ghost" size="md" icon={icon} indicator={{ type: 'count', value: 120 }} />)
    const n = screen.getByRole('button', { name: 'Notifikasi, 120 belum dibaca' }).querySelector('span[aria-hidden="true"].absolute')!
    expect(n.textContent).toBe('99+')
    expect(n.className.split(' ')).toEqual(expect.arrayContaining(['h-4', 'min-w-4', 'ring-2']))
  })
  it('tooltip muncul saat fokus papan ketik', async () => {
    render(<IconButton label="Tutup" variant="ghost" size="md" icon={icon} />)
    fireEvent.focus(screen.getByRole('button'))
    expect((await screen.findAllByText('Tutup')).length).toBeGreaterThan(0)
  })
  it('disabled', () => {
    render(<IconButton label="x" variant="secondary" size="md" icon={icon} isDisabled />)
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('ToggleButton', () => {
  it('aria-pressed + onPressedChange', () => {
    const on = jest.fn()
    const { rerender } = render(<ToggleButton label="Label kabel" size="sm" isPressed={false} onPressedChange={on} />)
    const b = screen.getByRole('button', { name: 'Label kabel' })
    expect(b.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(b)
    expect(on).toHaveBeenCalledWith(true)
    rerender(<ToggleButton label="Label kabel" size="sm" isPressed onPressedChange={on} />)
    expect(b.getAttribute('aria-pressed')).toBe('true')
    expect(b.className).toContain('aria-pressed:bg-surface-active')
    fireEvent.click(b)
    expect(on).toHaveBeenLastCalledWith(false)
  })
  it('ukuran dan disabled', () => {
    render(<ToggleButton label="x" size="md" isPressed={false} onPressedChange={() => {}} isDisabled />)
    const b = screen.getByRole('button') as HTMLButtonElement
    expect(b.className.split(' ')).toContain('h-10')
    expect(b.disabled).toBe(true)
  })
})

const seg = (value: string, onChange: (v: string) => void, size: 'sm' | 'md' | 'lg' = 'sm') => (
  <SegmentedControl label="Kecepatan" size={size} value={value} onChange={onChange}>
    <SegmentedControlItem value="1" label="1x" />
    <SegmentedControlItem value="10" label="10x" />
    <SegmentedControlItem value="60" label="60x" />
  </SegmentedControl>
)

describe('ToggleButton keadaan', () => {
  it('memuat: aria-busy, klik tidak mengubah, label tetap ada; isIconOnly = aria-label', () => {
    const on = jest.fn()
    const { rerender } = render(<ToggleButton label="Putar ulang" size="sm" isPressed={false} onPressedChange={on} isLoading />)
    const b = screen.getByRole('button')
    expect(b.getAttribute('aria-busy')).toBe('true')
    fireEvent.click(b)
    expect(on).not.toHaveBeenCalled()
    rerender(<ToggleButton label="Lantai" size="sm" isPressed={false} onPressedChange={on} isIconOnly icon={icon} />)
    expect(screen.getByRole('button', { name: 'Lantai' }).textContent).toBe('')
  })
  it('lebar tetap: salinan tebal tak terlihat ada di DOM', () => {
    render(<ToggleButton label="Lantai" size="sm" isPressed={false} onPressedChange={() => {}} />)
    expect(screen.getAllByText('Lantai')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Lantai' })).toBeTruthy()
  })
})

describe('SegmentedControl', () => {
  it('grup berlabel, satu pilihan, ukuran', () => {
    render(seg('10', () => {}))
    const g = screen.getByRole('radiogroup', { name: 'Kecepatan' })
    expect(g.className.split(' ')).toEqual(expect.arrayContaining(['h-8', 'coarse:h-11', 'p-1', 'bg-surface-subtle']))
    expect(screen.getByRole('radio', { name: '10x' }).className.split(' ')).toEqual(expect.arrayContaining(['h-6', 'aria-checked:bg-action', 'aria-checked:text-on-action']))
    expect(screen.getByRole('radio', { name: '10x' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('radio', { name: '1x' }).getAttribute('aria-checked')).toBe('false')
  })
  it('klik memilih; klik segmen aktif tidak mengosongkan', () => {
    const on = jest.fn()
    render(seg('10', on))
    fireEvent.click(screen.getByRole('radio', { name: '60x' }))
    expect(on).toHaveBeenCalledWith('60')
    on.mockClear()
    fireEvent.click(screen.getByRole('radio', { name: '10x' }))
    expect(on).not.toHaveBeenCalled()
  })
  it('panah memindahkan fokus, klik memilih', async () => {
    const on = jest.fn()
    render(seg('1', on))
    const [a, b] = [screen.getByRole('radio', { name: '1x' }), screen.getByRole('radio', { name: '10x' })]
    a.focus()
    fireEvent.keyDown(a, { key: 'ArrowRight' })
    await waitFor(() => expect(document.activeElement).toBe(b))
    fireEvent.click(b)
    expect(on).toHaveBeenCalledWith('10')
  })
  it('isLabelHidden memakai aria-label; layout fill; disabled', () => {
    render(
      <SegmentedControl label="Tema" size="md" value="a" onChange={() => {}} layout="fill" isDisabled>
        <SegmentedControlItem value="a" label="Terang" isLabelHidden icon={icon} />
        <SegmentedControlItem value="b" label="Gelap" isLabelHidden icon={icon} />
      </SegmentedControl>,
    )
    expect(screen.getByRole('radiogroup').className).toContain('w-full')
    expect(screen.getByRole('radio', { name: 'Terang' }).textContent).toBe('')
    expect((screen.getByRole('radio', { name: 'Gelap' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('SegmentedControl ukuran', () => {
  it.each([
    ['md', 'h-10', 'h-8'],
    ['lg', 'h-12', 'h-10'],
  ] as const)('%s: wadah %s, segmen %s (wadah - 8)', (size, root, item) => {
    render(seg('1', () => {}, size))
    expect(screen.getByRole('radiogroup').className.split(' ')).toContain(root)
    expect(screen.getByRole('radio', { name: '1x' }).className.split(' ')).toContain(item)
  })
})

describe('SegmentedControl item', () => {
  it('item disabled tidak memilih; segmen kembali ke nilai kontrol', () => {
    const on = jest.fn()
    render(
      <SegmentedControl label="Mode" size="sm" value="a" onChange={on}>
        <SegmentedControlItem value="a" label="A" />
        <SegmentedControlItem value="b" label="B" isDisabled />
      </SegmentedControl>,
    )
    expect((screen.getByRole('radio', { name: 'B' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: 'B' }))
    expect(on).not.toHaveBeenCalled()
  })
  it('layout fill: item tumbuh; hug: tidak', () => {
    const { rerender } = render(
      <SegmentedControl label="Mode" size="sm" value="a" onChange={() => {}} layout="fill"><SegmentedControlItem value="a" label="A" /></SegmentedControl>,
    )
    expect(screen.getByRole('radio').className).toContain('grow')
    rerender(<SegmentedControl label="Mode" size="sm" value="a" onChange={() => {}}><SegmentedControlItem value="a" label="A" /></SegmentedControl>)
    expect(screen.getByRole('radio').className).not.toContain('grow')
  })
})

describe('Switch, Checkbox, Radio (token B)', () => {
  const track = (c: HTMLElement) => c.querySelector('div[aria-hidden="true"]') as HTMLElement
  it.each([
    ['sm', ['h-4', 'w-7'], 'size-3'],
    ['md', ['h-5', 'w-8'], 'size-4'],
  ] as const)('switch %s: jalur dan kenop', (size, trk, knob) => {
    const { container, rerender } = render(<Switch label="Label" size={size} value={false} onChange={() => {}} />)
    expect(track(container).className.split(' ')).toEqual(expect.arrayContaining([...trk, 'bg-line-strong']))
    expect((track(container).firstElementChild as HTMLElement).className.split(' ')).toEqual(expect.arrayContaining([knob, 'bg-control-knob']))
    rerender(<Switch label="Label" size={size} value onChange={() => {}} />)
    expect(track(container).className).toContain('bg-action')
    expect((track(container).firstElementChild as HTMLElement).className.split(' ')).toEqual(expect.arrayContaining(['translate-x-3', 'bg-on-action']))
  })
  it('checkbox 16 radius 4, tercentang tinta; nonaktif pudar 40', () => {
    const { container, rerender } = render(<CheckboxInput label="Ingat" size="md" value onChange={() => {}} />)
    const box = container.querySelector('span[aria-hidden="true"]') as HTMLElement
    expect(box.className.split(' ')).toEqual(expect.arrayContaining(['size-4', 'rounded-badge', 'bg-action', 'border-action']))
    rerender(<CheckboxInput label="Ingat" size="md" value onChange={() => {}} isDisabled />)
    expect((container.firstElementChild as HTMLElement).className).toContain('opacity-40')
  })
  it('radio 16, titik 6; klik label memilih', () => {
    const on = jest.fn()
    const { container } = render(<RadioList label="Peran" value="a" onChange={on}><RadioListItem value="a" label="Viewer" /><RadioListItem value="b" label="Editor" /></RadioList>)
    const circle = container.querySelector('span[aria-hidden="true"]') as HTMLElement
    expect(circle.className.split(' ')).toEqual(expect.arrayContaining(['size-4', 'rounded-full', 'bg-action']))
    expect((circle.firstElementChild as HTMLElement).className).toContain('size-1.5')
    fireEvent.click(screen.getByText('Editor'))
    expect(on).toHaveBeenCalledWith('b')
  })
})

describe('TextInput', () => {
  it('label terhubung, onChange string, ukuran', () => {
    const on = jest.fn()
    render(<TextInput label="Nama" size="sm" value="" onChange={on} placeholder="mis. A" />)
    const i = screen.getByLabelText('Nama')
    fireEvent.change(i, { target: { value: 'abc' } })
    expect(on).toHaveBeenCalledWith('abc')
    expect(i.parentElement!.className.split(' ')).toContain('h-8')
    expect(i.parentElement!.className).toContain('coarse:h-11')
  })
  it('isLabelHidden tetap bernama aksesibel', () => {
    render(<TextInput label="Cari" isLabelHidden size="md" value="" onChange={() => {}} type="search" />)
    expect(screen.getByRole('searchbox', { name: 'Cari' })).toBeTruthy()
    expect(screen.getByText('Cari').className).toContain('sr-only')
  })
  it('status error: aria-invalid + pesan terhubung', () => {
    render(<TextInput label="Email" size="md" value="x" onChange={() => {}} status={{ type: 'error', message: 'Tidak valid' }} description="Bantuan" />)
    const i = screen.getByLabelText('Email')
    expect(i.getAttribute('aria-invalid')).toBe('true')
    const ids = i.getAttribute('aria-describedby')!.split(' ')
    expect(ids.map((id) => document.getElementById(id)!.textContent)).toEqual(['Bantuan', 'Tidak valid'])
  })
  it('hasClear mengosongkan; onEnter; htmlName; disabled', () => {
    const on = jest.fn()
    const enter = jest.fn()
    const { rerender } = render(<TextInput label="Q" size="sm" value="abc" onChange={on} hasClear onEnter={enter} htmlName="q" />)
    fireEvent.click(screen.getByRole('button', { name: 'Hapus Q' }))
    expect(on).toHaveBeenCalledWith('')
    const i = screen.getByLabelText('Q') as HTMLInputElement
    fireEvent.keyDown(i, { key: 'Enter' })
    expect(enter).toHaveBeenCalledTimes(1)
    expect(i.name).toBe('q')
    rerender(<TextInput label="Q" size="sm" value="abc" onChange={on} hasClear isDisabled />)
    expect((screen.getByLabelText('Q') as HTMLInputElement).disabled).toBe(true)
  })
})

const OPTS = [{ value: '', label: 'Bawaan' }, { value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }]

describe('Selector', () => {
  it('placeholder saat value undefined; nama aksesibel dari label', () => {
    render(<Selector label="Lantai" size="sm" value={undefined} onChange={() => {}} options={OPTS} placeholder="Pilih…" />)
    const t = screen.getByRole('combobox', { name: 'Lantai' })
    expect(t.textContent).toContain('Pilih…')
    expect(t.className.split(' ')).toContain('h-8')
  })
  it('menampilkan label nilai terpilih, termasuk nilai kosong', () => {
    render(<Selector label="Mat" size="md" value="" onChange={() => {}} options={OPTS} />)
    expect(screen.getByRole('combobox').textContent).toContain('Bawaan')
  })
  it('papan ketik: Enter membuka, panah + Enter memilih', async () => {
    const on = jest.fn()
    render(<Selector label="Lantai" size="sm" value="a" onChange={on} options={OPTS} />)
    const t = screen.getByRole('combobox')
    t.focus()
    fireEvent.keyDown(t, { key: 'Enter' })
    const opts = await screen.findAllByRole('option')
    expect(opts.map((o) => o.textContent)).toEqual(['Bawaan', 'Alpha', 'Beta'])
    const sel = opts.find((o) => o.getAttribute('aria-selected') === 'true')!
    expect(sel.textContent).toBe('Alpha')
    fireEvent.keyDown(sel, { key: 'ArrowDown' })
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Beta'))
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' })
    expect(on).toHaveBeenCalledWith('b')
  })
  it('opsi bernilai "" bisa dipilih dan dikirim sebagai ""', async () => {
    const on = jest.fn()
    render(<Selector label="Mat" size="sm" value="a" onChange={on} options={OPTS} />)
    const t = screen.getByRole('combobox')
    t.focus()
    fireEvent.keyDown(t, { key: 'Enter' })
    fireEvent.click(await screen.findByRole('option', { name: 'Bawaan' }))
    expect(on).toHaveBeenCalledWith('')
  })
  it('disabled dan status error', () => {
    render(<Selector label="X" size="sm" value="a" onChange={() => {}} options={OPTS} isDisabled status={{ type: 'error', message: 'Wajib' }} />)
    const t = screen.getByRole('combobox') as HTMLButtonElement
    expect(t.disabled).toBe(true)
    expect(t.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('alert').textContent).toBe('Wajib')
  })
})

describe('FilterChip (token B forms.html §13)', () => {
  it.each([['sm', 'h-7'], ['md', 'h-8']] as const)('kapsul %s %s, layar sentuh 44', (size, h) => {
    render(<FilterChip label="Mati" size={size} isSelected={false} onChange={() => {}} count={2} />)
    const b = screen.getByRole('button', { name: /Mati/ })
    expect(b.className.split(' ')).toEqual(expect.arrayContaining([h, 'coarse:h-11', 'rounded-pill', 'border-line-strong', 'bg-surface']))
    expect(b.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText('2').className).toContain('text-fg-subtle')
  })
  it('terpilih: tint aksen + centang menggantikan ikon; klik membalik', () => {
    const on = jest.fn()
    render(<FilterChip label="Semua" size="md" isSelected onChange={on} count={64} icon={<svg data-testid="lead" />} />)
    const b = screen.getByRole('button', { name: /Semua/ })
    expect(b.className.split(' ')).toEqual(expect.arrayContaining(['bg-surface-selected', 'text-interactive', 'border-interactive/40']))
    expect(screen.queryByTestId('lead')).toBeNull()
    expect(b.querySelector('svg')).toBeTruthy()
    fireEvent.click(b)
    expect(on).toHaveBeenCalledWith(false)
  })
  it('role radio: aria-checked, klik selalu true; tombol hapus', () => {
    const on = jest.fn()
    const rm = jest.fn()
    render(<div role="radiogroup" aria-label="Status"><FilterChip label="Kritis" size="sm" role="radio" isSelected={false} onChange={on} onRemove={rm} /></div>)
    const r = screen.getByRole('radio', { name: /Kritis/ })
    expect(r.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(r)
    expect(on).toHaveBeenCalledWith(true)
    fireEvent.click(screen.getByRole('button', { name: 'Hapus filter Kritis' }))
    expect(rm).toHaveBeenCalled()
  })
})

describe('StatusLabel', () => {
  it('titik 8 + label 13 medium berwarna; meta sekunder; pil 24 bertint', () => {
    const { container } = render(<StatusLabel variant="error" label="Mati" meta="sejak 14.52" isPill hasHalo />)
    const root = container.firstElementChild as HTMLElement
    expect(root.className.split(' ')).toEqual(expect.arrayContaining(['text-caption', 'font-emphasis', 'text-status-danger', 'h-6', 'bg-status-danger-surface']))
    expect(root.querySelector('span[aria-hidden="true"]')!.className).toContain('ring-3')
    expect(screen.getByText('sejak 14.52').className).toContain('text-fg-muted')
  })
})

describe('SegmentedControlItem count', () => {
  it('hitungan tersier, di segmen terpilih on-ink 60%', () => {
    render(<SegmentedControl label="Tampilan" size="md" value="a" onChange={() => {}}><SegmentedControlItem value="a" label="Aktif" count={5} /><SegmentedControlItem value="b" label="Riwayat" count={31} /></SegmentedControl>)
    expect(screen.getByText('31').className.split(' ')).toEqual(expect.arrayContaining(['text-fg-subtle', 'group-aria-checked:text-on-action/60']))
  })
})

describe('Selector variant filter', () => {
  it('garis tegas terang (bukan field-border), hover muted', () => {
    render(<Selector label="Gedung" isLabelHidden size="md" variant="filter" value="a" onChange={() => {}} options={[{ value: 'a', label: 'Semua' }]} />)
    const t = screen.getByRole('combobox')
    expect(t.className.split(' ')).toEqual(expect.arrayContaining(['border-line-strong', 'bg-surface', 'hover:bg-surface-subtle']))
    expect(t.className).not.toContain('border-line-input')
  })
})
