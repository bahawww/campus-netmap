import fc from 'fast-check'
import * as Y from 'yjs'
import { SERVER } from '../../server/kinds.ts'
import { attachValidator, checkEntity, checkMetaEntity, makeWhoOf, type Who } from '../../server/validate.ts'

const tick = () => new Promise((r) => setTimeout(r, 0))
const LNG = 110.43, LAT = -7.05
const mx = 111320 * Math.cos((LAT * Math.PI) / 180), my = 110574
const P = (x: number, y: number): [number, number] => [LNG + x / mx, LAT + y / my]
const rect = (x0: number, y0: number, x1: number, y1: number) => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)]
const closed = (pts: [number, number][]) => [...pts, pts[0]]

function mkValidatorDoc(conns: WeakMap<object, Who>, opts?: Parameters<typeof attachValidator>[3]) {
  const doc = new Y.Doc()
  delete (globalThis as { netmapValidator?: boolean }).netmapValidator
  const logs: string[] = []
  attachValidator(doc as never, makeWhoOf(conns), (s) => logs.push(s), opts)
  const lOutline = [P(0, 0), P(40, 0), P(40, 10), P(10, 10), P(10, 30), P(0, 30)]
  const b1 = {
    id: 'b1', name: 'Gedung L', site: 'campus-main', center: P(15, 10), zoom: 19, outline: lOutline,
    floors: [{ level: 0, name: 'Lt 1' }, { level: 1, name: 'Lt 2' }, { level: 2, name: 'Lt 3' }],
  }
  const b2 = {
    id: 'b2', name: 'Gedung B', center: P(100, 10), zoom: 19, outline: rect(80, 0, 120, 20),
    floors: [{ level: 0, name: 'Lt 1' }],
  }
  const r0 = {
    type: 'Feature', properties: { id: 'r0', building: 'b1', level: 0, kind: 'room', name: 'R0' },
    geometry: { type: 'Polygon', coordinates: [closed(rect(0, 0, 10, 10))] },
  }
  const r1 = {
    type: 'Feature', properties: { id: 'r1', building: 'b1', level: 1, kind: 'room', name: 'R1' },
    geometry: { type: 'Polygon', coordinates: [closed(rect(0, 0, 10, 10))] },
  }
  const r2 = {
    type: 'Feature', properties: { id: 'r2', building: 'b1', level: 2, kind: 'room', name: 'R2' },
    geometry: { type: 'Polygon', coordinates: [closed(rect(0, 0, 10, 10))] },
  }
  const rB2 = {
    type: 'Feature', properties: { id: 'rb2', building: 'b2', level: 0, kind: 'room', name: 'RB2' },
    geometry: { type: 'Polygon', coordinates: [closed(rect(85, 2, 105, 12))] },
  }
  const ups1 = {
    type: 'Feature', properties: { id: 'ups1', building: 'b1', level: 0, type: 'ups', name: 'UPS 1', ip: '10.0.1.50', status: 'up', room: 'R0', vendor: 'apc', capacityVa: 3000, runtimeMin: 45, mgmtVlan: 10 },
    geometry: { type: 'Point', coordinates: P(5, 5) },
  }
  const sw1 = {
    type: 'Feature', properties: { id: 'sw1', building: 'b1', level: 0, type: 'switch', name: 'SW 1', ip: '10.0.1.10', status: 'up', room: 'R0', poweredBy: 'ups1', mgmtVlan: 10 },
    geometry: { type: 'Point', coordinates: P(6, 5) },
  }
  const view2 = {
    id: 'v2', name: 'View Lt 3', bid: 'b1', level: 2, is3d: true, mode: 'terurai', explode: 1,
    showCoverage: false, showLinks: true, traceSel: null, center: P(10, 10), zoom: 19, pitch: 45, bearing: 0,
  }
  doc.transact(() => {
    doc.getMap('buildings').set('b1', b1)
    doc.getMap('buildings').set('b2', b2)
    doc.getMap('rooms').set('r0', r0)
    doc.getMap('rooms').set('r1', r1)
    doc.getMap('rooms').set('r2', r2)
    doc.getMap('rooms').set('rb2', rB2)
    doc.getMap('devices').set('ups1', ups1)
    doc.getMap('devices').set('sw1', sw1)
    doc.getMap('views').set('v2', view2)
  }, SERVER)
  return { doc, logs, b1, r1, r2, ups1, sw1, view2 }
}

