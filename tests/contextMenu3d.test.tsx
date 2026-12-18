/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
// F22: klik-kanan / tahan lama di 3D memilih perangkat lewat picker twin (bukan query layer 2D)
stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { default: ContextMenu } = require('../src/components/editor/ContextMenu')
const { useEditor } = require('../src/editorStore')
const { setTwinPicker } = require('../src/components/twin3dEdit')
afterEach(() => { cleanup(); setTwinPicker(null); jest.useRealTimers() })

function mount() {
  const canvas = document.createElement('canvas')
  canvas.className = 'maplibregl-canvas'
  canvas.getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 300, right: 500, bottom: 350, x: 100, y: 50, toJSON: () => ({}) })
  document.body.appendChild(canvas)
  const queryRenderedFeatures = jest.fn(() => [])
  const map = { getCanvas: () => canvas, getLayer: () => ({}), queryRenderedFeatures }
  useEditor.setState({ editing: true, tool: 'select', mode: 'rooms', selectedIds: [] })
  render(<ContextMenu mapRef={{ current: { getMap: () => map } } as never} />)
  return { canvas, queryRenderedFeatures }
}

describe('ContextMenu di 3D', () => {
  it('klik-kanan: picker menerima koordinat relatif kanvas (devicesOnly) dan perangkat terpilih; tanpa query 2D', () => {
    const picker = jest.fn(() => ({ kind: 'device' as const, id: 'd1', level: 0 }))
    setTwinPicker(picker)
    const { canvas, queryRenderedFeatures } = mount()
    act(() => { fireEvent.mouseDown(canvas, { button: 2, clientX: 130, clientY: 80 }); fireEvent.contextMenu(canvas, { clientX: 130, clientY: 80 }) })
    expect(picker).toHaveBeenCalledWith({ x: 30, y: 30 }, true)
    expect(useEditor.getState().selectedIds).toEqual(['d1'])
    expect(queryRenderedFeatures).not.toHaveBeenCalled()
    expect(screen.getByRole('menu', { name: 'Aksi editor' })).toBeTruthy()
  })

  it('picker tanpa perangkat: pilihan tidak berubah, menu tetap terbuka', () => {
    setTwinPicker(() => ({ kind: 'slab', level: 0, at: [0, 0] }))
    const { canvas, queryRenderedFeatures } = mount()
    useEditor.setState({ selectedIds: ['x'] })
    act(() => { fireEvent.mouseDown(canvas, { button: 2, clientX: 130, clientY: 80 }); fireEvent.contextMenu(canvas, { clientX: 130, clientY: 80 }) })
    expect(useEditor.getState().selectedIds).toEqual(['x'])
    expect(queryRenderedFeatures).not.toHaveBeenCalled()
    expect(screen.getByRole('menu', { name: 'Aksi editor' })).toBeTruthy()
  })

  it('tahan lama 500 ms di layar sentuh juga memakai picker', () => {
    jest.useFakeTimers()
    const picker = jest.fn(() => ({ kind: 'device' as const, id: 'd2', level: 0 }))
    setTwinPicker(picker)
    const { canvas } = mount()
    act(() => { fireEvent.touchStart(canvas, { touches: [{ clientX: 150, clientY: 90 }] }) })
    act(() => { jest.advanceTimersByTime(499) })
    expect(picker).not.toHaveBeenCalled()
    act(() => { jest.advanceTimersByTime(1) })
    expect(picker).toHaveBeenCalledWith({ x: 50, y: 40 }, true)
    expect(useEditor.getState().selectedIds).toEqual(['d2'])
  })

  it('tanpa picker (2D): tetap query layer 2D', () => {
    const { canvas, queryRenderedFeatures } = mount()
    act(() => { fireEvent.mouseDown(canvas, { button: 2, clientX: 130, clientY: 80 }); fireEvent.contextMenu(canvas, { clientX: 130, clientY: 80 }) })
    expect(queryRenderedFeatures).toHaveBeenCalledWith([30, 30], expect.anything())
  })

  it('keyboard: fokus awal lewati baris nonaktif, Home/End, Esc tutup dan fokus balik ke peta', () => {
    const { canvas } = mount()
    canvas.tabIndex = 0
    act(() => { fireEvent.mouseDown(canvas, { button: 2, clientX: 130, clientY: 80 }); fireEvent.contextMenu(canvas, { clientX: 130, clientY: 80 }) })
    const menu = screen.getByRole('menu', { name: 'Aksi editor' })
    const items = screen.getAllByRole('menuitem')
    expect(items[0].textContent).toContain('Urungkan')
    expect((items[0] as HTMLButtonElement).disabled).toBe(true) // riwayat kosong: tetap tampil, nonaktif
    expect(document.activeElement).not.toBe(items[0])
    act(() => { fireEvent.keyDown(menu, { key: 'End' }) })
    expect(document.activeElement).toBe(items.at(-1))
    act(() => { fireEvent.keyDown(menu, { key: 'Escape' }) })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(canvas)
  })

  it('dibuka mouse: fokus di wadah menu, bukan baris (tanpa cincin); panah turun masuk ke baris aktif pertama', () => {
    const { canvas } = mount()
    act(() => { fireEvent.mouseDown(canvas, { button: 2, clientX: 130, clientY: 80 }); fireEvent.contextMenu(canvas, { clientX: 130, clientY: 80 }) })
    const menu = screen.getByRole('menu', { name: 'Aksi editor' })
    expect(document.activeElement).toBe(menu)
    act(() => { fireEvent.keyDown(menu, { key: 'ArrowDown' }) })
    const first = screen.getAllByRole('menuitem').find((b) => !(b as HTMLButtonElement).disabled)
    expect(document.activeElement).toBe(first)
  })

  it('Shift+F10 di peta: menu terbuka dengan fokus di baris aktif pertama', () => {
    const { canvas } = mount()
    act(() => { fireEvent.keyDown(canvas, { key: 'F10', shiftKey: true }) })
    const first = screen.getAllByRole('menuitem').find((b) => !(b as HTMLButtonElement).disabled)
    expect(document.activeElement).toBe(first)
    // menu muncul di bawah kursor diam: mouseenter tanpa gerak tidak memindah fokus
    act(() => { fireEvent.mouseEnter(screen.getAllByRole('menuitem').at(-1)!.parentElement!) })
    expect(document.activeElement).toBe(first)
  })
})
