import { describe, expect, it } from 'vitest'
import { capacity, nearlyFull, portUsage } from '../src/ports'
import type { Link } from '../src/types'

const L = (id: string, a: string, b: string, portA?: string, portB?: string, kind: Link['kind'] = 'utp'): Link => ({ id, a, b, kind, portA, portB })

describe('portUsage', () => {
  it('tanpa nomor port: satu port per kabel, wireless tidak dihitung', () => {
    const u = portUsage({ id: 's', ports: 8 }, [L('1', 's', 'x'), L('2', 'y', 's'), L('3', 's', 'z', undefined, undefined, 'wireless'), L('4', 'x', 'y')])
    expect(u).toMatchObject({ total: 8, used: 2, free: 6, loose: 2, over: false })
    expect(u.pct).toBe(25)
  })
  it('dengan nomor port: label unik di sisi perangkat ini', () => {
    const u = portUsage({ id: 's', ports: 4 }, [L('1', 's', 'x', 'Gi1/0/1', 'eth0'), L('2', 'y', 's', 'eth0', ' gi1/0/1'), L('3', 's', 'z', 'Gi2/0/1'), L('4', 's', 'w')])
    expect(u).toMatchObject({ used: 3, loose: 1, free: 1, over: false })
    expect(nearlyFull(u)).toBe(false)
  })
  it('kabel lebih banyak dari port: over, sisa 0, tidak NaN', () => {
    const u = portUsage({ id: 's', ports: 2 }, [L('1', 's', 'a'), L('2', 's', 'b'), L('3', 's', 'c')])
    expect(u).toMatchObject({ used: 3, free: 0, over: true })
    expect(u.pct).toBe(150)
    expect(nearlyFull(u)).toBe(true)
  })
  it('ports kosong atau 0: total null, tidak over', () => {
    for (const ports of [undefined, 0]) {
      const u = portUsage({ id: 's', ports }, [L('1', 's', 'a')])
      expect(u).toMatchObject({ total: null, used: 1, free: null, pct: null, over: false })
      expect(nearlyFull(u)).toBe(false)
    }
  })
})

describe('capacity', () => {
  const dev = (id: string, type: 'switch' | 'router' | 'ap', building: string, ports?: number) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [0, 0] }, properties: { id, name: id, type, building, level: 0, ip: '', status: 'up' as const, room: '', ports } })
  it('switch sisa <= 2, port bebas per gedung, dan daftar tanpa data port', () => {
    const c = capacity({
      buildings: [{ id: 'A', name: 'Gedung A ' }, { id: 'B', name: 'Gedung B' }] as never,
      devices: { type: 'FeatureCollection', features: [dev('s1', 'switch', 'A', 4), dev('s2', 'switch', 'A', 24), dev('r1', 'router', 'B'), dev('ap', 'ap', 'B')] },
      links: [L('1', 's1', 'ap'), L('2', 's1', 's2'), L('3', 's1', 'r1')],
    })
    expect(c.tight.map((r) => [r.dev.id, r.use.free])).toEqual([['s1', 1]])
    expect(c.missing.map((p) => p.id)).toEqual(['r1'])
    expect(c.buildings).toEqual([{ id: 'A', name: 'Gedung A', free: 1 + 23, total: 28 }])
  })
})
