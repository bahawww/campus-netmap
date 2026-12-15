import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { cableShapeKey, type Cable3d } from '../../src/components/cables3d'
import { effStatus, type LiveState } from '../../src/live'
import { MAP } from '../../src/mapPalette'
import {
  CABLE_WIDTH_MAX,
  CABLE_WIDTH_MIN,
  COLOR_MODES,
  EMPTY_TELEMETRY,
  WARN_LATENCY_MS,
  WARN_LOSS_PCT,
  buildTelemetrySnapshot,
  clamp01,
  deviceColor,
  deviceTelemetryStatus,
  floorHealthOf,
  gradientColor,
  latencyLossRatio,
  legendFor,
  linkTelemetry,
  utilRatio,
  utilWidthScale,
} from '../../src/telemetry'

const HEX_RE = /^#[0-9A-F]{6}$/i

function hexHue(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  if (d === 0) return 0
  let h = 0
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  h *= 60
  return h < 0 ? h + 360 : h
}

describe('properti telemetri murni (src/telemetry.ts)', () => {
  it('utilRatio: terbatas [0, 1], monoton tak-turun, nilai hilang/tak-berhingga = null', () => {
    for (const bad of [null, undefined, NaN, Infinity, -Infinity]) {
      expect(utilRatio(bad)).toBeNull()
    }
    fc.assert(
      fc.property(
        fc.double({ min: -500, max: 500, noNaN: true }),
        fc.double({ min: -500, max: 500, noNaN: true }),
        (a, b) => {
          const ra = utilRatio(a)!
          const rb = utilRatio(b)!
          expect(ra).toBeGreaterThanOrEqual(0)
          expect(ra).toBeLessThanOrEqual(1)
          if (a <= b) expect(ra).toBeLessThanOrEqual(rb)
        },
      ),
      { numRuns: 200 },
    )
  })

  it('latencyLossRatio: terbatas [0, 1], monoton terhadap latensi maupun loss, keduanya hilang = null', () => {
    for (const a of [null, undefined, NaN, Infinity, -Infinity]) {
      for (const b of [null, undefined, NaN, Infinity, -Infinity]) {
        expect(latencyLossRatio(a, b)).toBeNull()
      }
    }
    fc.assert(
      fc.property(
        fc.double({ min: -100, max: 500, noNaN: true }),
        fc.double({ min: -100, max: 500, noNaN: true }),
        fc.double({ min: -50, max: 100, noNaN: true }),
        fc.double({ min: -50, max: 100, noNaN: true }),
        (lat1, lat2, loss1, loss2) => {
          const r1 = latencyLossRatio(lat1, loss1)!
          const r2 = latencyLossRatio(lat2, loss2)!
          expect(r1).toBeGreaterThanOrEqual(0)
          expect(r1).toBeLessThanOrEqual(1)
          if (lat1 <= lat2 && loss1 <= loss2) {
            expect(r1).toBeLessThanOrEqual(r2)
          }
        },
      ),
      { numRuns: 200 },
    )
  })

  it('utilWidthScale: terbatas [CABLE_WIDTH_MIN, CABLE_WIDTH_MAX], monoton, nilai hilang = netral (1.0)', () => {
    for (const bad of [null, undefined, NaN, Infinity, -Infinity]) {
      expect(utilWidthScale(bad)).toBe(CABLE_WIDTH_MIN)
    }
    fc.assert(
      fc.property(
        fc.double({ min: -200, max: 500, noNaN: true }),
        fc.double({ min: -200, max: 500, noNaN: true }),
        (a, b) => {
          const wa = utilWidthScale(a)
          const wb = utilWidthScale(b)
          expect(wa).toBeGreaterThanOrEqual(CABLE_WIDTH_MIN)
          expect(wa).toBeLessThanOrEqual(CABLE_WIDTH_MAX)
          if (a <= b) expect(wa).toBeLessThanOrEqual(wb)
        },
      ),
      { numRuns: 200 },
    )
  })

  it('gradientColor: hex valid, nilai hilang = netral pal.sig.unknown, hue monoton turun hijau→kuning→merah di terang & gelap', () => {
    for (const pal of [MAP.light, MAP.dark]) {
      for (const bad of [null, undefined, NaN, Infinity, -Infinity]) {
        expect(gradientColor(bad, pal)).toBe(pal.sig.unknown)
      }
      expect(gradientColor(0, pal)).toBe(pal.rssi[0].toUpperCase())
      expect(gradientColor(0.5, pal)).toBe(pal.rssi[1].toUpperCase())
      expect(gradientColor(1, pal)).toBe(pal.rssi[3].toUpperCase())

      fc.assert(
        fc.property(
          fc.double({ min: 0, max: 1, noNaN: true }),
          fc.double({ min: 0, max: 1, noNaN: true }),
          (x, y) => {
            const lo = Math.min(x, y)
            const hi = Math.max(x, y)
            const cLo = gradientColor(lo, pal)
            const cHi = gradientColor(hi, pal)
            expect(cLo).toMatch(HEX_RE)
            expect(cHi).toMatch(HEX_RE)
            // Hue bergerak turun dari hijau (~135°) → kuning (~48°) → merah (~3°); toleransi 1.5° untuk pembulatan 8-bit RGB
            expect(hexHue(cLo)).toBeGreaterThanOrEqual(hexHue(cHi) - 1.5)
          },
        ),
        { numRuns: 200 },
      )
    }
  })

  it('clamp01: selalu di [0, 1] untuk semua nilai termasuk non-finite', () => {
    expect(clamp01(NaN)).toBe(0)
    expect(clamp01(Infinity)).toBe(0)
    expect(clamp01(-Infinity)).toBe(0)
    fc.assert(
      fc.property(fc.double({ noNaN: true }), (v) => {
        const c = clamp01(v)
        expect(c).toBeGreaterThanOrEqual(0)
        expect(c).toBeLessThanOrEqual(1)
      }),
      { numRuns: 150 },
    )
  })

  it('kompatibel mundur: tanpa data metrik (EMPTY_TELEMETRY & tanpa RTT tinggi), deviceTelemetryStatus === effStatus', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<'up' | 'down'>('up', 'down'),
        fc.boolean(),
        fc.option(fc.constantFrom<'up' | 'down'>('up', 'down'), { nil: undefined }),
        fc.option(fc.double({ min: 0, max: WARN_LATENCY_MS - 0.1, noNaN: true }), { nil: undefined }),
        (manual, sim, liveSt, rtt) => {
          const d = { id: 'd1', status: manual, sim }
          const live: Record<string, LiveState> = liveSt ? { d1: { status: liveSt, rtt, since: 0, last: 0 } } : {}
          expect(deviceTelemetryStatus(d, live, EMPTY_TELEMETRY)).toBe(effStatus(d, live))
        },
      ),
      { numRuns: 120 },
    )
  })

  it('status warn aktif saat degradasi (health=warning / latensi / loss / LibreNMS port down) namun tidak menimpa down atau sim', () => {
    const upLive: Record<string, LiveState> = { d1: { status: 'up', since: 0, last: 0 } }
    const downLive: Record<string, LiveState> = { d1: { status: 'down', since: 0, last: 0 } }
    const d = { id: 'd1', status: 'up' as const, sim: false }

    const snapWarnHealth = buildTelemetrySnapshot([
      { id: 'd1', name: 'SW1', ip: '', type: 'switch', building: 'b1', level: 0, health: 'warning', latencyMs: 2, lossPct: 0, score: 0.85 },
    ])
    expect(deviceTelemetryStatus(d, upLive, snapWarnHealth)).toBe('warn')
    expect(deviceTelemetryStatus(d, downLive, snapWarnHealth)).toBe('down')
    // Skor anomali >= 0.8 = Peringatan juga untuk sim (sama dengan daftar Perangkat); degradasi lain tidak menimpa sim
    expect(deviceTelemetryStatus({ ...d, sim: true }, upLive, snapWarnHealth)).toBe('warn')
    const snapWarnNoScore = buildTelemetrySnapshot([
      { id: 'd1', name: 'SW1', ip: '', type: 'switch', building: 'b1', level: 0, health: 'warning', latencyMs: 2, lossPct: 0, score: null },
    ])
    expect(deviceTelemetryStatus({ ...d, sim: true }, upLive, snapWarnNoScore)).toBe('up')

    const snapHighLat = buildTelemetrySnapshot([
      { id: 'd1', name: 'SW1', ip: '', type: 'switch', building: 'b1', level: 0, health: 'online', latencyMs: WARN_LATENCY_MS, lossPct: 0, score: null },
    ])
    expect(deviceTelemetryStatus(d, upLive, snapHighLat)).toBe('warn')

    const snapHighLoss = buildTelemetrySnapshot([
      { id: 'd1', name: 'SW1', ip: '', type: 'switch', building: 'b1', level: 0, health: 'online', latencyMs: 1, lossPct: WARN_LOSS_PCT, score: null },
    ])
    expect(deviceTelemetryStatus(d, upLive, snapHighLoss)).toBe('warn')

    const snapLnmsPortDown = buildTelemetrySnapshot(undefined, undefined, {
      d1: { ports: { total: 24, up: 22, down: 2, inBps: 1000, outBps: 1000, downNames: ['Gi0/1', 'Gi0/2'] } },
    })
    expect(deviceTelemetryStatus(d, upLive, snapLnmsPortDown)).toBe('warn')
  })

  it('floorHealthOf mempromosikan lantai dengan perangkat warn ke health="warn"', () => {
    const devs = [
      { id: 'd1', status: 'up' as const },
      { id: 'd2', status: 'up' as const },
    ]
    const live: Record<string, LiveState> = {
      d1: { status: 'up', since: 0, last: 0 },
      d2: { status: 'up', since: 0, last: 0 },
    }
    expect(floorHealthOf([], live, EMPTY_TELEMETRY).health).toBe('empty')
    expect(floorHealthOf(devs, {}, EMPTY_TELEMETRY).health).toBe('unknown')
    expect(floorHealthOf(devs, live, EMPTY_TELEMETRY)).toEqual({ health: 'up', down: 0, warn: 0 })

    const snap = buildTelemetrySnapshot([
      { id: 'd2', name: 'SW2', ip: '', type: 'switch', building: 'b1', level: 0, health: 'warning', latencyMs: 15, lossPct: 0.5, score: 0.82 },
    ])
    expect(floorHealthOf(devs, live, snap)).toEqual({ health: 'warn', down: 0, warn: 1 })
  })

  it('deviceColor & linkTelemetry mengembalikan warna netral saat data hilang pada mode util/latency dan menghormati palet', () => {
    const a = { id: 'a', type: 'switch' as const, status: 'up' as const }
    const b = { id: 'b', type: 'ap' as const, status: 'up' as const }
    const live: Record<string, LiveState> = {
      a: { status: 'up', since: 0, last: 0 },
      b: { status: 'up', since: 0, last: 0 },
    }
    const link = { id: 'l1', a: 'a', b: 'b', kind: 'fiber' as const }
    for (const pal of [MAP.light, MAP.dark]) {
      expect(deviceColor('util', a, live, EMPTY_TELEMETRY, pal)).toBe(pal.sig.unknown)
      expect(deviceColor('latency', a, live, EMPTY_TELEMETRY, pal)).toBe(pal.sig.unknown)
      const ltUtil = linkTelemetry('util', link, a, b, false, live, EMPTY_TELEMETRY, pal)
      expect(ltUtil.color).toBe(pal.sig.unknown)
      expect(ltUtil.widthScale).toBe(CABLE_WIDTH_MIN)
      const ltLat = linkTelemetry('latency', link, a, b, false, live, EMPTY_TELEMETRY, pal)
      expect(ltLat.color).toBe(pal.sig.unknown)
      // Mode status tanpa metrik identik dengan warna kabel default
      const ltStatus = linkTelemetry('status', link, a, b, false, live, EMPTY_TELEMETRY, pal)
      expect(ltStatus.color).toBe(pal.link.fiber)
      expect(ltStatus.widthScale).toBe(1)
    }
  })

  it('legendFor menyediakan legenda untuk semua mode warna di terang & gelap', () => {
    for (const pal of [MAP.light, MAP.dark]) {
      for (const m of COLOR_MODES) {
        const leg = legendFor(m.value, pal)
        expect(leg.items.length).toBeGreaterThan(0)
        if (m.value === 'util' || m.value === 'latency') expect(leg.gradient).toBeDefined()
      }
    }
  })

  it('kompatibel mundur: tanpa metrik dan tanpa RTT tinggi, deviceColor & linkTelemetry mode status identik perilaku lama', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<'router' | 'switch' | 'ap' | 'server'>('router', 'switch', 'ap', 'server'),
        fc.constantFrom<'up' | 'down'>('up', 'down'),
        fc.constantFrom<'up' | 'down'>('up', 'down'),
        fc.boolean(),
        fc.boolean(),
        fc.option(fc.constantFrom<'up' | 'down'>('up', 'down'), { nil: undefined }),
        fc.option(fc.constantFrom<'up' | 'down'>('up', 'down'), { nil: undefined }),
        fc.constantFrom<'utp' | 'fiber' | 'wireless'>('utp', 'fiber', 'wireless'),
        fc.boolean(),
        fc.constantFrom(MAP.light, MAP.dark),
        (type, stA, stB, simA, simB, liveA, liveB, kind, backbone, pal) => {
          const a = { id: 'a', type, status: stA, sim: simA }
          const b = { id: 'b', type, status: stB, sim: simB }
          const live: Record<string, LiveState> = {}
          if (liveA) live.a = { status: liveA, rtt: 1, since: 0, last: 0 }
          if (liveB) live.b = { status: liveB, rtt: 1, since: 0, last: 0 }

          const effA = effStatus(a, live)
          const effB = effStatus(b, live)
          const wantDevColor = effA === 'down' ? pal.sig.down : effA === 'none' ? pal.sig.unknown : pal.sig.normal
          expect(deviceColor('status', a, live, EMPTY_TELEMETRY, pal)).toBe(wantDevColor)

          const lt = linkTelemetry('status', { id: 'l1', a: 'a', b: 'b', kind }, a, b, backbone, live, EMPTY_TELEMETRY, pal)
          const wantDown = effA === 'down' || effB === 'down'
          const wantLinkColor = wantDown ? pal.sig.down : backbone ? pal.link.backbone : pal.link[kind]
          expect(lt.color).toBe(wantLinkColor)
          expect(lt.warn).toBe(false)
          expect(lt.widthScale).toBe(CABLE_WIDTH_MIN)
        },
      ),
      { numRuns: 150 },
    )
  })

  it('cableShapeKey invarian terhadap perubahan warna, widthScale, label, down, warn (polling tidak membangun ulang geometri)', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 40 }),
        fc.string({ maxLength: 40 }),
        fc.boolean(),
        fc.boolean(),
        fc.double({ min: 0.5, max: 4, noNaN: true }),
        fc.constantFrom('#34C759', '#FF9F0A', '#FF3B30', '#0A84FF'),
        (label, colorAlt, down, warn, widthScale, colorBase) => {
          const base: Cable3d[] = [
            { id: 'l1', a: 'a', b: 'b', label: 'Uplink · 10 m', down: false, warn: false, points: [[110.43, -7.05, 2.5], [110.431, -7.051, 2.5]], z0: [0, 0], off: [2.5, 2.5], color: colorBase, widthScale: 1.0 },
          ]
          const polled: Cable3d[] = [
            { ...base[0], label, down, warn, color: colorAlt, widthScale },
          ]
          const moved: Cable3d[] = [
            { ...base[0], points: [[110.43, -7.05, 2.5], [110.432, -7.052, 2.5]] },
          ]
          expect(cableShapeKey(base)).toBe(cableShapeKey(polled))
          expect(cableShapeKey(base)).not.toBe(cableShapeKey(moved))
        },
      ),
      { numRuns: 120 },
    )
  })
})
