import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { getLinks, plan, validateMap, type Change } from '../server/mcpMap.ts'
import { findIssues } from '../src/checks'
import { setFloorHeights } from '../src/links'
import type { Data } from '../src/dataStore'
import type { Building } from '../src/types'

// Aturan perangkat dan kabel lewat MCP harus sama dengan tab Cek di editor (src/checks.ts):
// IP bukan IPv4 ditolak, MAC salah, port penuh, dan kabel UTP > 90/100 m (jalur mendatar + naik/turun lantai) diperingatkan.
type Pt = [number, number]
const LNG = 107.6, LAT = -6.9
const mx = 111320 * Math.cos((LAT * Math.PI) / 180), my = 110574
const at = (x: number, y: number): Pt => [LNG + x / mx, LAT + y / my]
const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)]

function rng(seed: number) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

function baseDoc() {
  const doc = new Y.Doc()
  doc.getMap('buildings').set('B1', { id: 'B1', name: 'Gedung T', center: at(30, 10), outline: box(0, 0, 60, 20), zoom: 19, floors: [{ level: 0, name: 'Lantai 1', height: 4 }, { level: 1, name: 'Lantai 2' }] })
  doc.getMap('rooms').set('R1', { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...box(0, 0, 60, 20), at(0, 0)]] }, properties: { id: 'R1', name: 'Ruang Server', kind: 'room', building: 'B1', level: 0 } })
  doc.getMap('rooms').set('R2', { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...box(0, 0, 60, 20), at(0, 0)]] }, properties: { id: 'R2', name: 'Ruang Atas', kind: 'room', building: 'B1', level: 1 } })
  return doc
}
const commit = (doc: Y.Doc, changes: Change[]) => doc.transact(() => { for (const c of changes) { const m = doc.getMap(c.kind); if (c.after === undefined) m.delete(c.key); else m.set(c.key, c.after) } })

function editorData(doc: Y.Doc): Data {
  const vals = (k: string) => [...doc.getMap(k).values()] as never[]
  const buildings = vals('buildings') as unknown as Building[]
  setFloorHeights(buildings)
  return { buildings, rooms: { type: 'FeatureCollection', features: vals('rooms') }, devices: { type: 'FeatureCollection', features: vals('devices') }, links: vals('links'), doors: { type: 'FeatureCollection', features: [] } } as unknown as Data
}

