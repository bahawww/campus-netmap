import fc from 'fast-check'
import {
  areaM2,
  interiorPoint,
  mPerDeg,
  meterPerDeg,
  pointInRing,
  polysOverlap,
  ringInRing,
  segsCross,
  simpleRing,
  type Pt,
} from '../../shared/geo.ts'
import { portClash, portKey, portNum, portUsage } from '../../shared/ports.ts'
import { cableM, freeIp } from '../../shared/links.ts'
import { mPerDeg as srcMPerDeg } from '../../src/geo'

const LAT = -7.05
const LNG = 110.43
const M = mPerDeg(LAT)
const atM = (x: number, y: number): Pt => [LNG + x / M.x, LAT + y / M.y]

// Poligon berbentuk huruf U (cekung): takik terbuka di sisi atas antara x=4..8, y=4..10
const U_SHAPE: Pt[] = [
  atM(0, 0),
  atM(12, 0),
  atM(12, 10),
  atM(8, 10),
  atM(8, 4),
  atM(4, 4),
  atM(4, 10),
  atM(0, 10),
]

describe('shared/geo', () => {
  it('meterPerDeg dan mPerDeg sama persis dengan src/geo.ts', () => {
    fc.assert(
      fc.property(fc.double({ min: -80, max: 80, noNaN: true, noDefaultInfinity: true }), (lat) => {
        expect(meterPerDeg(lat)).toEqual(srcMPerDeg(lat))
        expect(mPerDeg(lat)).toEqual(srcMPerDeg(lat))
      }),
      { numRuns: 100 },
    )
  })

  it('areaM2 menghitung luas poligon cekung dengan tepat', () => {
    // 12x10 - 4x6 = 120 - 24 = 96 m2
    expect(areaM2(U_SHAPE)).toBeCloseTo(96, 1)
    expect(areaM2([atM(0, 0), atM(1, 0)])).toBe(0)
  })

  it('pointInRing dan interiorPoint menangani poligon cekung', () => {
    expect(pointInRing(atM(6, 7), U_SHAPE)).toBe(false) // di dalam takik
    expect(pointInRing(atM(2, 5), U_SHAPE)).toBe(true) // lengan kiri
    const pt = interiorPoint(U_SHAPE)
    expect(pointInRing(pt, U_SHAPE)).toBe(true)
  })

  it('ringInRing menolak sisi yang melintasi takik poligon cekung dan menerima yang di dalam', () => {
    const bridgeAcrossNotch: Pt[] = [atM(2, 6), atM(10, 6), atM(10, 8), atM(2, 8)]
    const touchingNotchMouth: Pt[] = [atM(0, 8), atM(12, 8), atM(12, 10), atM(0, 10)]
    const insideLeftArm: Pt[] = [atM(0, 0), atM(4, 0), atM(4, 10), atM(0, 10)]
    expect(ringInRing(bridgeAcrossNotch, U_SHAPE)).toBe(false)
    expect(ringInRing(touchingNotchMouth, U_SHAPE)).toBe(false)
    expect(ringInRing(insideLeftArm, U_SHAPE)).toBe(true)
  })

  it('simpleRing menolak poligon silang, titik ganda, dan lipat balik', () => {
    const square: Pt[] = [atM(0, 0), atM(5, 0), atM(5, 5), atM(0, 5)]
    const bowtie: Pt[] = [atM(0, 0), atM(5, 5), atM(5, 0), atM(0, 5)]
    const dupVertex: Pt[] = [atM(0, 0), atM(5, 0), atM(5, 0), atM(0, 5)]
    const foldback: Pt[] = [atM(0, 0), atM(5, 0), atM(2, 0), atM(0, 5)]
    expect(simpleRing(square)).toBe(true)
    expect(simpleRing(U_SHAPE)).toBe(true)
    expect(simpleRing(bowtie)).toBe(false)
    expect(simpleRing(dupVertex)).toBe(false)
    expect(simpleRing(foldback)).toBe(false)
  })

  it('polysOverlap membedakan sentuhan tepi dan tumpang tindih serta segsCross akurat', () => {
    const left: Pt[] = [atM(0, 0), atM(5, 0), atM(5, 5), atM(0, 5)]
    const adjacent: Pt[] = [atM(5, 0), atM(10, 0), atM(10, 5), atM(5, 5)]
    const overlap: Pt[] = [atM(4, 1), atM(9, 1), atM(9, 4), atM(4, 4)]
    expect(polysOverlap(left, adjacent)).toBe(false)
    expect(polysOverlap(left, overlap)).toBe(true)
    expect(segsCross(atM(0, 0), atM(4, 4), atM(0, 4), atM(4, 0))).toBe(true)
    expect(segsCross(atM(0, 0), atM(2, 0), atM(3, 0), atM(5, 0))).toBe(false)
  })
})

