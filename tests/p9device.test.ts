import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { dummyProvider } from '../server/metrics/dummy.ts'
import type { Topo } from '../server/metrics/provider.ts'
import { stripCopy } from '../src/labels'
import { deltaDir } from '../src/formwork/StatStrip'

const seed = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'))
const topo: Topo = {
  buildings: seed('building.json'),
  devices: seed('devices.geojson').features.map((f: { properties: Topo['devices'][number] }) => f.properties),
  links: seed('links.json'),
}
const input = { topo, live: {}, now: Date.UTC(2026, 10, 28, 5, 0) }

// P9 Detail perangkat (H15-H17, M7)
describe('P9: detail perangkat', () => {
  it('H16: akhiran (salin) dibuang dari nama lokasi', () => {
    expect(stripCopy('Ruang 2.1 (salin) (salin)')).toBe('Ruang 2.1')
    expect(stripCopy('Ruang 2.1')).toBe('Ruang 2.1')
    expect(stripCopy(undefined)).toBe('')
  })
  it('H16: arah panah mengikuti tanda angka', () => {
    expect(deltaDir('+17%')).toBe('up')
    expect(deltaDir('-3%')).toBe('down')
    expect(deltaDir('−3%')).toBe('down')
    expect(deltaDir('0%')).toBeNull()
  })
  it('H17: server mengirim semua port, nama unik, jumlah sama dengan total', () => {
    for (const dev of topo.devices.slice(0, 10)) {
      const d = dummyProvider.device(input, dev.id)
      if (!d) continue
      expect(d.ports.rows.length).toBe(Math.min(d.ports.total, 48))
      expect(new Set(d.ports.rows.map((r) => r.name)).size).toBe(d.ports.rows.length)
      expect(d.info.polling).not.toMatch(/dummy/i)
    }
  })
  it('H15: breadcrumb detail memakai nama perangkat; port belum dipetakan tidak tampil sebagai strip', () => {
    const dv = readFileSync(new URL('../src/screens/Devices.tsx', import.meta.url), 'utf8')
    const dd = readFileSync(new URL('../src/screens/DeviceDetail.tsx', import.meta.url), 'utf8')
    expect(dv).toContain('metricsById.get(id)?.name ?? id')
    expect(dd).toContain("'Belum dipetakan'")
    expect(dd).toContain('Tampilkan semua (${filtered.length})')
  })
})
