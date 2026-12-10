import { describe, expect, it, vi } from 'vitest'

// editorActions mengimpor store → collab.ts membuka WebSocket saat diimpor: arahkan ke port mati
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { matchKeys, normKey, RESERVED } = await import('../src/editorKeys')
const { editorActions } = await import('../src/editorActions')

const ev = (code: string, key: string, m: { ctrl?: boolean; meta?: boolean; alt?: boolean; shift?: boolean } = {}) =>
  ({ code, key, ctrlKey: !!m.ctrl, metaKey: !!m.meta, altKey: !!m.alt, shiftKey: !!m.shift })

describe('matchKeys', () => {
  it('huruf dicocokkan lewat e.key; e.code hanya bila Alt mengubah e.key (Mac)', () => {
    expect(matchKeys(ev('KeyQ', 'q'), ['q'])).toBe(true)
    expect(matchKeys(ev('KeyQ', 'œ', { alt: true }), ['Alt+q'])).toBe(true)
    // AZERTY: tombol posisi Q menghasilkan 'a'
    expect(matchKeys(ev('KeyQ', 'a'), ['a'])).toBe(true)
    expect(matchKeys(ev('KeyQ', 'a'), ['q'])).toBe(false)
    expect(matchKeys(ev('KeyA', 'q'), ['q'])).toBe(true)
    expect(matchKeys(ev('KeyQ', 'a', { alt: true }), ['Alt+q'])).toBe(false)
    expect(matchKeys(ev('KeyQ', 'Q', { shift: true }), ['Shift+q'])).toBe(true)
    expect(matchKeys(ev('Digit2', '2'), ['2'])).toBe(true)
  })
  it('pengubah harus persis sama', () => {
    expect(matchKeys(ev('KeyQ', 'Q', { shift: true }), ['q'])).toBe(false)
    expect(matchKeys(ev('KeyQ', 'q', { ctrl: true }), ['q'])).toBe(false)
    expect(matchKeys(ev('KeyX', 'x'), ['Mod+x'])).toBe(false)
    expect(matchKeys(ev('KeyX', 'x', { ctrl: true }), ['Mod+x'])).toBe(true)
    expect(matchKeys(ev('KeyX', 'x', { meta: true }), ['Mod+x'])).toBe(true)
    expect(matchKeys(ev('KeyV', 'V', { ctrl: true, shift: true }), ['Mod+v'])).toBe(false)
    expect(matchKeys(ev('KeyV', 'V', { ctrl: true, shift: true }), ['Mod+Shift+v'])).toBe(true)
  })
  it('tombol bernama lewat e.key; salah satu dari daftar cukup', () => {
    expect(matchKeys(ev('PageUp', 'PageUp', { alt: true }), ['Alt+PageUp'])).toBe(true)
    expect(matchKeys(ev('PageUp', 'PageUp'), ['Alt+PageUp'])).toBe(false)
    expect(matchKeys(ev('F2', 'F2'), ['q', 'F2'])).toBe(true)
  })
  it('simbol tidak memeriksa Shift (tata letak keyboard berbeda)', () => {
    expect(matchKeys(ev('Slash', '?', { shift: true }), ['?'])).toBe(true)
  })
  it('normKey: urutan pengubah dan huruf besar tidak berpengaruh', () => {
    expect(normKey('Shift+Mod+V')).toBe(normKey('Mod+Shift+v'))
    expect(normKey('Ctrl+x')).toBe(normKey('Mod+x'))
  })
})

describe('RESERVED', () => {
  const R = new Set(RESERVED.map(normKey))
  it('memuat pintasan bawaan', () => {
    for (const k of ['r', 'Shift+r', 'Mod+z', 'Mod+Shift+z', 'Mod+v', 'Mod+c', 'Escape', 'Shift+ArrowLeft', 'e', '[', ']', 'Mod+\\', '/', 'Mod+k', 'Shift+F10', 'ContextMenu', 'Alt+r', 'a'])
      expect(R.has(normKey(k)), k).toBe(true)
  })
  it('tombol yang disiapkan untuk slice belum terpakai', () => {
    for (const k of ['v', 'x', 'F3', 'F8', '?', '1', 'q', 'g', 'F2', 'PageUp', 'PageDown', 'Alt+PageUp', 'Alt+PageDown', 'Mod+x', 'Mod+Shift+v', 'Mod+i'])
      expect(R.has(normKey(k)), k).toBe(false)
  })
  it('keys di registry tidak bertabrakan dengan RESERVED', () => {
    const all = editorActions().flatMap((a) => (a.keys ?? []).map(normKey))
    expect(all.filter((k) => R.has(k))).toEqual([])
  })
})
