// @vitest-environment happy-dom
import './setup'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Button, IconButton, SegmentedControl, SegmentedControlItem, Selector, TextInput, ToggleButton } from '../../src/ui/index'
import '../../src/ui/types.check'

afterEach(cleanup)
const icon = <svg data-testid="ic" />

describe('Button', () => {
  it.each([
    ['md', 'h-8', 'coarse:h-11'],
    ['sm', 'h-7', 'coarse:h-11'],
  ] as const)('size %s', (size, h, coarse) => {
    render(<Button label="Simpan" variant="primary" size={size} />)
    const b = screen.getByRole('button', { name: 'Simpan' })
    expect(b.className).toContain(h)
    expect(b.className).toContain(coarse)
    expect(b.className).toContain('rounded-pill')
  })
  it.each([
    ['primary', 'bg-cta'],
    ['secondary', 'bg-fill-secondary-btn'],
    ['ghost', 'text-fg'],
    ['destructive', 'bg-status-down'],
  ] as const)('variant %s', (variant, cls) => {
    render(<Button label="x" variant={variant} size="sm" />)
    expect(screen.getByRole('button').className).toContain(cls)
  })
  it('klik, disabled, loading', () => {
    const onClick = vi.fn()
    const { rerender } = render(<Button label="x" variant="secondary" size="sm" onClick={onClick} />)
    fireEvent.click(screen.getByRole('button'))
    expect(onClick).toHaveBeenCalledTimes(1)
    rerender(<Button label="x" variant="secondary" size="sm" onClick={onClick} isDisabled />)
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button'))
    expect(onClick).toHaveBeenCalledTimes(1)
    // Memuat (Astryx): tetap di urutan Tab, aria-disabled + aria-busy, klik tidak diteruskan, label tetap di DOM (lebar tetap)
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
    expect(b.className).toContain('disabled:opacity-50')
    expect((b as HTMLButtonElement).disabled).toBe(true)
  })
  it('isIconOnly: label jadi aria-label', () => {
    render(<Button label="Tambah" variant="ghost" size="sm" icon={icon} isIconOnly />)
    expect(screen.getByRole('button', { name: 'Tambah' }).textContent).toBe('')
  })
  it('tautan disabled keluar dari urutan Tab', () => {
    render(<Button label="Buka" variant="secondary" size="sm" href="/x" isDisabled />)
    expect(screen.getByText('Buka').closest('a')!.getAttribute('tabindex')).toBe('-1')
  })
})

describe('IconButton', () => {
  it('label jadi aria-label, tanpa teks terlihat', () => {
    render(<IconButton label="Layar penuh" variant="ghost" size="sm" icon={icon} />)
    const b = screen.getByRole('button', { name: 'Layar penuh' })
    expect(b.textContent).toBe('')
    expect(b.className).toContain('w-7')
    expect(b.className).toContain('h-7')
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
    const on = vi.fn()
    const { rerender } = render(<ToggleButton label="Label kabel" size="sm" isPressed={false} onPressedChange={on} />)
    const b = screen.getByRole('button', { name: 'Label kabel' })
    expect(b.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(b)
    expect(on).toHaveBeenCalledWith(true)
    rerender(<ToggleButton label="Label kabel" size="sm" isPressed onPressedChange={on} />)
    expect(b.getAttribute('aria-pressed')).toBe('true')
    expect(b.className).toContain('bg-pressed')
    fireEvent.click(b)
    expect(on).toHaveBeenLastCalledWith(false)
  })
  it('ukuran dan disabled', () => {
    render(<ToggleButton label="x" size="md" isPressed={false} onPressedChange={() => {}} isDisabled />)
    const b = screen.getByRole('button') as HTMLButtonElement
    expect(b.className).toContain('h-8')
    expect(b.disabled).toBe(true)
  })
})

const seg = (value: string, onChange: (v: string) => void, size: 'sm' | 'md' = 'sm') => (
  <SegmentedControl label="Kecepatan" size={size} value={value} onChange={onChange}>
    <SegmentedControlItem value="1" label="1x" />
    <SegmentedControlItem value="10" label="10x" />
    <SegmentedControlItem value="60" label="60x" />
  </SegmentedControl>
)

describe('ToggleButton keadaan', () => {
  it('memuat: aria-busy, klik tidak mengubah, label tetap ada; isIconOnly = aria-label', () => {
    const on = vi.fn()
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
    expect(g.className).toContain('h-7')
    expect(g.className).toContain('coarse:h-11')
    expect(screen.getByRole('radio', { name: '10x' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('radio', { name: '1x' }).getAttribute('aria-checked')).toBe('false')
  })
  it('klik memilih; klik segmen aktif tidak mengosongkan', () => {
    const on = vi.fn()
    render(seg('10', on))
    fireEvent.click(screen.getByRole('radio', { name: '60x' }))
    expect(on).toHaveBeenCalledWith('60')
    on.mockClear()
    fireEvent.click(screen.getByRole('radio', { name: '10x' }))
    expect(on).not.toHaveBeenCalled()
  })
  it('panah memindahkan fokus, klik memilih', async () => {
    const on = vi.fn()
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

describe('SegmentedControl item', () => {
  it('item disabled tidak memilih; segmen kembali ke nilai kontrol', () => {
    const on = vi.fn()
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

describe('TextInput', () => {
  it('label terhubung, onChange string, ukuran', () => {
    const on = vi.fn()
    render(<TextInput label="Nama" size="sm" value="" onChange={on} placeholder="mis. A" />)
    const i = screen.getByLabelText('Nama')
    fireEvent.change(i, { target: { value: 'abc' } })
    expect(on).toHaveBeenCalledWith('abc')
    expect(i.parentElement!.className).toContain('h-7')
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
    const on = vi.fn()
    const enter = vi.fn()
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
    expect(t.className).toContain('h-7')
  })
  it('menampilkan label nilai terpilih, termasuk nilai kosong', () => {
    render(<Selector label="Mat" size="md" value="" onChange={() => {}} options={OPTS} />)
    expect(screen.getByRole('combobox').textContent).toContain('Bawaan')
  })
  it('papan ketik: Enter membuka, panah + Enter memilih', async () => {
    const on = vi.fn()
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
    const on = vi.fn()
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