describe('shared/ports', () => {
  it('portNum mendukung port berindeks 0 seperti eth0 dan Gi0/0', () => {
    expect(portNum('eth0')).toBe(0)
    expect(portNum('Gi0/0')).toBe(0)
    expect(portNum('Gi1/0/1')).toBe(1)
    expect(portNum('ether 12 ')).toBe(12)
    expect(portNum('uplink')).toBeNull()
    expect(portNum(undefined)).toBeNull()
  })

  it('portClash membedakan Gi1/0/1 dan Gi2/0/1 serta menormalisasi spasi/kapital', () => {
    expect(portClash(['Gi1/0/1', 'Gi2/0/1'])).toBe(false)
    expect(portClash(['Gi1/0/1', ' gi1/0/1 '])).toBe(true)
    expect(portClash(['eth0', 'eth1', 'eth2'])).toBe(false)
  })

  it('portUsage mengecualikan wireless, menganggap ports <= 0 kosong, dan menghitung keys.size + loose', () => {
    const links = [
      { a: 'sw1', b: 'ap1', kind: 'wireless', portA: 'wlan0' },
      { a: 'sw1', b: 'ap2', kind: 'utp', portA: 'Gi1/0/1' },
      { a: 'sw1', b: 'ap3', kind: 'utp', portA: ' gi1/0/1 ' },
      { a: 'sw1', b: 'ap4', kind: 'utp', portA: 'Gi2/0/1' },
      { a: 'sw1', b: 'srv1', kind: 'fiber' },
      { a: 'other1', b: 'other2', kind: 'utp', portA: 'Gi1/0/9' },
    ]
    const zeroPorts = portUsage({ id: 'sw1', ports: 0 }, links)
    expect(zeroPorts).toEqual({ total: null, used: 3, free: null, pct: null, over: false, loose: 1 })

    const negPorts = portUsage({ id: 'sw1', ports: -4 }, links)
    expect(negPorts.total).toBeNull()

    const twoPorts = portUsage({ id: 'sw1', ports: 2 }, links)
    expect(twoPorts).toEqual({ total: 2, used: 3, free: 0, pct: 150, over: true, loose: 1 })
  })

  it('properti: portUsage.used selalu <= jumlah kabel berkabel yang terhubung', () => {
    const linkArb = fc.record({
      a: fc.constantFrom('sw1', 'x'),
      b: fc.constantFrom('sw1', 'y'),
      kind: fc.constantFrom('utp', 'fiber', 'wireless'),
      portA: fc.option(fc.constantFrom('eth0', 'Gi1/0/1', 'Gi2/0/1', ' ', 'gi1/0/1'), { nil: undefined }),
      portB: fc.option(fc.constantFrom('eth0', 'Gi1/0/1', 'ether2'), { nil: undefined }),
    })
    fc.assert(
      fc.property(fc.array(linkArb, { maxLength: 30 }), fc.integer({ min: -2, max: 48 }), (links, ports) => {
        const u = portUsage({ id: 'sw1', ports }, links)
        const wired = links.filter((l) => l.kind !== 'wireless' && (l.a === 'sw1' || l.b === 'sw1'))
        const distinctKeys = new Set(wired.map((l) => portKey(l.a === 'sw1' ? l.portA : l.portB)).filter(Boolean))
        const loose = wired.filter((l) => !portKey(l.a === 'sw1' ? l.portA : l.portB)).length
        expect(u.used).toBe(distinctKeys.size + loose)
        expect(u.used).toBeLessThanOrEqual(wired.length)
        expect(u.total).toBe(ports > 0 ? ports : null)
      }),
      { numRuns: 150 },
    )
  })
})

