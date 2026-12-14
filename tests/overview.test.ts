import { describe, expect, it, vi } from 'vitest'
// alarms.ts memakai store collab (WebSocket saat dimuat): tes ini tidak butuh, cukup store-nya
vi.mock('../src/collab', async () => {
  const { create } = await import('zustand')
  return {
    useSync: create<{ status: string }>(() => ({ status: 'offline' })),
    useMe: create<{ name: string; role: string | null }>(() => ({ name: '', role: null })),
  }
})
import { attentionList, buildingStatuses, countsText, deviceLevel, onlinePct, statusSentence, type Facts } from '../src/overview'
import type { DeviceProps } from '../src/types'
import type { DeviceMetric } from '../src/metrics/types'

const up = { status: 'up' as const, since: 0, last: 0 }
const down = { status: 'down' as const, since: 0, last: 0 }
const dev = (id: string, building: string, name = id): DeviceProps => ({ id, building, name, type: 'switch', level: 0, ip: '10.0.0.1', status: 'up', room: '' })
const met = (id: string, latencyMs: number | null, score: number | null = null): DeviceMetric =>
  ({ id, name: id, ip: '', type: 'switch', building: '', level: 0, health: 'online', latencyMs, lossPct: 0, score })
const B = [{ id: 'a', name: ' LTT ' }, { id: 'b', name: 'SB' }, { id: 'c', name: 'MST' }, { id: 'd', name: 'GKT' }]

describe('buildingStatuses: perangkat terburuk menentukan warna gedung', () => {
  const devs = [dev('a1', 'a'), dev('a2', 'a'), dev('b1', 'b'), dev('b2', 'b'), dev('c1', 'c')]
  it('satu perangkat mati = down (bukan warn); anomali = warn; semua baik = up', () => {
    const f: Facts = { live: { a1: down, a2: up, b1: up, b2: up, c1: up }, metrics: [met('b2', 2, 0.9), met('c1', 2)], latencyTarget: 20 }
    const s = Object.fromEntries(buildingStatuses(B, devs, f).map((x) => [x.id, x]))
    expect(s.a).toMatchObject({ state: 'down', down: 1, issues: 1, total: 2, monitored: 2, name: 'LTT' })
    expect(s.b).toMatchObject({ state: 'warn', down: 0, issues: 1 })
    expect(s.c.state).toBe('up')
  })
  it('mati mengalahkan anomali di gedung yang sama; latensi tinggi = warn', () => {
    const f: Facts = { live: { a1: down, a2: up, b1: up, b2: up }, metrics: [met('a2', 2, 0.95), met('b1', 31)], latencyTarget: 20 }
    const s = Object.fromEntries(buildingStatuses(B, devs, f).map((x) => [x.id, x.state]))
    expect(s.a).toBe('down')
    expect(s.b).toBe('warn')
  })
  it('tanpa data = unknown, tanpa perangkat = empty', () => {
    const s = Object.fromEntries(buildingStatuses(B, devs, { live: {} }).map((x) => [x.id, x.state]))
    expect(s).toEqual({ a: 'unknown', b: 'unknown', c: 'unknown', d: 'empty' })
  })
  it('perangkat di jendela pemeliharaan tidak mewarnai gedung', () => {
    const s = buildingStatuses(B, devs, { live: { a1: down, a2: up }, maint: ['a1'] })
    expect(s[0]).toMatchObject({ state: 'up', down: 0, issues: 0 })
  })
  it('perangkat sim memakai status manualnya, bukan hasil ping', () => {
    const sim = { ...dev('s1', 'a'), sim: true, status: 'down' as const }
    expect(buildingStatuses(B, [sim], { live: { s1: up } })[0].state).toBe('down')
  })
})

describe('deviceLevel', () => {
  it('anomali dari daftar anomali juga dihitung; di bawah ambang tidak', () => {
    const anomalies = [{ id: 'x', device: 'a1', deviceName: 'a1', title: '', detail: '', score: 0.9, threshold: 0.8, severity: 'warning' as const, t: 0 }]
    expect(deviceLevel(dev('a1', 'a'), { live: { a1: up }, anomalies })).toBe('anomaly')
    expect(deviceLevel(dev('a1', 'a'), { live: { a1: up } }, met('a1', 1, 0.79))).toBeNull()
  })
  it('latensi sama dengan target bukan latensi tinggi; null (timeout) bukan latensi', () => {
    expect(deviceLevel(dev('a1', 'a'), { live: { a1: up }, latencyTarget: 20 }, met('a1', 20))).toBeNull()
    expect(deviceLevel(dev('a1', 'a'), { live: { a1: up }, latencyTarget: 20 }, met('a1', 21))).toBe('latency')
    expect(deviceLevel(dev('a1', 'a'), { live: { a1: up }, latencyTarget: 20 }, met('a1', null))).toBeNull()
  })
})