describe('MCP: aturan perangkat dan kabel sama dengan editor', () => {
  it('add_device dan update_device menolak IP yang bukan IPv4; IP kosong tetap diisi otomatis', () => {
    const doc = baseDoc()
    for (const ip of ['10.0.0.256', '10.0.0', 'abc', '10.0.0.1/24', '010.0.0.1']) {
      const r = plan(doc, [{ op: 'add_device', name: 'SW Uji', type: 'switch', building: 'Gedung T', level: 0, at: { room: 'Ruang Server' }, ip }])
      expect(JSON.stringify(r.errors), ip).toMatch(/tidak valid/)
      expect(r.changes).toEqual([])
    }
    const ok = plan(doc, [{ op: 'add_device', name: 'SW Uji', type: 'switch', building: 'Gedung T', level: 0, at: { room: 'Ruang Server' }, ip: ' 10.0.0.20 ' }])
    expect(ok.errors).toEqual([])
    commit(doc, ok.changes)
    const bad = plan(doc, [{ op: 'update_device', device: 'SW Uji', set: { ip: '300.1.1.1' } }])
    expect(JSON.stringify(bad.errors)).toMatch(/tidak valid/)
    const good = plan(doc, [{ op: 'update_device', device: 'SW Uji', set: { ip: '10.0.0.21' } }])
    expect(good.errors).toEqual([])
    const auto = plan(doc, [{ op: 'add_device', name: 'AP Uji', type: 'ap', building: 'Gedung T', level: 0, at: { room: 'Ruang Server' } }])
    expect(auto.errors).toEqual([])
  })

  it('MAC yang salah diperingatkan (tidak ditolak), sama dengan editor', () => {
    const doc = baseDoc()
    const r = plan(doc, [{ op: 'add_device', name: 'SW Mac', type: 'switch', building: 'Gedung T', level: 0, at: { room: 'Ruang Server' }, mac: 'zz:zz' }])
    expect(r.errors).toEqual([])
    expect(r.warnings.join('\n')).toMatch(/MAC "zz:zz" untuk SW Mac tidak valid/)
    commit(doc, r.changes)
    expect(validateMap(doc).warnings.map((x) => x.warning)).toContain('MAC "zz:zz" tidak valid')
    const fine = plan(doc, [{ op: 'update_device', device: 'SW Mac', set: { mac: '00:1a:2b:3c:4d:5e' } }])
    expect(fine.warnings).toEqual([])
  })

  it('kabel ke switch yang portnya sudah penuh diperingatkan di plan_changes', () => {
    const doc = baseDoc()
    const r = plan(doc, [
      { op: 'add_device', name: 'SW Kecil', type: 'switch', building: 'Gedung T', level: 0, at: { localM: [5, 5] }, ports: 2 },
      { op: 'add_device', name: 'AP 1', type: 'ap', building: 'Gedung T', level: 0, at: { localM: [10, 5] } },
      { op: 'add_device', name: 'AP 2', type: 'ap', building: 'Gedung T', level: 0, at: { localM: [15, 5] } },
      { op: 'add_device', name: 'AP 3', type: 'ap', building: 'Gedung T', level: 0, at: { localM: [20, 5] } },
      { op: 'add_link', a: 'SW Kecil', b: 'AP 1', kind: 'utp', portA: 'Gi1' },
      { op: 'add_link', a: 'SW Kecil', b: 'AP 2', kind: 'utp', portA: 'Gi2' },
    ])
    expect(r.errors).toEqual([])
    expect(r.warnings).toEqual([])
    commit(doc, r.changes)
    const over = plan(doc, [{ op: 'add_link', a: 'SW Kecil', b: 'AP 3', kind: 'utp', portA: 'Gi3' }])
    expect(over.errors).toEqual([])
    expect(over.warnings.join('\n')).toMatch(/SW Kecil: 3 port terpakai kabel, padahal hanya 2 port/)
    // wireless tidak memakan port
    expect(plan(doc, [{ op: 'add_link', a: 'SW Kecil', b: 'AP 3', kind: 'wireless' }]).warnings).toEqual([])
  })

  it('kabel UTP antar lantai dihitung dengan naik lantai: 88 m datar + 4 m naik = 92 m diperingatkan', () => {
    const doc = baseDoc()
    doc.getMap('buildings').set('B1', { ...(doc.getMap('buildings').get('B1') as object), outline: box(0, 0, 100, 20) })
    doc.getMap('rooms').set('R1', { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...box(0, 0, 100, 20), at(0, 0)]] }, properties: { id: 'R1', name: 'Ruang Server', kind: 'room', building: 'B1', level: 0 } })
    doc.getMap('rooms').set('R2', { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...box(0, 0, 100, 20), at(0, 0)]] }, properties: { id: 'R2', name: 'Ruang Atas', kind: 'room', building: 'B1', level: 1 } })
    const same = plan(doc, [
      { op: 'add_device', name: 'SW Bawah', type: 'switch', building: 'Gedung T', level: 0, at: { localM: [1, 10] } },
      { op: 'add_device', name: 'AP Sama', type: 'ap', building: 'Gedung T', level: 0, at: { localM: [89, 10] } },
      { op: 'add_device', name: 'AP Atas', type: 'ap', building: 'Gedung T', level: 1, at: { localM: [89, 10] } },
      { op: 'add_link', a: 'SW Bawah', b: 'AP Sama', kind: 'utp' },
    ])
    expect(same.errors).toEqual([])
    expect(same.warnings).toEqual([]) // 88 m di lantai sama: aman
    commit(doc, same.changes)
    const up = plan(doc, [{ op: 'add_link', a: 'SW Bawah', b: 'AP Atas', kind: 'utp' }])
    expect(up.warnings.join('\n')).toMatch(/SW Bawah ↔ AP Atas: kabel UTP 92,0 m, mendekati batas UTP 100 m/)
    expect(plan(doc, [{ op: 'add_link', a: 'SW Bawah', b: 'AP Atas', kind: 'fiber' }]).warnings).toEqual([])
    commit(doc, up.changes)
    const info = JSON.parse(JSON.stringify(getLinks(doc, 'AP Atas'))) as { links: { lengthM: number; cableM: number; crossFloor: boolean }[] }
    expect(info.links[0]).toMatchObject({ lengthM: 88, cableM: 92, crossFloor: true })
    // memindah perangkat ikut memeriksa kabelnya
    const far = plan(doc, [{ op: 'move_device', device: 'AP Sama', at: { localM: [99, 19] } }, { op: 'move_device', device: 'SW Bawah', at: { localM: [0.5, 0.5] } }])
    expect(far.warnings.join('\n')).toMatch(/AP Sama: kabel UTP 100,2 m, lewat batas UTP 100 m/)
  })

  it('validate_map menandai port penuh dan kabel UTP yang sama persis dengan tab Cek editor (acak, dengan basement)', () => {
    let flagged = 0, utp = 0
    for (let seed = 1; seed <= 40; seed++) {
      const r = rng(seed), doc = new Y.Doc()
      const nb = 1 + Math.floor(r() * 3)
      for (let i = 0; i < nb; i++) {
        const levels = [-1, 0, 1, 2].filter((l) => l >= 0 || r() < 0.5).filter((l) => l <= 0 || r() < 0.8)
        doc.getMap('buildings').set(`B${i}`, { id: `B${i}`, name: `Gedung ${i}`, center: at(i * 150 + 40, 40), outline: box(i * 150, 0, i * 150 + 80, 80), zoom: 19, floors: levels.map((level) => ({ level, name: `L${level}`, ...(r() < 0.5 ? { height: 2.5 + Math.round(r() * 40) / 10 } : {}) })) })
      }
      const bs = [...doc.getMap('buildings').values()] as Building[]
      const devs: string[] = []
      for (let i = 0; i < 14; i++) {
        const b = bs[Math.floor(r() * bs.length)], f = b.floors[Math.floor(r() * b.floors.length)], ox = Number(b.id.slice(1)) * 150
        const id = `D${i}`
        devs.push(id)
        doc.getMap('devices').set(id, { type: 'Feature', geometry: { type: 'Point', coordinates: at(ox + r() * 80, r() * 80) }, properties: { id, name: `Dev ${i}`, type: r() < 0.5 ? 'switch' : 'ap', building: b.id, level: f.level, ip: `10.${seed}.0.${i + 1}`, ...(r() < 0.6 ? { ports: Math.floor(r() * 4) } : {}) } })
      }
      for (let i = 0; i < 24; i++) {
        const a = devs[Math.floor(r() * devs.length)], b = devs[Math.floor(r() * devs.length)]
        if (a === b) continue
        const kind = r() < 0.7 ? 'utp' : r() < 0.5 ? 'fiber' : 'wireless'
        const lab = () => (r() < 0.5 ? undefined : ['Gi1', 'gi1 ', 'Gi 2', 'Gi2', 'Te1'][Math.floor(r() * 5)])
        const via = r() < 0.3 ? [at(r() * 300, r() * 80), at(r() * 300, r() * 80)] : undefined
        doc.getMap('links').set(`L${i}`, { id: `L${i}`, a, b, kind, portA: lab(), portB: lab(), ...(via ? { via } : {}), ...(r() < 0.3 ? { route: 'orth' } : {}), ...(r() < 0.3 ? { label: `Kabel ${i}` } : {}) })
      }
      const want = findIssues(editorData(doc)).filter((x) => /^(port|utp)-/.test(x.key)).map((x) => x.ids[0]).sort()
      const got = validateMap(doc).warnings.filter((x) => / port terpakai kabel|^kabel UTP /.test(String(x.warning))).map((x) => x.id).sort()
      expect(got, `seed ${seed}`).toEqual(want)
      flagged += want.length; utp += want.filter((id) => id.startsWith('L')).length
    }
    expect(flagged).toBeGreaterThan(20)
    expect(utp).toBeGreaterThan(5)
  })
})

