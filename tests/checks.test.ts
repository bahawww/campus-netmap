import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { rectRing, type Pt } from '../src/geo'
import { applyIssueFix, DEAD_PCT_WARN, findIssues } from '../src/checks'
import type { Data } from '../src/dataStore'
import type { Building, DeviceProps, Link, RoomProps } from '../src/types'

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati agar store berjalan lokal di Y.Doc
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../src/dataStore')
const { maps, ydoc, provider } = await import('../src/collab')
const { default: CheckTab } = await import('../src/components/editor/CheckTab')

provider.synced = true
provider.disconnect()

const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const SMALL_OUT = rectRing([0, 0], [0.0001, 0.0001]) // ~11×11 m
const LARGE_OUT = rectRing([0, 0], [0.002, 0.002]) // ~222×222 m

const mkBuilding = (overrides: Partial<Building> = {}): Building => ({
  id: 'b1',
  name: 'Gedung A',
  center: [0.00005, 0.00005],
  outline: SMALL_OUT,
  zoom: 19,
  floors: [{ level: 0, name: 'Lantai 1' }],
  ...overrides,
})

const mkRoom = (id: string, level = 0, pts: Pt[] = rectRing([0.00001, 0.00001], [0.00009, 0.00009]), extra: Partial<RoomProps> = {}) => ({
  type: 'Feature' as const,
  geometry: { type: 'Polygon' as const, coordinates: ring(pts) },
  properties: { id, building: 'b1', level, kind: 'room' as const, name: `Ruang ${id}`, ...extra },
})

const mkDev = (id: string, pt: Pt, extra: Partial<DeviceProps> = {}) => ({
  type: 'Feature' as const,
  geometry: { type: 'Point' as const, coordinates: pt },
  properties: { id, building: 'b1', level: 0, type: 'router' as const, name: id, ip: '10.0.1.10', status: 'up' as const, room: 'Ruang r1', ...extra },
})

const mkData = (partial: Partial<Data> = {}): Data => ({
  buildings: [mkBuilding()],
  rooms: { type: 'FeatureCollection', features: [mkRoom('r1')] },
  devices: { type: 'FeatureCollection', features: [] },
  links: [],
  doors: { type: 'FeatureCollection', features: [] },
  ...partial,
})

describe('findIssues — aturan baru', () => {
  it('perangkat tanpa kabel dilaporkan sebagai saran terisolasi', () => {
    const d1 = mkDev('d1', [0.00005, 0.00005], { name: 'Router Utama', ip: '10.0.1.1' })
    const d2 = mkDev('d2', [0.00006, 0.00005], { name: 'AP Lobby', type: 'ap', ip: '10.0.1.2' })
    const d3 = mkDev('d3', [0.00007, 0.00005], { name: 'Server Cadangan', type: 'server', ip: '10.0.1.3' })
    const links: Link[] = [
      { id: 'l1', a: 'd1', b: 'd2', kind: 'utp' },
      // self-loop & ujung tak ada tidak dihitung tersambung (sama dengan classifyTopology)
      { id: 'l2', a: 'd3', b: 'd3', kind: 'utp' },
      { id: 'l3', a: 'd3', b: 'tidak-ada', kind: 'utp' },
    ]
    const issues = findIssues(mkData({ devices: { type: 'FeatureCollection', features: [d1, d2, d3] }, links }))
    const iso = issues.filter((x) => x.key.startsWith('iso-'))
    expect(iso).toHaveLength(1)
    expect(iso[0]).toMatchObject({ key: 'iso-d3', sev: 'warn', text: 'Server Cadangan belum tersambung kabel', bid: 'b1', level: 0, ids: ['d3'] })
    expect(iso[0].fix).toBeUndefined()
  })

  it('lantai tanpa ruangan dilaporkan sebagai saran', () => {
    const b = mkBuilding({ floors: [{ level: 0, name: 'Lantai 1' }, { level: 1, name: 'Lantai 2' }] })
    const issues = findIssues(mkData({ buildings: [b], rooms: { type: 'FeatureCollection', features: [mkRoom('r1', 0)] } }))
    const empty = issues.filter((x) => x.key.startsWith('empty-'))
    expect(empty).toHaveLength(1)
    expect(empty[0]).toMatchObject({ key: 'empty-b1-1', sev: 'warn', text: 'Lantai 2 belum punya ruangan', bid: 'b1', level: 1, ids: [] })
  })

  it('jangkauan WiFi buruk (> ambang) dilaporkan hanya untuk lantai ber-AP', () => {
    const bigB = mkBuilding({
      outline: LARGE_OUT,
      floors: [{ level: 0, name: 'Lantai 1' }, { level: 1, name: 'Lantai 2' }],
    })
    const bigRoom0 = mkRoom('r0', 0, rectRing([0.0001, 0.0001], [0.0019, 0.0019]))
    const bigRoom1 = mkRoom('r1', 1, rectRing([0.0001, 0.0001], [0.0019, 0.0019]))
    // Lantai 0: 1 AP dengan daya kecil di sudut gedung 222×222 m → deadPct sangat tinggi (> 30%)
    // Lantai 1: tidak ada AP → tidak boleh ada peringatan sinyal WiFi
    const weakAp = mkDev('ap1', [0.0002, 0.0002], { type: 'ap', level: 0, txPower: 5, ip: '10.0.1.10' })
    const issues = findIssues(mkData({
      buildings: [bigB],
      rooms: { type: 'FeatureCollection', features: [bigRoom0, bigRoom1] },
      devices: { type: 'FeatureCollection', features: [weakAp] },
    }))
    const cov = issues.filter((x) => x.key.startsWith('cov-'))
    expect(cov).toHaveLength(1)
    expect(cov[0]).toMatchObject({ key: 'cov-b1-0', sev: 'warn', bid: 'b1', level: 0, ids: [] })
    const pct = Number(cov[0].text.match(/(\d+)%/)?.[1])
    expect(pct).toBeGreaterThan(DEAD_PCT_WARN)

    // Gedung kecil (11×11 m) dengan AP di tengah → deadPct = 0%, tidak ada peringatan
    const strongAp = mkDev('ap2', [0.00005, 0.00005], { type: 'ap', level: 0, ip: '10.0.1.11' })
    const smallIssues = findIssues(mkData({ devices: { type: 'FeatureCollection', features: [strongAp] } }))
    expect(smallIssues.filter((x) => x.key.startsWith('cov-'))).toEqual([])
  })
})