describe('shared/links', () => {
  it('cableM menghitung lantai sama, antar lantai (termasuk basement), backbone, dan rute orth', () => {
    const buildings = [
      { id: 'b1', floors: [{ level: -1, height: 3 }, { level: 0, height: 4 }, { level: 1, height: 3.5 }] },
      { id: 'b2', floors: [{ level: 0, height: 3.5 }, { level: 1, height: 5 }] },
    ]
    const p0 = atM(0, 0)
    const p1 = atM(3, 4)
    const same = cableM({}, { building: 'b1', level: 0, pt: p0 }, { building: 'b1', level: 0, pt: p1 }, buildings)
    expect(same.scope).toBe('floor')
    expect(same.rise).toBe(0)
    expect(same.flat).toBeCloseTo(5, 1)

    const cross = cableM({}, { building: 'b1', level: -1, pt: p0 }, { building: 'b1', level: 1, pt: p0 }, buildings)
    expect(cross.scope).toBe('cross-floor')
    expect(cross.rise).toBe(7) // 3 (basement ke 0) + 4 (lantai 0 ke 1)

    const back = cableM({ route: 'orth' }, { building: 'b1', level: 1, pt: p0 }, { building: 'b2', level: 1, pt: p1 }, buildings)
    expect(back.scope).toBe('backbone')
    expect(back.flat).toBeCloseTo(7, 1) // |3| + |4|
    expect(back.rise).toBe(7.5) // 4 + 3.5
    expect(back.total).toBeCloseTo(14.5, 1)
  })

  it('freeIp melakukan .trim() dan rollover ke oktet ketiga tanpa bertabrakan di .254', () => {
    const used = new Set<string>()
    for (let h = 1; h <= 254; h++) used.add(` 10.0.1.${h} `)
    const ip = freeIp(used, 0)
    expect(ip).toBe('10.0.2.10')
    expect(used.has('10.0.2.10')).toBe(true)
    expect(freeIp(used, 0)).toBe('10.0.2.11')
  })

  it('freeIp mendukung prefiks CIDR VLAN termasuk /22 yang melintasi batas oktet ketiga', () => {
    const used = new Set<string>([' 10.20.0.10 '])
    expect(freeIp(used, 0, { cidr: '10.20.0.0/24' })).toBe('10.20.0.11')

    const wide = new Set<string>()
    for (let h = 1; h <= 255; h++) wide.add(`192.168.0.${h}`)
    const rolled = freeIp(wide, 0, { cidr: '192.168.0.0/22', startHost: 1 })
    expect(rolled).toBe('192.168.1.0')

    const tiny = new Set<string>(Array.from({ length: 14 }, (_, i) => `10.99.0.${i + 1}`))
    expect(() => freeIp(tiny, 0, { cidr: '10.99.0.0/28' })).toThrow()
  })

  it('properti: alokasi berurutan freeIp selalu unik bahkan saat melewati batas .254', () => {
    const used = new Set<string>()
    for (let h = 1; h <= 250; h++) used.add(`10.0.3.${h}`)
    const allocated = new Set<string>()
    for (let i = 0; i < 40; i++) {
      const ip = freeIp(used, 2)
      expect(allocated.has(ip)).toBe(false)
      allocated.add(ip)
    }
    expect(allocated.size).toBe(40)
  })
})
