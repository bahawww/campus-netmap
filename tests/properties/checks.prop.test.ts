import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { findIssues, isIPv4, isMac } from '../../src/checks'
import { portConflict, portKey } from '../../src/links'
import { portUsage } from '../../src/ports'
import { mPerDeg, rectRing } from '../../src/geo'
import type { Data } from '../../src/dataStore'
import type { DeviceProps, Link } from '../../src/types'
import { arbOrigin, closeRing } from './_arb'

const RUNS = 150

describe('properti checks, overlap & port (src/checks.ts, src/ports.ts, src/links.ts)', () => {
  it('isIPv4 menerima tepat 4 oktet 0..255 dan menolak di luar rentang / format salah (commit eaae6b8)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        (a, b, c, d) => {
          expect(isIPv4(`${a}.${b}.${c}.${d}`)).toBe(true)
          expect(isIPv4(`  ${a}.${b}.${c}.${d} `)).toBe(true)
        },
      ),
      { numRuns: RUNS },
    )

    fc.assert(
      fc.property(
        fc.integer({ min: 256, max: 999 }),
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        (bad, b, c, d) => {
          expect(isIPv4(`${bad}.${b}.${c}.${d}`)).toBe(false)
          expect(isIPv4(`${b}.${c}.${d}`)).toBe(false)
          expect(isIPv4(`${b}.${c}.${d}.1.2`)).toBe(false)
          expect(isIPv4('')).toBe(false)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('isMac menerima tepat 6 oktet hex dengan pemisah : atau - (commit eaae6b8)', () => {
    const hexByte = fc.integer({ min: 0, max: 255 }).map((n) => n.toString(16).padStart(2, '0'))
    fc.assert(
      fc.property(
        fc.array(hexByte, { minLength: 6, maxLength: 6 }),
        fc.constantFrom(':', '-'),
        fc.boolean(),
        (bytes, sep, upper) => {
          const s = bytes.join(sep)
          expect(isMac(upper ? s.toUpperCase() : s)).toBe(true)
          expect(isMac(bytes.slice(0, 5).join(sep))).toBe(false)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('portKey idempoten; portConflict hanya bentrok pada label ter-normalisasi sama (commit 87f3573)', () => {
    fc.assert(
      fc.property(fc.array(fc.option(fc.string({ maxLength: 15 }), { nil: undefined }), { maxLength: 10 }), (labels) => {
        for (const s of labels) {
          expect(portKey(portKey(s))).toBe(portKey(s))
        }
        const keys = labels.map(portKey)
        expect(portConflict(labels)).toBe(new Set(keys).size < keys.length)
      }),
      { numRuns: RUNS },
    )
    // Gi1/0/1 dan Gi2/0/1 tidak bentrok (regresi audit 05: 87f3573)
    expect(portConflict(['Gi1/0/1', 'Gi2/0/1'])).toBe(false)
  })

  it('portUsage: wireless tidak memakan port; used >= loose >= 0; free dan over konsisten', () => {
    fc.assert(
      fc.property(
        fc.option(fc.integer({ min: 1, max: 48 }), { nil: undefined }),
        fc.array(
          fc.record({
            id: fc.string({ minLength: 1, maxLength: 6 }),
            kind: fc.constantFrom<'utp' | 'fiber' | 'wireless'>('utp', 'fiber', 'wireless'),
            portA: fc.option(fc.constantFrom('Gi0/1', ' Gi0/1 ', 'Gi0/2', 'Gi0/3', ''), { nil: undefined }),
            portB: fc.option(fc.constantFrom('Gi0/1', 'Gi0/4', ''), { nil: undefined }),
            isA: fc.boolean(),
          }),
          { maxLength: 20 },
        ),
        (ports, rawLinks) => {
          const dev: Pick<DeviceProps, 'id' | 'ports'> = { id: 'd1', ports }
          const links: Link[] = rawLinks.map((l, i) => ({
            id: `l-${i}`,
            a: l.isA ? 'd1' : 'd2',
            b: l.isA ? 'd2' : 'd1',
            kind: l.kind,
            portA: l.portA,
            portB: l.portB,
          }))
          const uAll = portUsage(dev, links)
          const uWired = portUsage(dev, links.filter((l) => l.kind !== 'wireless'))
          expect(uAll).toEqual(uWired)
          expect(uAll.loose).toBeGreaterThanOrEqual(0)
          expect(uAll.used).toBeGreaterThanOrEqual(uAll.loose)
          if (uAll.total !== null) {
            expect(uAll.free).toBe(Math.max(0, uAll.total - uAll.used))
            expect(uAll.over).toBe(uAll.used > uAll.total)
          } else {
            expect(uAll.free).toBeNull()
            expect(uAll.over).toBe(false)
          }
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('findIssues: semua err mendahului warn; dup-<ip> tepat saat >=2 IP sama; dinding bersama <0.5 m² tidak dilaporkan', () => {
    fc.assert(
      fc.property(
        arbOrigin,
        fc.array(
          fc.record({
            ip: fc.constantFrom('10.0.1.1', ' 10.0.1.1 ', '10.0.1.2', '999.0.0.1', ''),
            mac: fc.constantFrom(undefined, 'aa:bb:cc:dd:ee:ff', 'bad-mac'),
            ports: fc.option(fc.integer({ min: 1, max: 4 }), { nil: undefined }),
          }),
          { minLength: 1, maxLength: 6 },
        ),
        (o, devSpecs) => {
          const m = mPerDeg(o[1])
          const roomA = rectRing(o, [o[0] + 5 / m.x, o[1] + 5 / m.y])
          // Bersebelahan persis di x = 5 m (dinding bersama)
          const roomB = rectRing([o[0] + 5 / m.x, o[1]], [o[0] + 10 / m.x, o[1] + 5 / m.y])
          const data: Data = {
            buildings: [{ id: 'b1', name: 'G', center: o, outline: rectRing(o, [o[0] + 20 / m.x, o[1] + 20 / m.y]), zoom: 19, floors: [{ level: 0, name: 'L1' }] }],
            rooms: {
              type: 'FeatureCollection',
              features: [
                { type: 'Feature', properties: { id: 'ra', building: 'b1', level: 0, kind: 'room', name: 'R1' }, geometry: { type: 'Polygon', coordinates: [closeRing(roomA)] } },
                { type: 'Feature', properties: { id: 'rb', building: 'b1', level: 0, kind: 'room', name: 'R2' }, geometry: { type: 'Polygon', coordinates: [closeRing(roomB)] } },
              ],
            },
            devices: {
              type: 'FeatureCollection',
              features: devSpecs.map((s, i) => ({
                type: 'Feature',
                properties: { id: `d${i}`, building: 'b1', level: 0, type: 'switch', name: `SW${i}`, ip: s.ip, status: 'up', room: 'R1', mac: s.mac, ports: s.ports },
                geometry: { type: 'Point', coordinates: [o[0] + 2 / m.x, o[1] + 2 / m.y] },
              })),
            },
            links: [],
            doors: { type: 'FeatureCollection', features: [] },
          }

          const issues = findIssues(data)
          // Urutan err sebelum warn
          let seenWarn = false
          for (const is of issues) {
            if (is.sev === 'warn') seenWarn = true
            if (is.sev === 'err') expect(seenWarn).toBe(false)
          }
          // Dinding bersama tanpa irisan >= 0.5 m² tidak memicu overlap
          expect(issues.some((x) => x.key.startsWith('ov-'))).toBe(false)

          // Cek kecocokan dup-<ip>
          const counts = new Map<string, number>()
          for (const s of devSpecs) {
            const t = s.ip.trim()
            if (isIPv4(t)) counts.set(t, (counts.get(t) ?? 0) + 1)
          }
          for (const [ip, cnt] of counts) {
            expect(issues.some((x) => x.key === `dup-${ip}`)).toBe(cnt > 1)
          }
        },
      ),
      { numRuns: RUNS },
    )
  })
})
