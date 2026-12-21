import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SERVER } from '../../server/kinds.ts'
import { attachValidator, makeWhoOf } from '../../server/validate.ts'

const dir = mkdtempSync(join(tmpdir(), 'netmap-mcp-idem-'))
process.env.NETMAP_DATA = dir

let doc: typeof import('../../server/doc.ts').doc
let db: typeof import('../../server/db.ts').db
let applyPlanForUser: typeof import('../../server/mcp.ts').applyPlanForUser
let validateMap: typeof import('../../server/mcpMap.ts').validateMap
let plan: typeof import('../../server/mcpMap.ts').plan
let getLiveStatus: typeof import('../../server/mcpTopo.ts').getLiveStatus

const P = (x: number, y: number): [number, number] => [110.43 + x / 110480, -7.05 + y / 110574]
const rect = (x0: number, y0: number, x1: number, y1: number) => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)]
const closed = (pts: [number, number][]) => [...pts, pts[0]]

const editorUser = { id: 1, username: 'ed', name: 'Editor Test', role: 'editor', allowedBuildings: ['b1'] }
const adminUser = { id: 2, username: 'adm', name: 'Admin Test', role: 'admin', allowedBuildings: null }

beforeAll(async () => {
  ;({ doc } = await import('../../server/doc.ts'))
  ;({ db } = await import('../../server/db.ts'))
  ;({ applyPlanForUser } = await import('../../server/mcp.ts'))
  ;({ validateMap, plan } = await import('../../server/mcpMap.ts'))
  ;({ getLiveStatus } = await import('../../server/mcpTopo.ts'))

  delete (globalThis as { netmapValidator?: boolean }).netmapValidator
  attachValidator(doc as never, (origin) => {
    if (origin === SERVER) return null
    if (origin && typeof origin === 'object' && 'user' in origin) {
      const u = (origin as { user?: string }).user
      if (u === 'ed') return { name: editorUser.name, role: editorUser.role, username: editorUser.username, allowedBuildings: editorUser.allowedBuildings }
      if (u === 'adm') return { name: adminUser.name, role: adminUser.role, username: adminUser.username, allowedBuildings: null }
    }
    return makeWhoOf(new WeakMap())(origin)
  }, () => undefined)

  doc.transact(() => {
    doc.getMap('buildings').set('b1', {
      id: 'b1', name: 'Gedung A', center: P(15, 10), zoom: 19, outline: rect(0, 0, 30, 20), floors: [{ level: 0, name: 'L1' }],
    })
    doc.getMap('buildings').set('b2', {
      id: 'b2', name: 'Gedung B', center: P(65, 10), zoom: 19, outline: rect(50, 0, 80, 20), floors: [{ level: 0, name: 'L1' }],
    })
    doc.getMap('rooms').set('r1', {
      type: 'Feature', properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'Server A' },
      geometry: { type: 'Polygon', coordinates: [closed(rect(0, 0, 15, 15))] },
    })
    doc.getMap('rooms').set('r2', {
      type: 'Feature', properties: { id: 'r2', building: 'b2', level: 0, kind: 'room', name: 'Server B' },
      geometry: { type: 'Polygon', coordinates: [closed(rect(50, 0, 65, 15))] },
    })
    doc.getMap('devices').set('rt1', {
      type: 'Feature', properties: { id: 'rt1', building: 'b1', level: 0, type: 'router', name: 'RT-1', ip: '10.0.1.1', status: 'down', sim: true, room: 'Server A' },
      geometry: { type: 'Point', coordinates: P(5, 5) },
    })
    doc.getMap('devices').set('sw2', {
      type: 'Feature', properties: { id: 'sw2', building: 'b2', level: 0, type: 'switch', name: 'SW-2', ip: '10.0.1.2', status: 'down', sim: true, room: 'Server B', rack: 'R1', uPos: 10, uHeight: 2, rackFace: 'front', poeBudgetW: 20 },
      geometry: { type: 'Point', coordinates: P(55, 5) },
    })
    doc.getMap('devices').set('ap2', {
      type: 'Feature', properties: { id: 'ap2', building: 'b2', level: 0, type: 'ap', name: 'AP-2', ip: '10.0.1.3', status: 'up', room: 'Server B', rack: 'R1', uPos: 11, uHeight: 1, rackFace: 'front' },
      geometry: { type: 'Point', coordinates: P(58, 5) },
    })
    doc.getMap('devices').set('ap3', {
      type: 'Feature', properties: { id: 'ap3', building: 'b2', level: 0, type: 'ap', name: 'AP-3', ip: '10.0.1.4', status: 'up', room: 'Server B' },
      geometry: { type: 'Point', coordinates: P(60, 5) },
    })
    doc.getMap('links').set('l-rt-sw', { id: 'l-rt-sw', a: 'rt1', b: 'sw2', kind: 'fiber' })
    doc.getMap('links').set('l-sw-ap2', { id: 'l-sw-ap2', a: 'sw2', b: 'ap2', kind: 'utp' })
    doc.getMap('links').set('l-sw-ap3', { id: 'l-sw-ap3', a: 'sw2', b: 'ap3', kind: 'utp' })
  }, SERVER)
})

afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('MCP apply_changes revert verification and idempotency', () => {
  it('detects reverted ubah update and never caches 200 in idem table', async () => {
    const before = doc.getMap('devices').get('sw2') as Record<string, unknown>
    const after = { ...before, properties: { ...(before.properties as Record<string, unknown>), notes: 'forbidden-b2-edit' } }
    const store = new Map([
      ['plan_reverted_ubah', { userId: editorUser.id, t: Date.now(), summary: 'ubah sw2', ops: 1, changes: [{ kind: 'devices' as const, key: 'sw2', before, after }] }],
    ])

    const first = await applyPlanForUser(editorUser, 'plan_reverted_ubah', store)
    expect(first.ok).toBe(false)
    expect(first.data.reverted).toEqual([{ kind: 'devices', id: 'sw2' }])
    expect((doc.getMap('devices').get('sw2') as { properties: { notes?: string } }).properties.notes).toBeUndefined()

    // Must NOT be stored in idem table or replayed as success
    const cached = db.prepare('SELECT * FROM idem WHERE k = ?').get(`mcp.apply ${editorUser.id} plan_reverted_ubah`)
    expect(cached).toBeUndefined()
    const second = await applyPlanForUser(editorUser, 'plan_reverted_ubah', store)
    expect(second.ok).toBe(false)
    expect(second.data.replayed).toBeUndefined()
  })

  it('caches 200 in idem only after validator keeps changes, then replays cleanly', async () => {
    const before = doc.getMap('devices').get('rt1') as Record<string, unknown>
    const after = { ...before, properties: { ...(before.properties as Record<string, unknown>), notes: 'valid-b1-edit' } }
    const store = new Map([
      ['plan_ok_ubah', { userId: editorUser.id, t: Date.now(), summary: 'ubah rt1', ops: 1, changes: [{ kind: 'devices' as const, key: 'rt1', before, after }] }],
    ])

    const [first, dup] = await Promise.all([
      applyPlanForUser(editorUser, 'plan_ok_ubah', store),
      applyPlanForUser(editorUser, 'plan_ok_ubah', store),
    ])
    expect(first.ok).toBe(true)
    expect(dup.ok).toBe(true)
    expect((doc.getMap('devices').get('rt1') as { properties: { notes?: string } }).properties.notes).toBe('valid-b1-edit')

    const replay = await applyPlanForUser(editorUser, 'plan_ok_ubah', store)
    expect(replay.ok).toBe(true)
    expect(replay.data.replayed).toBe(true)
  })
})

describe('MCP v2.1 validate_map, schema fields, and cross-building getLiveStatus', () => {
  it('flags poe_overflow and rack_overlap and supports new device/link fields in plan()', () => {
    const val = validateMap(doc)
    expect(val.summary.poe_overflow).toBe(1) // AP-2 (15W) + AP-3 (15W) = 30W > 20W
    expect(val.summary.rack_overlap).toBe(1) // SW-2 (10U..11U) overlaps AP-2 (11U)

    const p = plan(doc, [
      { op: 'add_device', name: 'UPS-A', type: 'ups', building: 'b1', level: 0, at: { room: 'r1' }, vendor: 'apc', capacityVa: 2000, runtimeMin: 30, mgmtVlan: 10, rack: 'MDF', uPos: 1, uHeight: 2, rackFace: 'front' },
      { op: 'add_link', a: 'UPS-A', b: 'rt1', kind: 'utp', speedMbps: 1000, mode: 'access', vlans: [10] },
    ])
    expect(p.ok).toBe(true)
    expect(p.errors).toEqual([])
  })

  it('getLiveStatus({ building }) computes rootCause on full campus and reports unmonitored devices as unknown', () => {
    const stB2 = getLiveStatus(doc, { building: 'b2' })
    const summary = stB2.summary as { up: number; down: number; unknown: number; rootCauses: number; cascadedDown: number }
    expect(summary.unknown).toBe(2) // ap2 and ap3 have no live entry and no sim flag
    expect(summary.up).toBe(0)
    expect(summary.down).toBe(1) // sw2 is sim down
    expect(summary.rootCauses).toBe(0) // rt1 in b1 is the real root cause
    expect(summary.cascadedDown).toBe(1)
    const groups = stB2.rootCauseGroups as { root: { id: string }; externalRoot?: boolean; cascadedCount: number }[]
    expect(groups[0]).toMatchObject({ root: { id: 'rt1' }, externalRoot: true, cascadedCount: 1 })
  })
})
