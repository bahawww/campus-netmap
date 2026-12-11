import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { attachValidator, checkEntity, makeWhoOf } from '../server/validate'
import { rectRing } from '../src/geo'

const tick = () => new Promise((r) => setTimeout(r, 0))

const mkBuilding = (id = 'b1') => ({
  id,
  name: `Gedung ${id}`,
  center: [110.4305, -7.0495],
  outline: rectRing([110.43, -7.05], [110.431, -7.049]),
  zoom: 19,
  floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }],
})

const mkView = (overrides: Record<string, unknown> = {}) => ({
  id: 'v1',
  name: 'Sudut NOC Lantai 2',
  bid: 'b1',
  level: 1,
  is3d: true,
  mode: 'tembus',
  explode: 1.5,
  showCoverage: true,
  showLinks: true,
  traceSel: { kind: 'dev', id: 'd1' },
  center: [110.4305, -7.0495],
  zoom: 19,
  pitch: 60,
  bearing: 30,
  colorMode: 'util',
  section: { active: true, box: false, x: { on: true, min: 0, max: 0.65 }, y: { on: false, min: 0.15, max: 0.85 }, z: { on: false, min: 0, max: 0.65 } },
  ...overrides,
})

function setup() {
  const doc = new Y.Doc()
  doc.getMap('buildings').set('b1', mkBuilding('b1'))
  const editorConn = {}
  const viewerConn = {}
  delete (globalThis as { netmapValidator?: boolean }).netmapValidator
  attachValidator(
    doc as never,
    makeWhoOf(new WeakMap([
      [editorConn, { name: 'Ed', role: 'editor' }],
      [viewerConn, { name: 'Vi', role: 'viewer' }],
    ])),
    () => undefined,
  )
  return { doc, editorConn, viewerConn }
}

describe('validator server: Y.Map views (preset tim)', () => {
  it('tulisan editor yang sah bertahan (termasuk bid kosong & traceSel null/cable)', async () => {
    const { doc, editorConn } = setup()
    const views = doc.getMap('views')
    doc.transact(() => {
      views.set('v1', mkView())
      views.set('v2', mkView({ id: 'v2', name: 'Ringkasan', bid: '', level: 0, traceSel: null }))
      views.set('v3', mkView({ id: 'v3', name: 'Jejak Kabel', traceSel: { kind: 'cable', id: 'l1' } }))
    }, editorConn)
    await tick()
    expect(views.has('v1')).toBe(true)
    expect(views.has('v2')).toBe(true)
    expect(views.has('v3')).toBe(true)
  })

  it('nilai di luar batas atau gedung tidak ada ditolak & dikembalikan', async () => {
    const { doc, editorConn } = setup()
    const views = doc.getMap('views')
    const badCases: [string, Record<string, unknown>][] = [
      ['nama-panjang', mkView({ id: 'nama-panjang', name: 'x'.repeat(81) })],
      ['nama-kosong', mkView({ id: 'nama-kosong', name: '   ' })],
      ['gedung-hilang', mkView({ id: 'gedung-hilang', bid: 'tidak-ada' })],
      ['lantai-hilang', mkView({ id: 'lantai-hilang', level: 2 })], // audit S7: gedung b1 hanya punya lantai 0 dan 1
      ['mode-asing', mkView({ id: 'mode-asing', mode: 'xray' })],
      ['explode-besar', mkView({ id: 'explode-besar', explode: 4 })],
      ['zoom-besar', mkView({ id: 'zoom-besar', zoom: 25 })],
      ['pitch-besar', mkView({ id: 'pitch-besar', pitch: 90 })],
      ['bearing-besar', mkView({ id: 'bearing-besar', bearing: 200 })],
      ['trace-asing', mkView({ id: 'trace-asing', traceSel: { kind: 'room', id: 'r1' } })],
      ['pusat-luar', mkView({ id: 'pusat-luar', center: [999, 0] })],
      ['warna-asing', mkView({ id: 'warna-asing', colorMode: 'rainbow' })],
      ['potong-luar', mkView({ id: 'potong-luar', section: { active: true, box: false, x: { on: true, min: 0, max: 1.2 }, y: { on: false, min: 0, max: 1 }, z: { on: false, min: 0, max: 1 } } })],
      ['potong-terbalik', mkView({ id: 'potong-terbalik', section: { active: true, box: true, x: { on: true, min: 0.8, max: 0.3 }, y: { on: false, min: 0, max: 1 }, z: { on: false, min: 0, max: 1 } } })],
      ['potong-rusak', mkView({ id: 'potong-rusak', section: { active: 'ya', box: false } })],
    ]
    for (const [key, val] of badCases) {
      expect(checkEntity(doc as never, 'views', key, val)).not.toBeNull()
      doc.transact(() => views.set(key, val), editorConn)
    }
    await tick()
    for (const [key] of badCases) expect(views.has(key)).toBe(false)
  })

  it('viewer tidak boleh menulis atau menghapus views', async () => {
    const { doc, editorConn, viewerConn } = setup()
    const views = doc.getMap('views')
    doc.transact(() => views.set('v1', mkView()), editorConn)
    await tick()
    expect(views.has('v1')).toBe(true)

    doc.transact(() => views.set('v2', mkView({ id: 'v2' })), viewerConn)
    await tick()
    expect(views.has('v2')).toBe(false)

    doc.transact(() => views.delete('v1'), viewerConn)
    await tick()
    expect(views.has('v1')).toBe(true)
  })

  it('stillReferenced & kaskade: hapus gedung ber-view ditolak; gedung baru ditolak membuang view-nya', async () => {
    const { doc, editorConn } = setup()
    const buildings = doc.getMap('buildings')
    const views = doc.getMap('views')
    doc.transact(() => views.set('v1', mkView()), editorConn)
    await tick()

    // Hapus gedung tanpa menghapus view yang merujuknya → dikembalikan
    doc.transact(() => buildings.delete('b1'), editorConn)
    await tick()
    expect(buildings.has('b1')).toBe(true)

    // Transaksi campuran: gedung baru b2 ditolak (nama > 200) + view sah merujuk b2 → kaskade membuang view
    doc.transact(() => {
      buildings.set('b2', { ...mkBuilding('b2'), name: 'g'.repeat(201) })
      views.set('v2', mkView({ id: 'v2', bid: 'b2' }))
    }, editorConn)
    await tick()
    expect(buildings.has('b2')).toBe(false)
    expect(views.has('v2')).toBe(false)

    // Hapus gedung + view bersama dalam satu transaksi → berhasil
    doc.transact(() => {
      buildings.delete('b1')
      views.delete('v1')
    }, editorConn)
    await tick()
    expect(buildings.has('b1')).toBe(false)
    expect(views.has('v1')).toBe(false)
  })
})