describe('perbaikan otomatis IP dan CheckTab', () => {
  it('perangkat tanpa IP punya fix assign-ip yang mengisi freeIp lewat dataStore', async () => {
    const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => { m.clear(); items.forEach((i) => m.set(i.id, i.v)) }
    const d1 = mkDev('d1', [0.00004, 0.00005], { name: 'Router 1', ip: '10.0.1.10' })
    const d2 = mkDev('d2', [0.00006, 0.00005], { name: 'AP 1', type: 'ap', ip: '' })
    ydoc.transact(() => {
      put([{ id: 'b1', v: mkBuilding() }], maps.buildings as never)
      put([{ id: 'r1', v: mkRoom('r1') }], maps.rooms as never)
      put([d1, d2].map((v) => ({ id: v.properties.id, v })), maps.devices as never)
      put([{ id: 'l1', v: { id: 'l1', a: 'd1', b: 'd2', kind: 'utp' } }], maps.links as never)
      ;(maps.doors as never as Map<string, unknown>).clear()
    }, 'seed')
    await useDataStore.getState().load()

    const before = findIssues(useDataStore.getState().data!)
    const noIp = before.find((x) => x.key === 'noip-d2')
    expect(noIp?.fix).toEqual({ kind: 'assign-ip', deviceId: 'd2' })

    const st = useDataStore.getState()
    expect(applyIssueFix(noIp!.fix!, st.data!, st.updateDevice)).toBe(true)
    const updated = useDataStore.getState().data!.devices.features.find((f) => f.properties.id === 'd2')!
    expect(updated.properties.ip).toBe('10.0.1.11') // 10.0.1.10 sudah dipakai d1

    // Panggilan kedua idempoten: IP sudah terisi
    expect(applyIssueFix(noIp!.fix!, useDataStore.getState().data!, st.updateDevice)).toBe(false)
    expect(findIssues(useDataStore.getState().data!).some((x) => x.key === 'noip-d2')).toBe(false)
  })

  it('CheckTab menampilkan tombol Perbaiki hanya untuk masalah dengan fix', () => {
    const d1 = mkDev('d1', [0.00004, 0.00005], { name: 'AP Tanpa IP', type: 'ap', ip: '' })
    const data = mkData({ devices: { type: 'FeatureCollection', features: [d1] } })
    const issues = findIssues(data)
    // Ada 2 warn: noip-d1 (punya fix) dan iso-d1 (tanpa fix)
    expect(issues.filter((x) => x.fix)).toHaveLength(1)
    expect(issues.filter((x) => !x.fix).length).toBeGreaterThanOrEqual(1)

    const html = renderToStaticMarkup(createElement(CheckTab, { ctx: { data, issues, goTo: () => {} } as never }))
    const fixButtons = html.match(/>Perbaiki</g) ?? []
    expect(fixButtons).toHaveLength(1)
  })
})