describe('attentionList: mati > anomali > latensi tinggi', () => {
  const devs = [dev('d1', 'a', 'Zed'), dev('d2', 'a', 'Amy'), dev('n1', 'b', 'Anom-lo'), dev('n2', 'b', 'Anom-hi'), dev('l1', 'c', 'Lat-lo'), dev('l2', 'c', 'Lat-hi'), dev('ok', 'c', 'Sehat')]
  const f: Facts = {
    live: { d1: down, d2: down, n1: up, n2: up, l1: up, l2: up, ok: up },
    metrics: [met('n1', 3, 0.85), met('n2', 3, 0.95), met('l1', 25), met('l2', 40), met('ok', 3, 0.1)],
    latencyTarget: 20,
  }
  it('urutan lintas tingkat, lalu skor/latensi terbesar, lalu nama; sehat tidak masuk', () => {
    const l = attentionList(B, devs, f)
    expect(l.map((x) => x.id)).toEqual(['d2', 'd1', 'n2', 'n1', 'l2', 'l1'])
    expect(l.map((x) => x.level)).toEqual(['down', 'down', 'anomaly', 'anomaly', 'latency', 'latency'])
    expect(l[2].detail).toBe('Anomali 0,95')
    expect(l[4].detail).toBe('Latensi 40 ms')
  })
  it('satu baris per perangkat di tingkat tertingginya (mati + anomali = mati)', () => {
    const l = attentionList(B, [dev('x', 'a')], { live: { x: down }, metrics: [met('x', null, 0.99)] })
    expect(l).toHaveLength(1)
    expect(l[0].level).toBe('down')
  })
  it('tautan: alarm terbuka tertua -> /alarm/:id, selain itu /perangkat/:id; alarm tertutup/diredam/anak diabaikan', () => {
    const al = (id: number, device: string, opened: number, over: object = {}) => ({ id, device, opened, state: 'open' as const, suppressed: 0, parent: null, ...over })
    const l = attentionList(B, devs, {
      ...f,
      alarms: [al(9, 'd1', 200), al(7, 'd1', 100), al(5, 'd2', 50, { state: 'resolved' }), al(6, 'd2', 60, { suppressed: 1 }), al(8, 'd2', 70, { parent: 7 }), al(11, 'n1', 10)],
    })
    const by = Object.fromEntries(l.map((x) => [x.id, x]))
    expect(by.d1).toMatchObject({ href: '/alarm/7', action: 'Buka alarm' })
    expect(by.d2).toMatchObject({ href: '/perangkat/d2', action: 'Buka detail' })
    expect(by.n1.href).toBe('/alarm/11')
    expect(by.l1.href).toBe('/perangkat/l1')
  })
  it('id dengan karakter khusus di-encode; nama gedung dipakai, bukan id', () => {
    const l = attentionList(B, [dev('a/b c', 'a')], { live: { 'a/b c': down } })
    expect(l[0]).toMatchObject({ href: '/perangkat/a%2Fb%20c', building: 'LTT' })
  })
  it('kosong bila semua sehat', () => {
    expect(attentionList(B, devs, { live: { d1: up, d2: up } })).toEqual([])
  })
})

describe('kalimat status', () => {
  it('persentase dan kalimat', () => {
    expect(onlinePct(248, 250)).toBe(99.2)
    expect(onlinePct(0, 0)).toBeNull()
    expect(statusSentence({ up: 248, down: 2, monitored: 250, total: 250 }, 5)).toBe('2 mati · 99,2% normal')
    expect(statusSentence({ up: 10, down: 0, monitored: 10, total: 10 }, 3)).toBe('Tidak ada yang mati · 3 peringatan')
    expect(statusSentence({ up: 10, down: 0, monitored: 10, total: 10 }, 0)).toBe('Semua normal · 100% merespons')
    expect(statusSentence({ up: 0, down: 0, monitored: 0, total: 4 }, 0)).toBe('Belum ada perangkat yang dipantau')
    expect(statusSentence({ up: 0, down: 0, monitored: 0, total: 0 }, 0)).toBe('Belum ada perangkat di peta')
  })
})

describe('countsText', () => {
  it('kosong, belum dipantau, dan rincian mati / perlu dicek', () => {
    expect(countsText({ total: 0, monitored: 0, down: 0, issues: 0 })).toBe('Belum ada perangkat')
    expect(countsText({ total: 3, monitored: 0, down: 0, issues: 0 })).toBe('3 perangkat, belum dipantau')
    expect(countsText({ total: 8, monitored: 8, down: 1, issues: 3 })).toBe('8 perangkat, 1 mati, 2 perlu dicek')
    expect(countsText({ total: 8, monitored: 8, down: 0, issues: 0 })).toBe('8 perangkat')
  })
})
