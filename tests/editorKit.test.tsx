// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Dock, NumScrub, ToolButton, TreeRow } from '../src/components/editor/kit'
import { MousePointer2, Ruler, Scissors } from '../src/icons'

afterEach(cleanup)

const scrub = (over = {}) => {
  const onCommit = vi.fn(), onPreview = vi.fn()
  render(<NumScrub label="L" ariaLabel="Lebar" value={10} step={0.5} digits={1} unit="m" onCommit={onCommit} onPreview={onPreview} {...over} />)
  return { onCommit, onPreview, input: screen.getByLabelText('Lebar') as HTMLInputElement, handle: screen.getByText('L') }
}

describe('NumScrub', () => {
  it('format koma Indonesia', () => expect(scrub({ value: 1234.5 }).input.value).toBe('1.234,5'))

  it('seret label: banyak onPreview, tepat satu onCommit saat lepas (Shift ×10)', () => {
    const { onCommit, onPreview, handle } = scrub()
    fireEvent.pointerDown(handle, { button: 0, clientX: 100, pointerId: 1 })
    for (const x of [104, 108, 112]) fireEvent.pointerMove(handle, { clientX: x, pointerId: 1 })
    expect(onPreview.mock.calls.map((c) => c[0])).toEqual([12, 14, 16])
    expect(onCommit).not.toHaveBeenCalled()
    fireEvent.pointerUp(handle, { clientX: 112, pointerId: 1 })
    expect(onCommit).toHaveBeenCalledTimes(1)
    expect(onCommit).toHaveBeenCalledWith(16)
  })

  it('Shift mengali 10', () => {
    const { onPreview, handle } = scrub()
    fireEvent.pointerDown(handle, { button: 0, clientX: 0, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientX: 2, shiftKey: true, pointerId: 1 })
    expect(onPreview).toHaveBeenLastCalledWith(20)
  })

  it('ketik + Enter = satu commit, koma desimal dibaca', () => {
    const { onCommit, input } = scrub()
    fireEvent.change(input, { target: { value: '12,5' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(12.5)
  })

  it('Esc membatalkan tanpa commit, termasuk blur sesudahnya', () => {
    const { onCommit, input } = scrub()
    input.focus()
    fireEvent.change(input, { target: { value: '99' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    fireEvent.blur(input)
    expect(onCommit).not.toHaveBeenCalled()
    expect(input.value).toBe('10,0')
  })

  it('blur meng-commit isian yang diubah', () => {
    const { onCommit, input } = scrub()
    fireEvent.change(input, { target: { value: '11' } })
    fireEvent.blur(input)
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(11)
  })

  it('panah atas/bawah ubah step, Shift ×10, dijepit min/max', () => {
    const { onCommit, input } = scrub({ max: 20 })
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowUp', shiftKey: true })
    expect(onCommit.mock.calls.map((c) => c[0])).toEqual([10.5, 9.5, 15])
    fireEvent.change(input, { target: { value: '19,9' } })
    fireEvent.keyDown(input, { key: 'ArrowUp', shiftKey: true })
    expect(onCommit).toHaveBeenLastCalledWith(20)
  })

  it('isian bukan angka dibuang', () => {
    const { onCommit, input } = scrub()
    fireEvent.change(input, { target: { value: 'abc' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCommit).not.toHaveBeenCalled()
  })
})

describe('Dock', () => {
  const mount = () => render(
    <Dock label="Alat">
      <ToolButton icon={MousePointer2} label="Pilih" kbd="V" />
      <ToolButton icon={Ruler} label="Ukur" kbd="M" active />
      <ToolButton icon={Scissors} label="Belah" kbd="S" />
    </Dock>,
  )

  it('roving tabindex: hanya tombol aktif yang bisa di-Tab', () => {
    mount()
    expect(screen.getByRole('toolbar', { name: 'Alat' })).toBeTruthy()
    expect(screen.getAllByRole('button').map((b) => b.tabIndex)).toEqual([-1, 0, -1])
  })

  it('panah kiri/kanan memindah fokus (melingkar) dan tabindex ikut', () => {
    mount()
    const [a, b, c] = screen.getAllByRole('button')
    b.focus()
    fireEvent.keyDown(b, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(c)
    fireEvent.keyDown(c, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(a)
    expect([a, b, c].map((x) => x.tabIndex)).toEqual([0, -1, -1])
    fireEvent.keyDown(a, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(c)
  })
})

describe('ToolButton', () => {
  it('aria-pressed mengikuti active, aria-label = label, klik memanggil onClick', () => {
    const onClick = vi.fn()
    const { rerender } = render(<ToolButton icon={Ruler} label="Ukur" kbd="M" onClick={onClick} />)
    const b = screen.getByRole('button', { name: 'Ukur' })
    expect(b.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(b)
    expect(onClick).toHaveBeenCalledTimes(1)
    rerender(<ToolButton icon={Ruler} label="Ukur" kbd="M" active hasVariants onClick={onClick} />)
    expect(b.getAttribute('aria-pressed')).toBe('true')
  })
})

describe('TreeRow', () => {
  it('role treeitem dengan aria-level/selected/expanded; panah buka-tutup, Enter pilih', () => {
    const onSelect = vi.fn(), onToggle = vi.fn()
    render(<TreeRow level={2} label="Ruangan" expanded={false} selected onSelect={onSelect} onToggle={onToggle} />)
    const r = screen.getByRole('treeitem', { name: /Ruangan/ })
    expect(r.getAttribute('aria-level')).toBe('2')
    expect(r.getAttribute('aria-selected')).toBe('true')
    expect(r.getAttribute('aria-expanded')).toBe('false')
    fireEvent.keyDown(r, { key: 'ArrowRight' })
    expect(onToggle).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(r, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('daun: tanpa aria-expanded; klik aksi tidak memilih baris', () => {
    const onSelect = vi.fn(), onAct = vi.fn()
    render(<TreeRow level={1} label="LB.01" meta="96 m²" onSelect={onSelect} actions={<button type="button" aria-label="Sembunyikan" onClick={onAct} />} />)
    expect(screen.getByRole('treeitem').hasAttribute('aria-expanded')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan' }))
    expect(onAct).toHaveBeenCalled()
    expect(onSelect).not.toHaveBeenCalled()
  })
})
