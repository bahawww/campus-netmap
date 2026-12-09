// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import type { EditorAction } from '../src/editorActions'

vi.stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { menuItems, menuKind } = await import('../src/editorMenu')
const { actionKbd } = await import('../src/editorKeys')

const a = (id: string, group: EditorAction['group'], on = true): EditorAction => ({ id, label: id, group, surfaces: ['menu'], enabled: () => on, run: () => {} })
const REG = [a('delete', 'Ubah'), a('duplicate', 'Ubah'), a('split', 'Ruangan'), a('cable', 'Jaringan'), a('arrange', 'Susun'), a('zoom', 'Tampilan'), a('all', 'Pilih'), a('off', 'Ubah', false),
  { ...a('palette-only', 'Ubah'), surfaces: ['palette'] } as EditorAction]
const ids = (k: Parameters<typeof menuItems>[0], can = { undo: false, redo: true }) => menuItems(k, REG, can).map((x) => x.id)

describe('menu klik-kanan: isi kontekstual', () => {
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

  it('urutan grup ikut Properti per jenis; Hapus selalu terakhir; nonaktif & non-menu disembunyikan', () => {
    expect(ids('room')).toEqual(['undo', 'redo', 'cable', 'split', 'arrange', 'duplicate', 'all', 'zoom', 'delete'])
    expect(ids('device')).toEqual(['undo', 'redo', 'cable', 'arrange', 'duplicate', 'all', 'zoom', 'split', 'delete'])
    expect(ids('multi')).toEqual(['undo', 'redo', 'arrange', 'split', 'cable', 'duplicate', 'all', 'zoom', 'delete'])
    expect(ids('link')).toEqual(['undo', 'redo', 'cable', 'duplicate', 'all', 'zoom', 'split', 'arrange', 'delete'])
    expect(ids('door')).toEqual(['undo', 'redo', 'duplicate', 'all', 'zoom', 'split', 'cable', 'arrange', 'delete'])
    expect(ids('empty')).toEqual(['undo', 'redo', 'duplicate', 'all', 'cable', 'split', 'arrange', 'zoom', 'delete'])
  })

  it('urungkan/ulangi tetap tampil tapi nonaktif bila kosong; Hapus berbahaya dan grup sendiri', () => {
    const m = menuItems('room', REG, { undo: false, redo: true })
    expect(m[0]).toMatchObject({ id: 'undo', disabled: true, kbd: 'ctrl+z' })
    expect(m[1]).toMatchObject({ id: 'redo', disabled: false })
    const del = m.at(-1)!
    expect(del).toMatchObject({ id: 'delete', danger: true })
    expect(del.group).not.toBe(m.at(-2)!.group)
  })

  it('pintasan registry ke format Kbd, nama tombol panjang disingkat', () => {
    expect(actionKbd({ shortcut: 'Ctrl+Shift+V' })).toBe('ctrl+shift+v')
    expect(actionKbd({ shortcut: 'Delete' })).toBe('del')
    expect(actionKbd({ keys: ['Alt+PageUp'] })).toBe('alt+pgup')
    expect(actionKbd({})).toBeUndefined()
  })
})
