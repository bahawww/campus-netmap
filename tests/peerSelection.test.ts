import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// collab.ts membuka WebSocket saat diimpor: beri location palsu ke port mati
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { peerSelectionsFromStates, provider, setPresence, usePeers } = await import('../src/collab')
const { useEditor } = await import('../src/editorStore')
const { default: SelectionInspector } = await import('../src/components/editor/SelectionInspector')

provider.synced = true
provider.disconnect()

describe('peerSelectionsFromStates', () => {
  it('memetakan id entitas ke daftar rekan lain dan melewati diri sendiri', () => {
    const states = new Map<number, Record<string, unknown>>([
      [1, { user: { name: 'Saya', color: '#111111' }, sel: ['r1', 'r2'] }],
      [2, { user: { name: 'Budi', color: '#e11d48' }, sel: ['r1', 'd1'] }],
      [3, { user: { name: 'Sari', color: '#2563eb' }, sel: ['r1', 'r1', ''] }],
      [4, { user: { name: 'TanpaPilih', color: '#16a34a' }, sel: [] }],
      [5, { sel: ['r1'] }], // tanpa user: diabaikan
      [6, { user: { name: 'Rusak', color: '#f59e0b' }, sel: 'bukan-array' }],
    ])
    const map = peerSelectionsFromStates(states, 1)
    expect([...map.keys()].sort()).toEqual(['d1', 'r1'])
    expect(map.get('r1')).toEqual([
      { id: 2, user: { name: 'Budi', color: '#e11d48' } },
      { id: 3, user: { name: 'Sari', color: '#2563eb' } },
    ])
    expect(map.get('d1')).toEqual([
      { id: 2, user: { name: 'Budi', color: '#e11d48' } },
    ])
    expect(map.has('r2')).toBe(false)
  })
})

describe('publikasi pilihan editor ke awareness', () => {
  it('hanya mengirim saat pilihan berubah di mode edit dan mengosongkan saat keluar', () => {
    useEditor.getState().setEditing(false)
    const spy = vi.spyOn(provider.awareness, 'setLocalStateField')

    // Di luar mode edit: perubahan selectedIds tidak memicu publikasi
    useEditor.setState({ selectedIds: ['r1'] })
    expect(spy).not.toHaveBeenCalledWith('sel', expect.anything())

    // Masuk mode edit lalu pilih r1 -> kirim sekali
    useEditor.getState().setEditing(true)
    useEditor.getState().select(['r1'])
    expect(provider.awareness.getLocalState()?.sel).toEqual(['r1'])
    const selCalls = () => spy.mock.calls.filter(([k]) => k === 'sel').length
    expect(selCalls()).toBe(1)

    // Perubahan kursor / field lain & setPresence dengan sel sama tidak memicu spam
    useEditor.getState().setCursor([107.6, -6.9])
    setPresence({ sel: ['r1'] })
    expect(selCalls()).toBe(1)

    // Keluar mode edit -> kosongkan sel
    useEditor.getState().setEditing(false)
    expect(provider.awareness.getLocalState()?.sel).toEqual([])
    expect(selCalls()).toBe(2)

    spy.mockRestore()
  })
})

describe('SelectionInspector pemberitahuan rekan', () => {
  const baseCtx = {
    data: { buildings: [], rooms: { type: 'FeatureCollection', features: [] }, devices: { type: 'FeatureCollection', features: [] }, links: [], doors: { type: 'FeatureCollection', features: [] } },
    selectedIds: ['r1'],
    floors: [],
    sel: [],
    devs: [],
    ed: {} as never,
    updateRoom: vi.fn(),
    setPts: vi.fn(),
    setStairRange: vi.fn(),
    link: undefined,
    dev: undefined,
    door: undefined,
    room: undefined,
    pts: undefined,
    size: undefined,
    c: undefined,
  } as never

  it('menampilkan pemberitahuan inline dengan titik warna saat rekan lain memilih id sama', () => {
    usePeers.setState({
      peers: [
        { id: 2, user: { name: 'Budi', color: '#e11d48' }, cursor: null, sel: ['r1'], bid: 'b1', level: 0, view: null },
        { id: 3, user: { name: 'Sari', color: '#2563eb' }, cursor: null, sel: ['r2'], bid: 'b1', level: 0, view: null },
      ],
    })
    const html = renderToStaticMarkup(createElement(SelectionInspector, { ctx: baseCtx }))
    expect(html).toContain('Sedang diedit juga oleh')
    expect(html).toContain('Budi')
    expect(html).toContain('#e11d48')
    expect(html).not.toContain('Sari')
  })

  it('tidak tampil bila tidak ada rekan yang memilih id terpilih', () => {
    usePeers.setState({
      peers: [{ id: 3, user: { name: 'Sari', color: '#2563eb' }, cursor: null, sel: ['r2'], bid: 'b1', level: 0, view: null }],
    })
    const html = renderToStaticMarkup(createElement(SelectionInspector, { ctx: baseCtx }))
    expect(html).not.toContain('Sedang diedit juga oleh')
    usePeers.setState({ peers: [] })
  })
})
