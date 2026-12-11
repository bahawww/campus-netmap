// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DataState } from '../src/components/DataState'

const sk = <div role="status">kerangka</div>

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('DataState (F4, C3)', () => {
  it('memuat: kerangka, lalu setelah 10 detik pesan dengan Coba lagi (aria alert)', () => {
    render(<DataState label="daftar perangkat" loading skeleton={sk} onRetry={() => {}} />)
    expect(screen.getByText('kerangka')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(9_999) })
    expect(screen.queryByRole('alert')).toBeNull()
    act(() => { vi.advanceTimersByTime(1) })
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain('Daftar perangkat belum termuat')
    expect(screen.getByRole('button', { name: 'Coba lagi' })).toBeTruthy()
  })

  it('Coba lagi memanggil onRetry, kembali ke kerangka, dan berhenti setelah 3 kali', () => {
    const retry = vi.fn()
    render(<DataState label="data" loading skeleton={sk} onRetry={retry} />)
    for (let n = 1; n <= 3; n++) {
      act(() => { vi.advanceTimersByTime(10_000) })
      fireEvent.click(screen.getByRole('button', { name: 'Coba lagi' }))
      expect(retry).toHaveBeenCalledTimes(n)
      expect(screen.getByText('kerangka')).toBeTruthy()
    }
    act(() => { vi.advanceTimersByTime(10_000) })
    expect(screen.queryByRole('button', { name: 'Coba lagi' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Muat ulang halaman' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('Sudah dicoba 3 kali')
  })

  it('galat langsung tampil tanpa menunggu batas waktu', () => {
    render(<DataState label="status jaringan" loading error="Server tidak merespons" skeleton={sk} onRetry={() => {}} />)
    expect(screen.getByRole('alert').textContent).toContain('Gagal memuat status jaringan')
    expect(screen.getByRole('alert').textContent).toContain('Server tidak merespons.')
  })

  it('kosong dan berisi', () => {
    const { rerender } = render(<DataState label="x" loading={false} empty emptyContent={<p>kosong</p>} skeleton={sk} />)
    expect(screen.getByText('kosong')).toBeTruthy()
    rerender(<DataState label="x" loading={false} skeleton={sk}><p>isi</p></DataState>)
    expect(screen.getByText('isi')).toBeTruthy()
  })

  it('data tiba sebelum batas waktu: tidak ada pesan', () => {
    const { rerender } = render(<DataState label="x" loading skeleton={sk}><p>isi</p></DataState>)
    act(() => { vi.advanceTimersByTime(5_000) })
    rerender(<DataState label="x" loading={false} skeleton={sk}><p>isi</p></DataState>)
    act(() => { vi.advanceTimersByTime(10_000) })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('isi')).toBeTruthy()
  })
})
