// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConfirmAction } from '../src/components/ConfirmAction'

afterEach(cleanup)

describe('ConfirmAction (konfirmasi inline)', () => {
  it('klik pemicu menampilkan pertanyaan + body + Hapus & Batal, fokus ke Batal; Batal kembali ke pemicu', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(<ConfirmAction label="Hapus denah" question="Hapus denah latar?" body="Ruangan tetap aman." confirmText="Hapus" danger onConfirm={onConfirm} onCancel={onCancel} />)

    expect(screen.queryByText('Hapus denah latar?')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Hapus denah' }))
    expect(screen.getByText('Hapus denah latar?')).toBeTruthy()
    expect(screen.getByText('Ruangan tetap aman.')).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Hapus denah latar?' }).querySelector('[aria-live="polite"]')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Batal' }))
    expect(onConfirm).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Batal' }))
    expect(screen.queryByText('Hapus denah latar?')).toBeNull()
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('konfirmasi memanggil onConfirm tepat sekali lalu menutup', () => {
    const onConfirm = vi.fn()
    render(<ConfirmAction label="Hapus gedung" question="Hapus gedung A?" confirmText="Hapus" danger onConfirm={onConfirm} />)

    fireEvent.click(screen.getByRole('button', { name: 'Hapus gedung' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hapus' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('group')).toBeNull()
    expect(screen.getByRole('button', { name: 'Hapus gedung' })).toBeTruthy()
  })

  it('Escape membatalkan tanpa memanggil onConfirm', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(<ConfirmAction label="Kembalikan" question="Kembalikan data?" confirmText="Kembalikan" danger onConfirm={onConfirm} onCancel={onCancel} />)

    fireEvent.click(screen.getByRole('button', { name: 'Kembalikan' }))
    fireEvent.keyDown(screen.getByRole('group'), { key: 'Escape' })
    expect(screen.queryByRole('group')).toBeNull()
    expect(screen.getByRole('button', { name: 'Kembalikan' })).toBeTruthy()
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('disabled menyembunyikan konfirmasi yang sedang terbuka', () => {
    const onConfirm = vi.fn()
    const { rerender } = render(<ConfirmAction label="Hapus lantai" question="Hapus Lantai 2?" confirmText="Hapus" danger onConfirm={onConfirm} />)
    fireEvent.click(screen.getByRole('button', { name: 'Hapus lantai' }))
    expect(screen.getByRole('group')).toBeTruthy()

    rerender(<ConfirmAction label="Hapus lantai" question="Hapus Lantai 2?" confirmText="Hapus" danger disabled onConfirm={onConfirm} />)
    expect(screen.queryByRole('group')).toBeNull()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('mode terkontrol (open / onOpenChange) tanpa pemicu sendiri', () => {
    const onConfirm = vi.fn()
    const onOpenChange = vi.fn()
    const { container, rerender } = render(<ConfirmAction open={false} onOpenChange={onOpenChange} question="Ganti semua data peta?" confirmText="Ganti" danger onConfirm={onConfirm} />)
    expect(container.innerHTML).toBe('')

    rerender(<ConfirmAction open onOpenChange={onOpenChange} question="Ganti semua data peta?" confirmText="Ganti" danger onConfirm={onConfirm} />)
    expect(screen.getByText('Ganti semua data peta?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ganti' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
