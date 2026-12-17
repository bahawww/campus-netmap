// @vitest-environment happy-dom
// dihapus di Fase 4, pengganti: tests/ui/ (pintasan editor mengabaikan SegmentedControl, tab, Selector src/ui)
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
// Registry hanya berisi alat/sakelar nyata: X (mode fokus) harus tetap jalan lewat dispatch registry
vi.mock('../src/editorActions', async () => { const { toolActions } = await import('../src/editorTools'); return { editorActions: () => toolActions } })
const { useEditorShortcuts } = await import('../src/components/editorShortcuts')
const { useEditor } = await import('../src/editorStore')

const press = (el: Element, key: string, code: string) => {
  const e = new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true })
  el.dispatchEvent(e)
  return e
}

afterEach(() => { cleanup(); document.body.innerHTML = '' })

describe('pintasan editor tidak mengambil tombol kontrol Astryx', () => {
  it('panah dan huruf di grup segmen, tab, dan pemilih terbuka diabaikan editor', () => {
    renderHook(() => useEditorShortcuts())
    useEditor.setState({ editing: true, focus: false, tool: 'rect', help: false, draft: [], selectedIds: ['x'] })
    document.body.innerHTML = `
      <div role="radiogroup"><button role="radio" id="seg">Satu</button></div>
      <div role="tablist"><button role="tab" id="tab">Struktur</button></div>
      <button role="combobox" aria-haspopup="listbox" aria-expanded="true" id="sel">Pilih</button>
      <button role="combobox" aria-haspopup="listbox" aria-expanded="false" id="closed">Pilih</button>`
    const seg = document.getElementById('seg')!
    const tab = document.getElementById('tab')!
    const sel = document.getElementById('sel')!
    const closed = document.getElementById('closed')!
    const before = useEditor.getState().focus
    press(seg, 'ArrowLeft', 'ArrowLeft')
    press(tab, 'v', 'KeyV')
    press(sel, 'Escape', 'Escape')
    expect(useEditor.getState().tool).toBe('rect')
    expect(useEditor.getState().selectedIds).toEqual(['x'])
    expect(useEditor.getState().focus).toBe(before)
    // Pemilih yang tertutup tetap membiarkan pintasan jalan
    press(closed, 'x', 'KeyX')
    expect(useEditor.getState().focus).toBe(!before)
  })
})