describe('validator schema v2.1, geometry checks, floor atomicity, and allowedBuildings RBAC', () => {
  it('accepts ups/patch types, new device/link/building fields, and vlans/site maps while rejecting invalid values', async () => {
    const ed = {}
    const adm = {}
    const conns = new WeakMap<object, Who>([
      [ed, { name: 'Ed', role: 'editor', username: 'ed' }],
      [adm, { name: 'Adm', role: 'admin', username: 'adm' }],
    ])
    const { doc, b1, sw1 } = mkValidatorDoc(conns)

    const patchDev = {
      type: 'Feature', properties: { id: 'pp1', building: 'b1', level: 0, type: 'patch', name: 'PP 1', ip: '', status: 'up', room: 'R0', vendor: 'panduit' },
      geometry: { type: 'Point', coordinates: P(4, 4) },
    }
    expect(checkEntity(doc as never, 'devices', 'pp1', patchDev)).toBeNull()
    expect(checkEntity(doc as never, 'devices', 'sw1', { ...sw1, properties: { ...sw1.properties, mgmtVlan: 4095 } })).not.toBeNull()
    expect(checkEntity(doc as never, 'devices', 'sw1', { ...sw1, properties: { ...sw1.properties, capacityVa: -1 } })).not.toBeNull()
    expect(checkEntity(doc as never, 'devices', 'sw1', { ...sw1, properties: { ...sw1.properties, runtimeMin: 20_000 } })).not.toBeNull()
    expect(checkEntity(doc as never, 'buildings', 'b1', { ...b1, site: 'x'.repeat(101) })).not.toBeNull()

    const validLink = { id: 'l1', a: 'ups1', b: 'sw1', kind: 'utp', speedMbps: 1000, mode: 'trunk', vlans: [1, 10, 20] }
    expect(checkEntity(doc as never, 'links', 'l1', validLink)).toBeNull()
    expect(checkEntity(doc as never, 'links', 'l1', { ...validLink, mode: 'hybrid' })).not.toBeNull()
    expect(checkEntity(doc as never, 'links', 'l1', { ...validLink, vlans: [0, 10] })).not.toBeNull()
    expect(checkEntity(doc as never, 'links', 'l1', { ...validLink, speedMbps: 0 })).not.toBeNull()

    expect(checkMetaEntity('vlans', '10', { id: 10, name: 'Management', subnet: '10.0.10.0/24' })).toBeNull()
    expect(checkMetaEntity('vlans', '10', { id: 20, name: 'Mismatch' })).not.toBeNull()
    expect(checkMetaEntity('site', 'name', 'Kampus Utama')).toBeNull()
    expect(checkMetaEntity('site', 'zoom', 30)).not.toBeNull()

    // vlans/site are accepted and NOT wiped as stray roots
    doc.transact(() => {
      doc.getMap('vlans').set('10', { id: 10, name: 'Mgmt' })
    }, ed)
    doc.transact(() => {
      doc.getMap('site').set('name', 'Kampus Utama')
    }, adm)
    await tick()
    await tick()
    expect(doc.getMap('vlans').get('10')).toEqual({ id: 10, name: 'Mgmt' })
    expect(doc.getMap('site').get('name')).toBe('Kampus Utama')

    // Editor cannot write campus-wide site map
    doc.transact(() => {
      doc.getMap('site').set('name', 'Hacked')
    }, ed)
    await tick()
    expect(doc.getMap('site').get('name')).toBe('Kampus Utama')
  })

  it('enforces simpleRing and ringInRing for rooms inside concave buildings', () => {
    const conns = new WeakMap<object, Who>()
    const { doc, b1 } = mkValidatorDoc(conns)

    const bowtie = [P(1, 1), P(9, 9), P(9, 1), P(1, 9)]
    expect(checkEntity(doc as never, 'buildings', 'b1', { ...b1, outline: bowtie })).not.toBeNull()

    const notchCrossRoom = {
      type: 'Feature', properties: { id: 'r-bad', building: 'b1', level: 0, kind: 'room', name: 'Lintas Takik' },
      geometry: { type: 'Polygon', coordinates: [closed([P(2, 2), P(35, 2), P(5, 28)])] },
    }
    expect(checkEntity(doc as never, 'rooms', 'r-bad', notchCrossRoom)).toMatch(/luar denah/)

    const badSelfRoom = {
      type: 'Feature', properties: { id: 'r-bow', building: 'b1', level: 0, kind: 'room', name: 'Dasi' },
      geometry: { type: 'Polygon', coordinates: [closed(bowtie)] },
    }
    expect(checkEntity(doc as never, 'rooms', 'r-bow', badSelfRoom)).toMatch(/poligon/)
  })

  it('removedFloorInUse scans views map and reverts ALL keys in failed floor transaction atomically', async () => {
    const ed = {}
    const conns = new WeakMap<object, Who>([[ed, { name: 'Ed', role: 'editor', username: 'ed' }]])
    const { doc, b1, r1, r2 } = mkValidatorDoc(conns)

    // Removing floor 2 while only view v2 references level 2 must revert building
    doc.transact(() => {
      doc.getMap('rooms').delete('r2')
      doc.getMap('buildings').set('b1', { ...b1, floors: [{ level: 0, name: 'Lt 1' }, { level: 1, name: 'Lt 2' }] })
    }, ed)
    await tick()
    expect((doc.getMap('buildings').get('b1') as { floors: { level: number }[] }).floors).toHaveLength(3)
    expect(doc.getMap('rooms').has('r2')).toBe(true)

    // Atomic rollback: failed floor tx reverts ALL keys modified in that tx without reverting an unrelated valid tx
    const { doc: d2, b1: bb1, r1: rr1, r2: rr2 } = mkValidatorDoc(conns)
    const rb2Before = d2.getMap('rooms').get('rb2') as { properties: Record<string, unknown> }
    d2.transact(() => {
      d2.getMap('rooms').delete('r2')
      d2.getMap('rooms').set('r1', { ...rr1, properties: { ...rr1.properties, name: 'Shifted' } })
      d2.getMap('buildings').set('b1', { ...bb1, floors: [{ level: 0, name: 'Lt 1' }, { level: 1, name: 'Lt 2' }] })
    }, ed)
    d2.transact(() => {
      d2.getMap('rooms').set('rb2', { ...rb2Before, properties: { ...rb2Before.properties, name: 'UnrelatedValid' } })
    }, ed)
    await tick()
    expect((d2.getMap('buildings').get('b1') as { floors: { level: number }[] }).floors).toHaveLength(3)
    expect(d2.getMap('rooms').get('r2')).toEqual(rr2)
    expect((d2.getMap('rooms').get('r1') as { properties: { name: string } }).properties.name).toBe('R1')
    expect((d2.getMap('rooms').get('rb2') as { properties: { name: string } }).properties.name).toBe('UnrelatedValid')
  })

  it('enforces allowedBuildings RBAC hook on WebSocket transactions', async () => {
    const scoped = {}
    const adm = {}
    const conns = new WeakMap<object, Who>([
      [scoped, { name: 'Scoped', role: 'editor', username: 'sc', allowedBuildings: ['b1'] }],
      [adm, { name: 'Adm', role: 'admin', username: 'adm', allowedBuildings: ['b1'] }],
    ])
    const { doc, sw1 } = mkValidatorDoc(conns)

    // Allowed edit in b1 persists
    doc.transact(() => {
      doc.getMap('devices').set('sw1', { ...sw1, properties: { ...sw1.properties, notes: 'ok-b1' } })
    }, scoped)
    await tick()
    expect((doc.getMap('devices').get('sw1') as { properties: { notes?: string } }).properties.notes).toBe('ok-b1')

    // Edit in b2 is reverted
    doc.transact(() => {
      const rb2 = doc.getMap('rooms').get('rb2') as { properties: Record<string, unknown> }
      doc.getMap('rooms').set('rb2', { ...rb2, properties: { ...rb2.properties, name: 'Forbidden' } })
    }, scoped)
    await tick()
    expect((doc.getMap('rooms').get('rb2') as { properties: { name: string } }).properties.name).toBe('RB2')

    // Moving device from b1 to b2 is reverted
    doc.transact(() => {
      doc.getMap('devices').set('sw1', { ...sw1, properties: { ...sw1.properties, building: 'b2', level: 0 } })
    }, scoped)
    await tick()
    expect((doc.getMap('devices').get('sw1') as { properties: { building: string } }).properties.building).toBe('b1')

    // Admin remains unrestricted even if allowedBuildings is set
    doc.transact(() => {
      const rb2 = doc.getMap('rooms').get('rb2') as { properties: Record<string, unknown> }
      doc.getMap('rooms').set('rb2', { ...rb2, properties: { ...rb2.properties, name: 'AdminOk' } })
    }, adm)
    await tick()
    expect((doc.getMap('rooms').get('rb2') as { properties: { name: string } }).properties.name).toBe('AdminOk')

    // Scoped editor cannot mutate campus-wide vlans
    doc.transact(() => {
      doc.getMap('vlans').set('20', { id: 20, name: 'Denied' })
    }, scoped)
    await tick()
    expect(doc.getMap('vlans').has('20')).toBe(false)
  })

  it('property: checkMetaEntity vlans accepts iff id matches key and is in 1..4094 with non-empty name', () => {
    fc.assert(
      fc.property(fc.integer({ min: -5, max: 4105 }), fc.string({ maxLength: 90 }), (vid, name) => {
        const ok = vid >= 1 && vid <= 4094 && name.length <= 80 && name.trim().length > 0
        expect(checkMetaEntity('vlans', String(vid), { id: vid, name }) === null).toBe(ok)
      }),
      { numRuns: 100 },
    )
  })
})
