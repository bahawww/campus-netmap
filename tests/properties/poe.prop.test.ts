import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { findIssues } from '../../src/checks'
import { mPerDeg, rectRing } from '../../src/geo'
import { linkMeta } from '../../src/links'
import { cableBom, DEFAULT_AP_POE_W, devicePoeDrawW, poeUsage } from '../../src/poe'
import type { Data } from '../../src/dataStore'
import type { DeviceProps, DeviceType, Link, LinkKind } from '../../src/types'
import { arbOrigin, closeRing } from './_arb'

const RUNS = 150

const mkDev = (id: string, type: DeviceType, opts: Partial<DeviceProps> = {}): DeviceProps => ({
  id,
  building: 'b1',
  name: id,
  type,
  level: 0,
  ip: '10.0.1.10',
  status: 'up',
  room: 'r1',
  ...opts,
})

describe('properti PoE & BOM kabel (src/poe.ts, src/checks.ts)', () => {
  it('poeUsage = jumlah daya tetangga UTP langsung; tidak bergantung urutan kabel; kabel ganda tidak dobel; fiber/wireless diabaikan', () => {
    fc.assert(
      fc.property(
        fc.option(fc.integer({ min: 0, max: 2000 }), { nil: undefined }),
        fc.array(
          fc.record({
            id: fc.constantFrom('d1', 'd2', 'd3', 'd4', 'd5', 'd6'),
            type: fc.constantFrom<DeviceType>('ap', 'switch', 'router', 'server'),
            poeDrawW: fc.option(fc.integer({ min: 0, max: 100 }), { nil: undefined }),
          }),
          { minLength: 1, maxLength: 6 },
        ),
        fc.array(
          fc.record({
            peer: fc.constantFrom('d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'sw'),
            kind: fc.constantFrom<LinkKind>('utp', 'fiber', 'wireless'),
            flip: fc.boolean(),
          }),
          { maxLength: 20 },
        ),
        (budget, rawPeers, rawLinks) => {
          // Pastikan id unik per peer
          const uniqPeers = new Map<string, DeviceProps>()
          for (const rp of rawPeers) {
            if (!uniqPeers.has(rp.id)) uniqPeers.set(rp.id, mkDev(rp.id, rp.type, { poeDrawW: rp.poeDrawW }))
          }
          const sw = mkDev('sw', 'switch', { poeBudgetW: budget })
          const devices = [sw, ...uniqPeers.values()]
          const links: Link[] = rawLinks.map((rl, i) => ({
            id: `l-${i}`,
            a: rl.flip ? rl.peer : 'sw',
            b: rl.flip ? 'sw' : rl.peer,
            kind: rl.kind,
          }))

          const res = poeUsage('sw', devices, links)
          const reversed = poeUsage('sw', devices, [...links].reverse())

          // Tidak bergantung urutan kabel
          expect(res.used).toBe(reversed.used)
          expect(res.over).toBe(reversed.over)
          expect(res.warn).toBe(reversed.warn)

          // Sama persis dengan jumlah daya tetangga UTP langsung yang unik (bukan diri sendiri)
          const utpPeers = new Set(links.filter((l) => l.kind === 'utp').map((l) => (l.a === 'sw' ? l.b : l.a)).filter((id) => id !== 'sw'))
          const expectedUsed = [...utpPeers].reduce((s, id) => {
            const d = uniqPeers.get(id)
            return s + (d ? devicePoeDrawW(d) : 0)
          }, 0)
          expect(res.used).toBe(expectedUsed)

          // Default AP = 15 W saat poeDrawW kosong, tidak memutasi data
          for (const d of uniqPeers.values()) {
            if (d.type === 'ap' && d.poeDrawW === undefined) expect(devicePoeDrawW(d)).toBe(DEFAULT_AP_POE_W)
          }

          // Konsistensi ambang over / warn
          if (budget === undefined) {
            expect(res.budget).toBeNull()
            expect(res.over).toBe(false)
            expect(res.warn).toBe(false)
          } else {
            expect(res.over).toBe(res.used > budget)
            expect(res.warn).toBe(!res.over && budget > 0 && res.used * 10 >= budget * 9)
          }
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('ambang PoE tepat di batas 90% dan 100%', () => {
    const ap90 = mkDev('ap1', 'ap', { poeDrawW: 90 })
    const ap10 = mkDev('ap2', 'ap', { poeDrawW: 10 })
    const sw = mkDev('sw', 'switch', { poeBudgetW: 100 })
    const u89 = poeUsage('sw', [sw, mkDev('ap89', 'ap', { poeDrawW: 89 })], [{ id: 'l1', a: 'sw', b: 'ap89', kind: 'utp' }])
    expect(u89.warn).toBe(false)
    expect(u89.over).toBe(false)

    const u90 = poeUsage('sw', [sw, ap90], [{ id: 'l1', a: 'sw', b: 'ap1', kind: 'utp' }])
    expect(u90.warn).toBe(true)
    expect(u90.over).toBe(false)

    const u100 = poeUsage('sw', [sw, ap90, ap10], [
      { id: 'l1', a: 'sw', b: 'ap1', kind: 'utp' },
      { id: 'l2', a: 'sw', b: 'ap2', kind: 'utp' },
    ])
    expect(u100.warn).toBe(true)
    expect(u100.over).toBe(false)

    const u101 = poeUsage('sw', [sw, ap90, mkDev('ap11', 'ap', { poeDrawW: 11 })], [
      { id: 'l1', a: 'sw', b: 'ap1', kind: 'utp' },
      { id: 'l2', a: 'sw', b: 'ap11', kind: 'utp' },
    ])
    expect(u101.over).toBe(true)
    expect(u101.warn).toBe(false)
  })

  it('ambang panjang kabel UTP tepat di batas 90 m & 100 m; fiber/wireless tidak memicu; err selalu sebelum warn', () => {
    fc.assert(
      fc.property(
        arbOrigin,
        fc.constantFrom(89.5, 90.0, 90.5, 100.0, 100.5),
        fc.constantFrom<LinkKind>('utp', 'fiber', 'wireless'),
        (orig, meters, kind) => {
          const lat = orig[1] + 20 / mPerDeg(orig[1]).y
          const mp = mPerDeg(lat)
          const bRing = closeRing(rectRing(orig, 150, 40))
          const rRing = closeRing(rectRing(orig, 150, 40))
          const dA = {
            type: 'Feature' as const,
            geometry: { type: 'Point' as const, coordinates: [orig[0] + 10 / mp.x, lat] },
            properties: mkDev('dA', 'switch', { ip: '10.0.1.10', ports: 24, poeBudgetW: 100 }),
          }
          const dB = {
            type: 'Feature' as const,
            geometry: { type: 'Point' as const, coordinates: [orig[0] + (10 + meters) / mp.x, lat] },
            properties: mkDev('dB', 'ap', { ip: '10.0.1.11', poeDrawW: 95 }),
          }
          const link: Link = { id: 'l1', a: 'dA', b: 'dB', kind }
          const data: Data = {
            buildings: [{ id: 'b1', name: 'B1', center: orig, outline: bRing, zoom: 18, floors: [{ level: 0, name: 'L1' }] }],
            rooms: {
              type: 'FeatureCollection',
              features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [rRing] }, properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'R1' } }],
            },
            devices: { type: 'FeatureCollection', features: [dA, dB] },
            links: [link],
            doors: { type: 'FeatureCollection', features: [] },
          }
          const actualM = linkMeta(link, dA, dB).meters
          const issues = findIssues(data)
          const utpIssue = issues.find((i) => i.key === 'utp-l1')
          if (kind !== 'utp' || actualM <= 90) {
            expect(utpIssue).toBeUndefined()
          } else if (actualM <= 100) {
            expect(utpIssue?.sev).toBe('warn')
          } else {
            expect(utpIssue?.sev).toBe('err')
          }

          // Invarian 18: semua 'err' selalu mendahului 'warn'
          let seenWarn = false
          for (const iss of issues) {
            if (iss.sev === 'warn') seenWarn = true
            if (iss.sev === 'err') expect(seenWarn).toBe(false)
          }
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('cableBom menjumlahkan panjang & jumlah per jenis tanpa bergantung urutan', () => {
    const d1 = { geometry: { coordinates: [106.8, -6.2] }, properties: { id: 'd1', building: 'b1', level: 0 } }
    const d2 = { geometry: { coordinates: [106.8005, -6.2] }, properties: { id: 'd2', building: 'b1', level: 0 } }
    const links: Link[] = [
      { id: 'l1', a: 'd1', b: 'd2', kind: 'utp' },
      { id: 'l2', a: 'd1', b: 'd2', kind: 'fiber' },
      { id: 'l3', a: 'd1', b: 'd2', kind: 'wireless' },
    ]
    const bom1 = cableBom(links, [d1, d2])
    const bom2 = cableBom([...links].reverse(), [d2, d1])
    expect(bom1.utp.count).toBe(1)
    expect(bom1.fiber.count).toBe(1)
    expect(bom1.wireless.count).toBe(1)
    expect(bom1.totalCount).toBe(3)
    expect(bom1.wiredMeters).toBeCloseTo(bom1.utp.meters + bom1.fiber.meters, 6)
    expect(bom1.utp.meters).toBeCloseTo(bom2.utp.meters, 6)
    expect(bom1.fiber.meters).toBeCloseTo(bom2.fiber.meters, 6)
  })
})
