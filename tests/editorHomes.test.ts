import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { editorActions } = await import('../src/editorActions')
const { normKey, RESERVED } = await import('../src/editorKeys')
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { default: HelpPanel } = await import('../src/components/editor/HelpPanel')

const all = editorActions()
const inMode = (m: 'rooms' | 'building') => all.filter((a) => (a.when ?? 'both') !== (m === 'rooms' ? 'building' : 'rooms'))

describe('registry editor: satu rumah, satu nama', () => {
  it('label unik (room-split = tool:split: menu klik-kanan vs dok, satu nama)', () => {
    const labels = all.filter((a) => a.id !== 'room-split').map((a) => a.label)
    expect(labels.filter((l, i) => labels.indexOf(l) !== i)).toEqual([])
    expect(all.find((a) => a.id === 'room-split')!.label).toBe(all.find((a) => a.id === 'tool:split')!.label)
  })
  it('keys unik per mode (rooms / building)', () => {
    for (const m of ['rooms', 'building'] as const) {
      const ks = inMode(m).flatMap((a) => (a.keys ?? []).map(normKey))
      expect(ks.filter((k, i) => ks.indexOf(k) !== i), m).toEqual([])
    }
  })
  it('tiap aksi punya minimal satu surface', () => {
    expect(all.filter((a) => !a.surfaces?.length).map((a) => a.id)).toEqual([])
  })
  it('pintasan di HelpPanel = yang didispatch', () => {
    const reserved = new Set(RESERVED.map(normKey))
    for (const a of all.filter((x) => x.shortcut)) {
      const k = normKey(a.shortcut!)
      if (a.keys) expect(a.keys.map(normKey), a.id).toContain(k) // dispatch registry
      else expect(reserved.has(k), a.id).toBe(true) // kasus khusus di editorShortcuts.ts
    }
    expect(all.filter((x) => x.keys && !x.shortcut).map((x) => x.id), 'keys tanpa label pintasan').toEqual([])
    const html = renderToStaticMarkup(createElement(HelpPanel, { onClose: () => {} }))
    for (const a of all.filter((x) => x.shortcut)) expect(html, a.id).toContain(a.label.replace(/&/g, '&amp;'))
  })
  it('keys registry tidak memakai tombol RESERVED', () => {
    const reserved = new Set(RESERVED.map(normKey))
    expect(all.flatMap((a) => (a.keys ?? []).map(normKey)).filter((k) => reserved.has(k))).toEqual([])
  })
  it('huruf a dan x tanpa pengubah milik ketik ukuran; hanya sakelar fokus memakai x', () => {
    const using = (letters: string[]) => all.filter((a) => (a.keys ?? []).some((k) => letters.includes(normKey(k)))).map((a) => a.id)
    expect(using(['a', 'shift+a'])).toEqual([])
    expect(using(['x', 'shift+x'])).toEqual(['tool:focus'])
  })
})
