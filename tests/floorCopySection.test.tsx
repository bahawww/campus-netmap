/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { EditorCtx } from '../src/components/editor/ctx'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const copyToFloors = jest.fn((levels: number[]) => ({ made: ['a', 'b', 'c'], total: levels.length * 2, skipped: levels.length * 2 - 3 }))
jest.mock('../src/floorOps', () => ({ copyToFloors }))
const { FloorCopySection } = require('../src/components/editor/FloorCopySection')
const floors = [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }, { level: 2, name: 'L3' }]
const ctx = (selectedIds: string[]) => ({ floors, level: 0, sel: selectedIds.includes('r1') ? [{ properties: { id: 'r1' } }] : [], devs: [{ properties: { id: 'd1' } }], selectedIds }) as unknown as EditorCtx

afterEach(() => { cleanup(); copyToFloors.mockClear() })

describe('FloorCopySection', () => {
  it('tanpa ruangan/perangkat terpilih: tidak tampil', () => {
    const { container } = render(<FloorCopySection ctx={ctx([])} />)
    expect(container.innerHTML).toBe('')
  })
  it('centang lantai lain → "Salin ke N lantai" → laporan dilewati', () => {
    render(<FloorCopySection ctx={ctx(['r1', 'd1'])} />)
    fireEvent.click(screen.getByRole('button', { name: 'Salin ke lantai…' })) // lipatan tertutup bawaan
    expect(screen.queryByLabelText('L1')).toBeNull() // lantai aktif tidak ditawarkan
    const btn = screen.getByRole('button', { name: 'Salin ke 0 lantai' })
    expect((btn as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByLabelText('L2'))
    fireEvent.click(screen.getByLabelText('L3'))
    fireEvent.click(screen.getByRole('button', { name: 'Salin ke 2 lantai' }))
    expect(copyToFloors).toHaveBeenCalledWith([1, 2])
    // Bisa ada lebih dari satu live region status: cari yang memuat laporan
    expect(screen.getAllByRole('status').map((el) => el.textContent)).toContain('3 item disalin ke 2 lantai · 1 dari 4 dilewati (tangga / di luar bentuk lantai)')
  })
})
