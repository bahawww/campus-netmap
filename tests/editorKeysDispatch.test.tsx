/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
import { cleanup, renderHook } from '@testing-library/react'
stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
// Registry tiruan: satu aksi ber-keys untuk menguji dispatcher tanpa menyentuh ALL
const state = { on: true, runs: 0 }
jest.mock('../src/editorActions', () => {
  const { toolActions } = jest.requireActual('../src/editorTools')
  return { editorActions: () => [{ id: 'uji', label: 'Uji', group: 'Ubah', surfaces: ['palette'], keys: ['q', 'Mod+x'], enabled: () => state.on, run: () => { state.runs++ } }, ...toolActions] }
})
const { useEditorShortcuts } = require('../src/components/editorShortcuts')
const { useEditor } = require('../src/editorStore')
const press = (key: string, code: string, init: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true, ...init })
  window.dispatchEvent(e)
  return e
}

afterEach(() => { cleanup(); state.on = true; state.runs = 0 })

describe('dispatcher keys registry', () => {
  it('menjalankan aksi yang cocok dan aktif, lalu berhenti', () => {
    renderHook(() => useEditorShortcuts())
    useEditor.setState({ editing: true, focus: false })
    expect(press('q', 'KeyQ').defaultPrevented).toBe(true)
    expect(state.runs).toBe(1)
    press('x', 'KeyX', { ctrlKey: true })
    expect(state.runs).toBe(2)
    press('x', 'KeyX') // X tanpa Ctrl tetap mode fokus
    expect(state.runs).toBe(2)
    expect(useEditor.getState().focus).toBe(true)
  })
  it('aksi nonaktif tidak dijalankan dan tidak menelan tombol', () => {
    renderHook(() => useEditorShortcuts())
    state.on = false
    expect(press('q', 'KeyQ').defaultPrevented).toBe(false)
    expect(state.runs).toBe(0)
  })
  it('angka saat menggambar tetap masuk ke ukuran ketik', () => {
    renderHook(() => useEditorShortcuts())
    useEditor.setState({ tool: 'rect', draft: [[0, 0]], numInput: '' })
    press('q', 'KeyQ')
    press('5', 'Digit5')
    expect(useEditor.getState().numInput).toBe('5')
    useEditor.setState({ tool: 'select', draft: [], numInput: '' })
  })
  it('Tab dari body atau kanvas tanpa pilihan tidak dibajak; kanvas dengan pilihan memilih objek berikutnya', () => {
    renderHook(() => useEditorShortcuts())
    useEditor.setState({ tool: 'select', draft: [], mode: 'rooms', selectedIds: [] })
    const tab = (t: EventTarget) => { const e = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }); t.dispatchEvent(e); return e }
    expect(tab(document.body).defaultPrevented).toBe(false)
    const canvas = document.createElement('canvas'); canvas.className = 'maplibregl-canvas'; document.body.appendChild(canvas)
    expect(tab(canvas).defaultPrevented).toBe(false) // tanpa pilihan: jalan keluar dari kanvas
    useEditor.setState({ selectedIds: ['x'] })
    expect(tab(canvas).defaultPrevented).toBe(true)
    canvas.remove()
  })
})
