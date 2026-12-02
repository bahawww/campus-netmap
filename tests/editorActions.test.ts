import { describe, expect, it, vi } from 'vitest'
import { nextEnabled } from '../src/components/editor/menuNav'
import { matchingIds } from '../src/editorSimilar'
import type { Devices, Link, Rooms } from '../src/types'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' }) // collab membuka WebSocket saat diimpor
const { editorActions } = await import('../src/editorActions')
const { useEditor } = await import('../src/editorStore')

const room = (id: string, kind: 'room' | 'corridor', use?: string, level = 0, building = 'b1') =>
  ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[]] }, properties: { id, building, level, kind, name: id, ...(use ? { use } : {}) } }) as Rooms['features'][number]
const dev = (id: string, type: 'ap' | 'switch', level = 0) =>
  ({ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { id, building: 'b1', level, type, name: id, ip: '', status: 'up', room: '' } }) as Devices['features'][number]
const lk = (id: string, a: string, b: string, kind: Link['kind']): Link => ({ id, a, b, kind })

const rooms = [room('r1', 'room', 'Lab'), room('r2', 'room', 'Lab'), room('r3', 'room', 'Kelas'), room('r4', 'room'), room('c1', 'corridor'), room('r5', 'room', 'Lab', 1)]
const devices = [dev('a1', 'ap'), dev('a2', 'ap'), dev('s1', 'switch'), dev('a3', 'ap', 1)]
const links = [lk('l1', 's1', 'a1', 'utp'), lk('l2', 's1', 'a2', 'utp'), lk('l3', 'a1', 'a2', 'fiber'), lk('l4', 's1', 'a3', 'utp')]
const m = (sel: string[]) => matchingIds(sel, rooms, devices, links, 'b1', 0).sort()

describe('matchingIds', () => {
  it('ruangan: jenis + fungsi sama, hanya di lantai ini', () => expect(m(['r1'])).toEqual(['r1', 'r2']))
  it('seed tanpa fungsi: cukup jenis sama', () => expect(m(['r4'])).toEqual(['r1', 'r2', 'r3', 'r4']))
  it('koridor tidak ikut ruangan', () => expect(m(['c1'])).toEqual(['c1']))
  it('perangkat: tipe sama', () => expect(m(['a1'])).toEqual(['a1', 'a2']))
  it('kabel: jenis sama, kedua ujung di lantai ini', () => expect(m(['l1'])).toEqual(['l1', 'l2']))
  it('campuran = gabungan per kategori', () => expect(m(['r3', 's1'])).toEqual(['r3', 's1']))
  it('pilihan kosong = kosong', () => expect(m([])).toEqual([]))
})

describe('nextEnabled', () => {
  it('lompat yang nonaktif dan berputar', () => {
    const e = [true, false, true]
    expect(nextEnabled(e, 0, 1)).toBe(2)
    expect(nextEnabled(e, 2, 1)).toBe(0)
    expect(nextEnabled(e, 0, -1)).toBe(2)
  })
  it('Home/End dari -1', () => {
    const e = [false, true, true, false]
    expect(nextEnabled(e, -1, 1)).toBe(1)
    expect(nextEnabled(e, -1, -1)).toBe(2)
  })
  it('semua nonaktif / kosong = -1', () => {
    expect(nextEnabled([false, false], 0, 1)).toBe(-1)
    expect(nextEnabled([], -1, 1)).toBe(-1)
  })
})

describe('registry editorActions', () => {
  const all = editorActions()
  it('id unik', () => expect(new Set(all.map((a) => a.id)).size).toBe(all.length))
  it('enabled() aman dipanggil tanpa data/pilihan', () => {
    for (const a of all) expect(() => a.enabled(), a.id).not.toThrow()
    expect(all.filter((a) => a.enabled()).map((a) => a.id)).toEqual([]) // belum mode edit: semua nonaktif
  })
  it('mode edit tanpa data: hanya yang tanpa pilihan aktif', () => {
    useEditor.setState({ editing: true, selectedIds: [] })
    expect(all.filter((a) => a.enabled()).map((a) => a.id).sort()).toEqual(['layers-hide-links', 'layers-lock-rooms', 'select-all', 'zoom-selection']) // toggle layer = tampilan, tak butuh data
    useEditor.setState({ editing: false })
  })
})
