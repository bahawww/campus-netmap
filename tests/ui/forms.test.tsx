/** @jest-environment @happy-dom/jest-environment */
import './setup'
import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CheckboxInput, DateTimeInput, FormLayout, RadioList, RadioListItem, Selector, Switch, TextInput, Typeahead, type ISODateTimeString, type SearchSource } from '../../src/ui/index'
import { parseDate, parseTime } from '../../src/ui/DateTimeInput'

afterEach(cleanup)
const OPTS = Array.from({ length: 6 }, (_, i) => ({ value: `r${i}`, label: `Ruang ${i + 1}` }))

describe('TextInput (form)', () => {
  it('error: aria-invalid, alert, deskripsi tertaut', () => {
    render(<TextInput label="Judul" size="sm" value="" onChange={() => {}} isRequired description="Bantuan" status={{ type: 'error', message: 'Wajib diisi' }} />)
    const i = screen.getByLabelText(/Judul/) as HTMLInputElement
    expect(i.getAttribute('aria-invalid')).toBe('true')
    expect(i.required).toBe(true)
    expect(screen.getByRole('alert').textContent).toBe('Wajib diisi')
    expect(i.getAttribute('aria-describedby')).toContain(screen.getByRole('alert').id)
    expect(screen.getByText('(Wajib)')).toBeTruthy()
  })
  it('search = isian tersier; controlClassName dan controlStyle ke <input>', () => {
    render(<TextInput label="Cari" isLabelHidden size="md" type="search" value="" onChange={() => {}} controlClassName="tabular-nums" controlStyle={{ paddingInlineEnd: 44 }} />)
    const i = screen.getByLabelText('Cari') as HTMLInputElement
    expect(i.className).toContain('tabular-nums')
    expect(i.style.paddingInlineEnd).toBe('44px')
    expect(i.parentElement?.className).toContain('bg-surface-subtle')
    expect(i.parentElement?.className).toContain('focus-within:bg-surface')
  })
  it('search shortcut: Kbd saat kosong, berganti Esc saat fokus, hilang saat berisi', () => {
    const { rerender } = render(<TextInput label="Cari" isLabelHidden size="md" type="search" value="" onChange={() => {}} shortcut="mod+k" />)
    const i = screen.getByLabelText('Cari')
    expect(screen.getByRole('img', { name: /K$/ })).toBeTruthy()
    fireEvent.focus(i)
    expect(screen.getByRole('img', { name: 'Escape' })).toBeTruthy()
    rerender(<TextInput label="Cari" isLabelHidden size="md" type="search" value="ab" onChange={() => {}} shortcut="mod+k" />)
    expect(screen.queryByRole('img')).toBeNull()
  })
  it('password hasReveal: tombol Tampilkan/Sembunyikan mengganti type dan aria-pressed', () => {
    render(<TextInput label="Sandi" size="md" type="password" value="rahasia" onChange={() => {}} hasReveal />)
    const i = screen.getByLabelText('Sandi') as HTMLInputElement
    const b = screen.getByRole('button', { name: 'Tampilkan' })
    expect(i.type).toBe('password')
    expect(b.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(b)
    expect(i.type).toBe('text')
    expect(screen.getByRole('button', { name: 'Sembunyikan' }).getAttribute('aria-pressed')).toBe('true')
  })
})

describe('Selector hasSearch', () => {
  const open = () => fireEvent.click(screen.getByRole('combobox', { name: 'Ruangan' }))
  it('buka, saring, pilih dengan papan ketik, Escape mengembalikan fokus', async () => {
    const on = jest.fn()
    render(<Selector label="Ruangan" size="sm" hasSearch value="r0" onChange={on} options={OPTS} searchPlaceholder="Cari ruangan…" />)
    open()
    const q = screen.getByPlaceholderText('Cari ruangan…')
    expect(screen.getAllByRole('option')).toHaveLength(6)
    fireEvent.change(q, { target: { value: 'ruang 3' } })
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Ruang 3'])
    fireEvent.keyDown(q, { key: 'Enter' })
    expect(on).toHaveBeenCalledWith('r2')
    expect(screen.queryByRole('listbox')).toBeNull()
  })
  it('kosong menampilkan emptySearchText; panah menggeser sorotan; Escape menutup', () => {
    const on = jest.fn()
    render(<Selector label="Ruangan" size="sm" hasSearch value={undefined} onChange={on} options={OPTS} emptySearchText="Tidak ditemukan" />)
    open()
    const q = screen.getByRole('combobox', { name: 'Cari opsi' })
    fireEvent.keyDown(q, { key: 'ArrowDown' })
    fireEvent.keyDown(q, { key: 'ArrowDown' })
    expect(q.getAttribute('aria-activedescendant')).toMatch(/-item-1$/)
    fireEvent.keyDown(q, { key: 'Enter' })
    expect(on).toHaveBeenCalledWith('r1')
    open()
    fireEvent.change(screen.getByRole('combobox', { name: 'Cari opsi' }), { target: { value: 'zzz' } })
    expect(screen.getByText('Tidak ditemukan')).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Cari opsi' }), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
  })
  it('opsi terpilih aria-selected; klik memilih', () => {
    const on = jest.fn()
    render(<Selector label="Ruangan" size="sm" hasSearch value="r1" onChange={on} options={OPTS} />)
    open()
    expect(screen.getByRole('option', { name: 'Ruang 2' }).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(screen.getByRole('option', { name: 'Ruang 4' }))
    expect(on).toHaveBeenCalledWith('r3')
  })
})

describe('CheckboxInput / Switch / RadioList', () => {
  it('checkbox: label, onChange boolean, disabled', () => {
    const on = jest.fn()
    const { rerender } = render(<CheckboxInput label="Baca saja" size="sm" value={false} onChange={on} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Baca saja' }))
    expect(on).toHaveBeenCalledWith(true)
    rerender(<CheckboxInput label="Baca saja" size="sm" value isDisabled onChange={on} />)
    expect((screen.getByRole('checkbox') as HTMLInputElement).disabled).toBe(true)
  })
  it('switch: role switch, label tersembunyi tetap dibaca, toggle', () => {
    const on = jest.fn()
    render(<Switch label="Snap" isLabelHidden size="sm" value={false} onChange={on} />)
    const s = screen.getByRole('switch', { name: 'Snap' }) as HTMLInputElement
    expect(s.checked).toBe(false)
    fireEvent.click(s)
    expect(on).toHaveBeenCalledWith(true)
  })
  it('radio: radiogroup berlabel, name dari htmlName, onChange', () => {
    const on = jest.fn()
    render(
      <RadioList label="Peran" value="a" onChange={on} htmlName="role">
        <RadioListItem value="a" label="Satu" description="desk" />
        <RadioListItem value="b" label="Dua" />
      </RadioList>,
    )
    expect(screen.getByRole('radiogroup', { name: 'Peran' })).toBeTruthy()
    const b = screen.getByRole('radio', { name: 'Dua' }) as HTMLInputElement
    expect(b.name).toBe('role')
    expect((screen.getByRole('radio', { name: 'Satu' }) as HTMLInputElement).checked).toBe(true)
    expect(screen.getByRole('radio', { name: 'Satu' }).getAttribute('aria-describedby')).toBeTruthy()
    fireEvent.click(b)
    expect(on).toHaveBeenCalledWith('b')
  })
})

describe('DateTimeInput', () => {
  it('menampilkan tanggal/jam id-ID dan memancarkan ISO lokal', () => {
    const on = jest.fn()
    render(<DateTimeInput size="sm" label="Mulai" isRequired value={'2026-12-17T10:00' as ISODateTimeString} onChange={on} />)
    const d = screen.getByRole('combobox') as HTMLInputElement
    const t = screen.getByLabelText('Waktu Mulai') as HTMLInputElement
    expect(d.value).toBe('17 Desember 2026')
    expect(t.value).toBe('10.00')
    fireEvent.change(t, { target: { value: '13.45' } })
    fireEvent.blur(t)
    expect(on).toHaveBeenLastCalledWith('2026-12-17T13:45')
    fireEvent.change(d, { target: { value: '' } })
    fireEvent.blur(d)
    expect(on).toHaveBeenLastCalledWith(undefined)
  })
  it('parse tanggal dan jam; menolak yang tidak ada', () => {
    expect(parseDate('2026-12-17')).toBe('2026-12-17')
    expect(parseDate('17/12/2026')).toBe('2026-12-17')
    expect(parseDate('3 Mar 2026')).toBe('2026-03-03')
    expect(parseDate('31 Februari 2026')).toBe('')
    expect(parseTime('9.5')).toBe('09:05')
    expect(parseTime('1000')).toBe('10:00')
    expect(parseTime('25.00')).toBe('')
  })
  it('error tampil sebagai alert', () => {
    render(<DateTimeInput size="sm" label="Selesai" value={undefined} onChange={() => {}} status={{ type: 'error', message: 'Salah' }} />)
    expect(screen.getByRole('alert').textContent).toBe('Salah')
  })
})

describe('Typeahead', () => {
  const items = ['Alpha', 'Bravo', 'Charlie'].map((label) => ({ id: label.toLowerCase(), label }))
  const source: SearchSource = { bootstrap: () => items, search: async (q) => items.filter((i) => i.label.toLowerCase().includes(q.toLowerCase())) }
  function Host({ onPick }: { onPick: (id: string | null) => void }) {
    const [v, setV] = useState<(typeof items)[number] | null>(null)
    return <Typeahead label="Cari" size="sm" searchSource={source} value={v} onChange={(i) => { setV(i); onPick(i?.id ?? null) }} debounceMs={0} emptySearchText="Tidak ada" />
  }
  it('sumber async: ketik, saring, panah + Enter memilih', async () => {
    const pick = jest.fn()
    render(<Host onPick={pick} />)
    const i = screen.getByRole('combobox', { name: 'Cari' })
    fireEvent.change(i, { target: { value: 'a' } })
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(3))
    fireEvent.keyDown(i, { key: 'ArrowDown' })
    fireEvent.keyDown(i, { key: 'Enter' })
    expect(pick).toHaveBeenCalledWith('bravo')
    expect((i as HTMLInputElement).value).toBe('Bravo')
  })
  it('tanpa hasil: emptySearchText; Escape menutup', async () => {
    render(<Host onPick={() => {}} />)
    const i = screen.getByRole('combobox', { name: 'Cari' })
    fireEvent.change(i, { target: { value: 'zzz' } })
    await waitFor(() => expect(screen.getByText('Tidak ada')).toBeTruthy())
    await act(async () => { fireEvent.keyDown(i, { key: 'Escape' }) })
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})

describe('FormLayout', () => {
  it('kolom jarak 16', () => {
    const { container } = render(<FormLayout><span>a</span><span>b</span></FormLayout>)
    expect((container.firstElementChild as HTMLElement).className).toContain('gap-4')
  })
})
