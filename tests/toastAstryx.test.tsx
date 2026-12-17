// @vitest-environment happy-dom
// dihapus di Fase 4, pengganti: tests/ui/ (Toast src/ui)
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Toaster menerjemahkan store ke useToast Astryx: tiap toast dibuka sekali, ditutup saat dibuang dari store
const shown: { opts: Record<string, any>; close: ReturnType<typeof vi.fn> }[] = []
vi.mock('@astryxdesign/core/Toast', () => ({
  useToast: () => (opts: Record<string, any>) => {
    const close = vi.fn()
    shown.push({ opts, close })
    return close
  },
}))

const { Toaster, toast, useToastStore } = await import('../src/toast')

describe('Toaster di atas useToast Astryx', () => {
  beforeEach(() => { shown.length = 0; useToastStore.setState({ items: [] }) })
  afterEach(cleanup)

  it('membuka tiap toast sekali; yang ke-4 membuang yang tertua dan menutupnya', () => {
    render(<Toaster />)
    const ids: number[] = []
    act(() => { ids.push(toast.info('a'), toast.info('b'), toast.info('c')) })
    expect(shown.map((s) => s.opts.body)).toEqual(['a', 'b', 'c'])
    act(() => { toast.info('d') })
    expect(shown.map((s) => s.opts.body)).toEqual(['a', 'b', 'c', 'd'])
    expect(shown[0].close).toHaveBeenCalledTimes(1)
    expect(shown[1].close).not.toHaveBeenCalled()
    expect(useToastStore.getState().items.map((t) => t.id)).not.toContain(ids[0])
  })

  it('error memakai status error; durasi dipetakan ke autoHideDuration', () => {
    render(<Toaster />)
    act(() => { toast.error('gagal') })
    expect(shown[0].opts).toMatchObject({ type: 'error', isAutoHide: true, autoHideDuration: 4800 })
  })

  it('toast dengan aksi tidak auto-hide dan menampilkan tombol aksi', () => {
    render(<Toaster />)
    act(() => { toast.info('1 item dihapus', { action: { label: 'Urungkan', onClick: () => {} } }) })
    expect(shown[0].opts.isAutoHide).toBe(false)
    expect(shown[0].opts.endContent.props.label).toBe('Urungkan')
  })

  it('dismiss(id) dari store menutup toast Astryx-nya; onHide membuang dari store', () => {
    render(<Toaster />)
    let id = 0
    act(() => { id = toast.success('tersimpan') })
    act(() => useToastStore.getState().dismiss(id))
    expect(shown[0].close).toHaveBeenCalledTimes(1)

    let id2 = 0
    act(() => { id2 = toast.success('lagi') })
    act(() => shown[1].opts.onHide('auto'))
    expect(useToastStore.getState().items.map((t) => t.id)).not.toContain(id2)
    expect(shown[1].close).not.toHaveBeenCalled()
  })
})
