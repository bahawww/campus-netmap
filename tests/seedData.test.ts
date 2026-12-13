import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Data seed dipakai saat database kosong dan oleh tes E2E: IP perangkat harus unik dan IPv4 (tab Cek editor menandai IP ganda sebagai error)
describe('data seed', () => {
  it('setiap perangkat punya IP IPv4 yang unik', () => {
    const d = JSON.parse(readFileSync(new URL('../public/data/devices.geojson', import.meta.url), 'utf8')) as { features: { properties: { id: string; ip: string } }[] }
    const ips = d.features.map((f) => f.properties.ip)
    const dup = ips.filter((ip, i) => ips.indexOf(ip) !== i)
    expect(dup).toEqual([])
    expect(ips.every((ip) => /^10\.0\.\d+\.\d+$/.test(ip))).toBe(true)
  })
})
