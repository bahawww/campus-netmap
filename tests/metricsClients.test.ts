import { readFileSync } from 'node:fs'
import { apClients, dummyProvider } from '../server/metrics/dummy.ts'
import type { MetricsInput, Topo } from '../server/metrics/provider.ts'
import type { DeviceMetric } from '../src/metrics/types'
import { EMPTY_TELEMETRY, buildTelemetrySnapshot, deviceClients } from '../src/telemetry'

const seed = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'))
const topo: Topo = {
  buildings: seed('building.json'),
  devices: seed('devices.geojson').features.map((f: { properties: Topo['devices'][number] }) => f.properties),
  links: seed('links.json'),
}
const NOW = Date.UTC(2026, 10, 28, 5, 0)
const input = (live: MetricsInput['live'] = {}): MetricsInput => ({ topo, live, now: NOW })

describe('dummy: klien dan beban AP', () => {
  const devs = dummyProvider.devices(input())
  const aps = devs.filter((d) => d.type === 'ap')

  it('topologi seed punya AP', () => expect(aps.length).toBeGreaterThan(0))

  it('deterministik', () => {
    expect(dummyProvider.devices(input()).map((d) => [d.clients, d.loadPct])).toEqual(devs.map((d) => [d.clients, d.loadPct]))
    expect(apClients('x', true, false)).toEqual(apClients('x', true, false))
  })

  it('AP hidup: klien bulat 0..40, beban bulat 5..95', () => {
    for (const d of aps.filter((x) => x.health !== 'down')) {
      expect(Number.isInteger(d.clients)).toBe(true)
      expect(d.clients).toBeGreaterThanOrEqual(0)
      expect(d.clients).toBeLessThanOrEqual(40)
      expect(Number.isInteger(d.loadPct)).toBe(true)
      expect(d.loadPct).toBeGreaterThanOrEqual(5)
      expect(d.loadPct).toBeLessThanOrEqual(95)
    }
  })

  it('AP mati: null', () => {
    const live = Object.fromEntries(topo.devices.filter((d) => d.type === 'ap' && !d.sim).map((d) => [d.id, { status: 'down' as const }]))
    for (const d of dummyProvider.devices(input(live)).filter((x) => x.type === 'ap' && x.health === 'down')) {
      expect(d.clients).toBeNull()
      expect(d.loadPct).toBeNull()
    }
    expect(apClients('x', false, true)).toEqual({ clients: null, loadPct: null })
  })

  it('non-AP: field tidak diisi', () => {
    for (const d of devs.filter((x) => x.type !== 'ap')) {
      expect(d.clients).toBeUndefined()
      expect(d.loadPct).toBeUndefined()
    }
  })

  it('AP anomali: beban lebih tinggi (60..95)', () => {
    for (let k = 0; k < 200; k++) {
      const a = apClients(`ap-${k}`, true, true).loadPct as number
      expect(a).toBeGreaterThanOrEqual(60)
      expect(a).toBeLessThanOrEqual(95)
      expect(apClients(`ap-${k}`, true, false).loadPct).toBeLessThanOrEqual(80)
    }
    for (const d of aps.filter((x) => x.health === 'warning')) expect(d.loadPct).toBeGreaterThanOrEqual(60)
  })

  it('latensi tidak berubah karena kunci rng terpisah', () => {
    for (const d of aps.filter((x) => x.health === 'online')) expect(d.latencyMs).toBeLessThanOrEqual(4.2)
  })
})

describe('deviceClients', () => {
  const m = (id: string, extra: Partial<DeviceMetric> = {}): DeviceMetric => ({ id, name: id, ip: '', type: 'ap', building: 'b', level: 0, health: 'online', latencyMs: 1, lossPct: 0, score: null, ...extra })

  it('EMPTY_TELEMETRY tetap valid', () => {
    expect(deviceClients('ap1', EMPTY_TELEMETRY)).toBeNull()
  })

  it('dari snapshot', () => {
    const t = buildTelemetrySnapshot([m('ap1', { clients: 12, loadPct: 40 }), m('sw1', { type: 'switch' }), m('ap2', { clients: null, loadPct: null, health: 'down' })])
    expect(deviceClients('ap1', t)).toEqual({ clients: 12, loadPct: 40 })
    expect(deviceClients('ap2', t)).toEqual({ clients: null, loadPct: null })
    expect(deviceClients('sw1', t)).toBeNull()
    expect(deviceClients('nope', t)).toBeNull()
    expect(t.clients?.size).toBe(2)
  })

  it('loadPct hilang tidak dipalsukan dari utilisasi kabel', () => {
    const t = buildTelemetrySnapshot([m('ap1', { clients: 5 })], [{ id: 'l1', a: 'ap1', b: 'sw1', name: 'l1', utilPct: 70, capacityGbps: 1, note: '', backbone: false }])
    expect(t.deviceUtil.get('ap1')).toBe(70)
    expect(deviceClients('ap1', t)).toEqual({ clients: 5, loadPct: null })
  })

  it('nilai tak berhingga menjadi null', () => {
    const t = buildTelemetrySnapshot([m('ap1', { clients: Number.NaN, loadPct: Number.POSITIVE_INFINITY })])
    expect(deviceClients('ap1', t)).toEqual({ clients: null, loadPct: null })
  })

  it('snapshot tanpa peta clients: baca dari devices', () => {
    const t = { ...EMPTY_TELEMETRY, devices: new Map([['ap1', m('ap1', { clients: 3, loadPct: 9 })]]) }
    expect(deviceClients('ap1', t)).toEqual({ clients: 3, loadPct: 9 })
  })

  it('data dummy mengalir ke deviceClients', () => {
    const devs = dummyProvider.devices(input())
    const t = buildTelemetrySnapshot(devs)
    const ap = devs.find((d) => d.type === 'ap')!
    expect(deviceClients(ap.id, t)).toEqual({ clients: ap.clients, loadPct: ap.loadPct })
  })
})
