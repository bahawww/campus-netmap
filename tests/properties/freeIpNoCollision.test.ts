import { stubGlobal } from '../helpers/jestCompat'
import { mPerDeg, rectRing, type Pt } from '../../src/geo'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../../src/dataStore')
const { maps, provider, RESTORE_SEQ_KEY, siteMap, undoManager, vlansMap, ydoc } = require('../../src/collab')

const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]

function seed() {
  ydoc.transact(() => {
    ;(maps.buildings as never as Map<string, unknown>).clear()
    ;(maps.rooms as never as Map<string, unknown>).clear()
    ;(maps.devices as never as Map<string, unknown>).clear()
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
    ;(maps.views as never as Map<string, unknown>).clear()
    ;(vlansMap as never as Map<string, unknown>).clear()
    ;(siteMap as never as Map<string, unknown>).clear()
    ;(maps.buildings as never as Map<string, unknown>).set('b1', {
      id: 'b1',
      name: 'G1',
      center: P(10, 10),
      outline: rectRing(P(0, 0), P(20, 20)),
      zoom: 19,
      floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }],
    })
  }, 'seed')
  undoManager.clear()
}

provider.synced = true
provider.disconnect()

beforeAll(async () => {
  seed()
  await useDataStore.getState().load()
})

const S = () => useDataStore.getState()
const D = () => S().data!

describe('freeIp tanpa tabrakan, VLAN CIDR, dan SiteConfig', () => {
  beforeEach(() => {
    seed()
  })

  it('memakai CIDR VLAN dari data.vlans (prioritas per gedung atas global)', () => {
    const gId = S().addVlan({ vid: 20, name: 'Global Staff', cidr: '10.20.0.0/24' })
    expect(gId).toBeTruthy()
    const bId = S().addVlan({ id: 'b1-vlan20', vid: 20, name: 'G1 Staff', cidr: '10.220.0.0/24', building: 'b1' })
    expect(bId).toBeNull() // vid 20 ganda ditolak

    S().updateVlan(gId!, { building: 'b1', cidr: '10.220.0.0/24' })
    const [a, b] = S().addDevices('b1', 0, [
      { type: 'ap', pt: P(2, 2), mgmtVlan: 20 },
      { type: 'ap', pt: P(4, 2), mgmtVlan: 20 },
    ])
    expect(D().devices.features.find((f) => f.properties.id === a)!.properties.ip).toBe('10.220.0.10')
    expect(D().devices.features.find((f) => f.properties.id === b)!.properties.ip).toBe('10.220.0.11')

    S().removeVlan(gId!)
    expect(D().vlans).toEqual([])
  })

  it('melakukan .trim() pada IP yang ada dan melacak IP eksplisit di dalam batch addDevices', () => {
    S().addDevices('b1', 0, [{ type: 'switch', pt: P(1, 1), ip: ' 10.0.1.10 ' }])
    const [auto1, explicit, auto2] = S().addDevices('b1', 0, [
      { type: 'ap', pt: P(2, 2) },
      { type: 'ap', pt: P(3, 2), ip: ' 10.0.1.11 ' },
      { type: 'ap', pt: P(4, 2) },
    ])
    const ipOf = (id: string) => D().devices.features.find((f) => f.properties.id === id)!.properties.ip
    expect(ipOf(auto1)).toBe('10.0.1.12')
    expect(ipOf(explicit)).toBe('10.0.1.11')
    expect(ipOf(auto2)).toBe('10.0.1.13')
  })

  it('melakukan rollover ke oktet ketiga saat 10.0.1.x penuh', () => {
    const items = []
    for (let h = 1; h <= 254; h++) items.push({ type: 'ap' as const, pt: P(5, 5), ip: `10.0.1.${h}` })
    S().addDevices('b1', 0, items)
    const [nextId] = S().addDevices('b1', 0, [{ type: 'ap', pt: P(6, 5) }])
    expect(D().devices.features.find((f) => f.properties.id === nextId)!.properties.ip).toBe('10.0.2.10')
  })

  it('updateSite menyimpan SiteConfig tanpa menghapus _restoreSeq', () => {
    ydoc.transact(() => { siteMap.set(RESTORE_SEQ_KEY, 7) }, 'server')
    S().updateSite({ name: 'Kampus Utama', shortName: 'KU', slaTarget: 99.5 })
    expect(D().site).toEqual({ name: 'Kampus Utama', shortName: 'KU', slaTarget: 99.5 })
    expect(siteMap.get(RESTORE_SEQ_KEY)).toBe(7)
    S().updateSite({ slaTarget: undefined })
    expect(D().site).toEqual({ name: 'Kampus Utama', shortName: 'KU' })
    expect(siteMap.get(RESTORE_SEQ_KEY)).toBe(7)
  })
})
