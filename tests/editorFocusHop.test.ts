// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { focusHop, dblRename } = await import('../src/components/editorShortcuts')
const { useRenameFocus } = await import('../src/inspActions')
const { useEditor } = await import('../src/editorStore')
const { useDataStore } = await import('../src/dataStore')

const key = (k: string, target: EventTarget | null, mods: Partial<KeyboardEvent> = {}) =>
  ({ key: k, target, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods })

function mount() {
  document.body.innerHTML = `
    <canvas class="maplibregl-canvas" tabindex="0"></canvas>
    <div role="region" aria-label="Properti">
      <input type="hidden" /><input disabled /><input id="name" value="R-101" />
      <input id="w" /><button id="b">x</button>
      <div role="combobox" aria-expanded="true"><input id="open" /></div>
    </div>`
  return (id: string) => document.getElementById(id)!
}
afterEach(() => { document.body.innerHTML = '' })

describe('focusHop', () => {
  it('Enter di peta dengan pilihan memfokus isian pertama Properti dan memilih teksnya', () => {
    const $ = mount()
    const canvas = document.querySelector('canvas')!
    expect(focusHop(key('Enter', canvas), true)).toBe(true)
    expect(document.activeElement).toBe($('name'))
    expect(focusHop(key('Enter', document.body), true)).toBe(true)
  })
  it('Enter tanpa pilihan, dengan pengubah, atau fokus di tombol tidak diambil', () => {
    const $ = mount()
    expect(focusHop(key('Enter', document.body), false)).toBe(false)
    expect(focusHop(key('Enter', document.body, { shiftKey: true }), true)).toBe(false)
    expect(focusHop(key('Enter', $('b')), true)).toBe(false)
  })
  it('Esc di isian Properti kembali ke kanvas tanpa melepas pilihan', () => {
    const $ = mount()
    useEditor.setState({ selectedIds: ['r1'] })
    $('w').focus()
    expect(focusHop(key('Escape', $('w')), true)).toBe(true)
    expect(document.activeElement).toBe(document.querySelector('canvas'))
    expect(useEditor.getState().selectedIds).toEqual(['r1'])
  })
  it('Esc di pemilih yang terbuka atau di luar Properti tidak diambil', () => {
    const $ = mount()
    expect(focusHop(key('Escape', $('open')), true)).toBe(false)
    expect(focusHop(key('Escape', document.querySelector('canvas')), true)).toBe(false)
  })
})

describe('dblRename', () => {
  const room = { type: 'Feature', properties: { id: 'r1', name: 'R' }, geometry: { type: 'Polygon', coordinates: [] } }
  const data = { rooms: { type: 'FeatureCollection', features: [room] }, devices: { type: 'FeatureCollection', features: [] }, links: [], doors: { type: 'FeatureCollection', features: [] } }
  it('alat Pilih + satu ruangan terpilih di kanvas = minta fokus nama', () => {
    useDataStore.setState({ data } as never)
    useEditor.setState({ selectedIds: ['r1'] })
    useRenameFocus.getState().clear()
    expect(dblRename('select', document.createElement('canvas'))).toBe(true)
    expect(useRenameFocus.getState().want).toBe(true)
  })
  it('klik kedua mengenai pegangan geser perangkat yang baru muncul: tetap ganti nama; pegangan titik tidak', () => {
    useDataStore.setState({ data } as never)
    useEditor.setState({ selectedIds: ['r1'] })
    const marker = document.createElement('div'); marker.className = 'maplibregl-marker'
    const move = document.createElement('div'); move.className = 'cursor-move'; marker.appendChild(move)
    const vertex = document.createElement('div'); vertex.className = 'cursor-grab'; marker.appendChild(vertex)
    expect(dblRename('select', vertex)).toBe(false)
    expect(dblRename('select', move)).toBe(true)
  })
  it('alat lain, target bukan kanvas, atau tanpa pilihan: biarkan (zoom/titik poligon tetap)', () => {
    useDataStore.setState({ data } as never)
    useEditor.setState({ selectedIds: ['r1'] })
    useRenameFocus.getState().clear()
    expect(dblRename('poly', document.createElement('canvas'))).toBe(false)
    expect(dblRename('select', document.createElement('div'))).toBe(false)
    useEditor.setState({ selectedIds: [] })
    expect(dblRename('select', document.createElement('canvas'))).toBe(false)
    expect(useRenameFocus.getState().want).toBe(false)
  })
})
