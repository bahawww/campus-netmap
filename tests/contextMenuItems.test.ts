/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
import type { EditorAction } from '../src/editorActions'

stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { menuItems, menuKind } = require('../src/editorMenu')
const { actionKbd } = require('../src/editorKeys')
const a = (id: string, group: EditorAction['group'], on = true): EditorAction => ({ id, label: id, group, surfaces: ['menu'], enabled: () => on, run: () => {} })
const REG = [a('delete', 'Ubah'), a('copy', 'Ubah'), a('paste', 'Ubah'), a('duplicate', 'Ubah'), a('insp-rename', 'Ubah'), a('rotate-cw', 'Ubah'), a('flip-h', 'Ubah'),
  a('room-split', 'Ruangan'), a('cable-x', 'Jaringan'), a('arrange-left', 'Susun'), a('zoom-selection', 'Tampilan'), a('select-matching', 'Pilih'), a('floor-move-up', 'Ubah'), a('off', 'Ubah', false),
  { ...a('palette-only', 'Ubah'), surfaces: ['palette'] } as EditorAction]
const FLOORS = [{ level: 1, name: 'Lantai 1', current: true, run: () => {} }, { level: 2, name: 'Lantai 2', current: false, kbd: 'alt+pgup', run: () => {} }]
const menu = (k: Parameters<typeof menuItems>[0], can = { undo: false, redo: true }) => menuItems(k, REG, can, FLOORS)
const ids = (m: ReturnType<typeof menuItems>) => m.map((x) => x.id)
const sub = (m: ReturnType<typeof menuItems>, id: string) => m.find((x) => x.id === id)!.items!

describe('menu klik-kanan: isi kontekstual (Popup R)', () => {
  it('jenis dari pilihan', () => {
    const d = {
      links: [{ id: 'l1' }], doors: { features: [{ properties: { id: 'p1' } }] }, devices: { features: [{ properties: { id: 'd1' } }] }, rooms: { features: [{ properties: { id: 'r1' } }] },
    } as never
    expect(menuKind([], d)).toBe('empty')
    expect(menuKind(['r1'], d)).toBe('room')
    expect(menuKind(['d1'], d)).toBe('device')
    expect(menuKind(['l1'], d)).toBe('link')
    expect(menuKind(['p1'], d)).toBe('door')
    expect(menuKind(['r1', 'd1'], d)).toBe('multi')
    expect(menuKind(['r1'], null)).toBe('empty')
  })

  it('pilihan: paling banyak 11 baris berurutan tetap, sisanya di submenu; Hapus terakhir', () => {
    const m = menu('device')
    expect(ids(m)).toEqual(['insp-rename', 'duplicate', 'copy', 'paste', 'floor', 'rotate', 'cable', 'zoom-selection', 'select-matching', 'more', 'delete'])
    expect(m.length).toBeLessThanOrEqual(11)
    expect(ids(sub(m, 'rotate'))).toEqual(['rotate-cw', 'flip-h'])
    expect(ids(sub(m, 'cable'))).toEqual(['cable-x'])
    expect(sub(m, 'floor').map((x) => [x.label, !!x.disabled])).toEqual([['Lantai 1', true], ['Lantai 2', false]])
    // tidak ada aksi menu yang hilang; yang nonaktif dan non-menu tetap disembunyikan
    expect(ids(sub(m, 'more'))).toEqual(['undo', 'redo', 'room-split', 'arrange-left'])
    expect(m.at(-1)).toMatchObject({ id: 'delete', danger: true })
    expect(m.at(-1)!.group).not.toBe(m.at(-2)!.group)
  })

  it('kanvas kosong: urungkan/ulangi di atas, nonaktif bila kosong', () => {
    const m = menu('empty')
    expect(m[0]).toMatchObject({ id: 'undo', disabled: true, kbd: 'ctrl+z' })
    expect(m[1]).toMatchObject({ id: 'redo', disabled: false })
    expect(ids(m)).not.toContain('floor')
  })

  it('pintasan registry ke format Kbd, nama tombol panjang disingkat', () => {
    expect(actionKbd({ shortcut: 'Ctrl+Shift+V' })).toBe('ctrl+shift+v')
    expect(actionKbd({ shortcut: 'Delete' })).toBe('del')
    expect(actionKbd({ keys: ['Alt+PageUp'] })).toBe('alt+pgup')
    expect(actionKbd({})).toBeUndefined()
  })
})
