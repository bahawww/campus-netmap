import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { dummyProvider } from '../server/metrics/dummy.ts'
import type { MetricsInput, Topo } from '../server/metrics/provider.ts'

// Topologi dari seed public/data, sama bentuknya dengan readTopo() di server
const seed = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'))
const topo: Topo = {
  buildings: seed('building.json'),
  devices: seed('devices.geojson').features.map((f: { properties: Topo['devices'][number] }) => f.properties),
  links: seed('links.json'),
}
const NOW = Date.UTC(2026, 10, 28, 5, 0)
const input = (live: MetricsInput['live'] = {}, now = NOW): MetricsInput => ({ topo, live, now })
const ids = new Set(topo.devices.map((d) => d.id))

describe('DummyMetricsProvider', () => {
  it('deterministik: input sama, hasil sama', () => {
    expect(dummyProvider.summary(input())).toEqual(dummyProvider.summary(input()))
    expect(dummyProvider.devices(input())).toEqual(dummyProvider.devices(input()))
    expect(dummyProvider.throughput(input(), '24h')).toEqual(dummyProvider.throughput(input(), '24h'))
  })

  it('hanya memakai ID perangkat dari topologi', () => {
    for (const d of dummyProvider.devices(input())) expect(ids.has(d.id)).toBe(true)
    for (const a of dummyProvider.anomalies(input())) expect(ids.has(a.device)).toBe(true)
    for (const e of dummyProvider.events(input())) if (e.device) expect(ids.has(e.device)).toBe(true)
    for (const l of dummyProvider.links(input())) expect(ids.has(l.a) && ids.has(l.b)).toBe(true)
  })

  it('status live dari server menang atas dummy', () => {
    const live = Object.fromEntries(topo.devices.filter((d) => !d.sim).map((d) => [d.id, { status: 'down' as const }]))
    const devs = dummyProvider.devices(input(live))
    for (const d of devs) if (!topo.devices.find((t) => t.id === d.id)?.sim) expect(d.health).toBe('down')
    const s = dummyProvider.summary(input(live))
    expect(s.online + s.offline).toBe(s.total)
    expect(s.total).toBe(topo.devices.length)
  })

  it('throughput: jumlah titik per rentang, sumbu dari nilai nonnegatif', () => {
    expect(dummyProvider.throughput(input(), '1h').labels).toHaveLength(12)
    expect(dummyProvider.throughput(input(), '24h').labels).toHaveLength(12)
    expect(dummyProvider.throughput(input(), '7d').labels).toHaveLength(7)
    for (const v of dummyProvider.throughput(input(), '24h').inbound) expect(v).toBeGreaterThan(0)
  })

  it('detail perangkat: ada untuk ID valid, null untuk ID asing', () => {
    const a = dummyProvider.anomalies(input())[0]
    const d = dummyProvider.device(input(), a.device)
    expect(d?.anomaly?.score).toBe(a.score)
    expect(d?.anomaly?.series).toHaveLength(d?.anomaly?.labels.length ?? -1)
    expect(dummyProvider.device(input(), 'tidak-ada')).toBeNull()
  })

  it('F6: riwayat anomali, jumlah per hari di grafik sama dengan jumlah kejadian (H10)', () => {
    // Jam UTC awal dan akhir hari: dulu kejadian bisa jatuh sebelum tengah malam 6 hari lalu
    for (const h of [0, 1, 5, 12, 23]) {
      const hist = dummyProvider.anomalyHistory(input({}, Date.UTC(2026, 10, 28, h, 30)))
      const perDay = hist.days.reduce((s, d) => s + d.critical + d.warning, 0)
      expect(perDay).toBe(hist.items.length)
    }
  })
})