describe('MCP: validate_map per gedung dan ringkasan per jenis', () => {
  it('building membatasi ke satu gedung (kabel ikut bila salah satu ujungnya di gedung itu); summary dihitung sebelum dipotong', () => {
    const doc = baseDoc()
    doc.getMap('buildings').set('B2', { id: 'B2', name: 'Gedung Lain', center: at(230, 10), outline: box(200, 0, 260, 20), zoom: 19, floors: [{ level: 0, name: 'Lantai 1' }] })
    const dev = (id: string, b: string, x: number, ip: string) => doc.getMap('devices').set(id, { type: 'Feature', geometry: { type: 'Point', coordinates: at(x, 5) }, properties: { id, name: id, type: 'ap', building: b, level: 0, ip, room: 'Ruang Server' } })
    for (let i = 0; i < 230; i++) dev(`X${i}`, 'B2', 201 + (i % 50), '10.9.9.9') // 229 IP ganda + 230 di luar ruangan
    dev('A1', 'B1', 5, '10.1.1.1')
    dev('A2', 'B1', 10, 'bukan-ip')
    doc.getMap('links').set('LX', { id: 'LX', a: 'A1', b: 'X0', kind: 'utp' })
    const all = validateMap(doc)
    expect(all.truncated).toBe(true)
    expect(all.warnings.length).toBe(200)
    expect(all.warningCount).toBe(229 + 230 + 1 + 1)
    expect(all.summary).toMatchObject({ duplicate_ip: 229, outside_room: 230, invalid_ip: 1, utp_length: 1 })
    const one = validateMap(doc, { building: 'Gedung T' })
    expect(one.truncated).toBe(false)
    expect(one.building).toBe('B1')
    expect(one.warnings.map((x) => `${x.id}:${x.type}`).sort()).toEqual(['A2:invalid_ip', 'LX:utp_length'])
    expect(() => validateMap(doc, { building: 'Tidak Ada' })).toThrow()
  })
})
