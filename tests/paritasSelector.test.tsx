/** @jest-environment @happy-dom/jest-environment */
import { waitFor } from './helpers/jestCompat'
// Paritas Selector dengan alpha (0abc98a): opsi bergrup bertajuk ({ type: 'section' }) dan placeholder untuk nilai yang tidak ada di opsi.
import './ui/setup'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Selector, type SelectorItem } from '../src/ui/index'

afterEach(cleanup)

const GROUPED: SelectorItem[] = [
  { type: 'section', title: 'LTB · Lantai 1', options: [{ value: 'rt1', label: 'Router 1' }, { value: 'ap1', label: 'AP 1' }] },
  { type: 'section', title: 'SB · Lantai 2', options: [{ value: 'ap10', label: 'AP 10' }, { value: 'rt3', label: 'Router 3' }] },
]

describe('Selector: placeholder untuk nilai di luar opsi', () => {
  it('value "" tanpa opsi "" menampilkan placeholder, bukan pemicu kosong', () => {
    render(<Selector label="Preset model" size="sm" value="" placeholder="pilih untuk mengisi otomatis..." onChange={() => {}} options={[{ value: '0', label: 'Cisco' }]} />)
    expect(screen.getByRole('combobox', { name: 'Preset model' }).textContent).toContain('pilih untuk mengisi otomatis...')
  })
  it('opsi bernilai "" tetap tampil sebagai nilai terpilih', () => {
    render(<Selector label="Mat" size="sm" value="" placeholder="Pilih…" onChange={() => {}} options={[{ value: '', label: 'Bawaan' }, { value: 'a', label: 'Alpha' }]} />)
    expect(screen.getByRole('combobox', { name: 'Mat' }).textContent).toContain('Bawaan')
  })
})

describe('Selector: grup bertajuk (Radix)', () => {
  it('tajuk grup tampil, grup berlabel, panah melintasi batas grup', async () => {
    const on = jest.fn()
    render(<Selector label="Tujuan" size="sm" value="ap1" onChange={on} options={GROUPED} />)
    const t = screen.getByRole('combobox', { name: 'Tujuan' })
    expect(t.textContent).toContain('AP 1')
    t.focus()
    fireEvent.keyDown(t, { key: 'Enter' })
    const groups = await screen.findAllByRole('group')
    expect(groups.map((g) => g.getAttribute('aria-labelledby') && document.getElementById(g.getAttribute('aria-labelledby')!)?.textContent)).toEqual(['LTB · Lantai 1', 'SB · Lantai 2'])
    expect(within(groups[1]).getAllByRole('option').map((o) => o.textContent)).toEqual(['AP 10', 'Router 3'])
    const sel = screen.getByRole('option', { name: 'AP 1' })
    fireEvent.keyDown(sel, { key: 'ArrowDown' })
    await waitFor(() => expect(document.activeElement?.textContent).toBe('AP 10'))
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' })
    expect(on).toHaveBeenCalledWith('ap10')
  })
})

describe('Selector hasSearch: grup bertajuk', () => {
  const open = () => fireEvent.click(screen.getByRole('combobox', { name: 'Sambung ke' }))
  it('grup berlabel, opsi tanpa nama grup, panah melintasi grup, Enter memilih', () => {
    const on = jest.fn()
    render(<Selector label="Sambung ke" size="sm" hasSearch value="" placeholder="pilih tujuan" onChange={on} options={GROUPED} />)
    expect(screen.getByRole('combobox', { name: 'Sambung ke' }).textContent).toContain('pilih tujuan')
    open()
    const groups = screen.getAllByRole('group')
    expect(groups.map((g) => g.getAttribute('aria-label') ?? document.getElementById(g.getAttribute('aria-labelledby')!)?.textContent)).toEqual(['LTB · Lantai 1', 'SB · Lantai 2'])
    expect(within(groups[0]).getAllByRole('option').map((o) => o.textContent)).toEqual(['Router 1', 'AP 1'])
    const q = screen.getByRole('combobox', { name: 'Cari opsi' })
    for (let i = 0; i < 3; i++) fireEvent.keyDown(q, { key: 'ArrowDown' })
    expect(document.getElementById(q.getAttribute('aria-activedescendant')!)?.textContent).toBe('AP 10')
    fireEvent.keyDown(q, { key: 'Enter' })
    expect(on).toHaveBeenCalledWith('ap10')
  })
  it('saringan menyembunyikan grup tanpa hasil', () => {
    render(<Selector label="Sambung ke" size="sm" hasSearch value="" onChange={() => {}} options={GROUPED} />)
    open()
    const q = screen.getByRole('combobox', { name: 'Cari opsi' })
    fireEvent.change(q, { target: { value: 'router' } })
    expect(screen.getAllByRole('group')).toHaveLength(2)
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Router 1', 'Router 3'])
    fireEvent.change(q, { target: { value: 'ap 1' } })
    expect(screen.getAllByRole('group')).toHaveLength(2)
    fireEvent.change(q, { target: { value: 'ap 10' } })
    expect(screen.getAllByRole('group')).toHaveLength(1)
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['AP 10'])
  })
})
