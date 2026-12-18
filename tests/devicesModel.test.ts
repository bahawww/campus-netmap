// Model halaman Perangkat: Terputus, pengelompokan, halaman, hitungan chip, validasi form tambah/ubah.
import { buildRows, countByStatus, cutNote, matchStatus, median, paginate, shortFloor, sortRows, typeSummary, validateDraft, type DeviceDraft, type DeviceRow } from '../src/screens/devicesModel'
import type { Data } from '../src/dataStore'
import type { DeviceProps } from '../src/types'

const dev = (id: string, type: DeviceProps['type'], x: number): Data['devices']['features'][number] => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [110 + x * 0.0001, -7] },
  properties: { id, name: id.toUpperCase(), type, building: 'b', level: 1, ip: `10.0.0.${x + 1}`, status: 'up', room: '' } as DeviceProps,
})

const data = {
  buildings: [{ id: 'b', name: 'LTB', floors: [{ level: 1, name: 'Lantai 1' }] }],
  devices: { type: 'FeatureCollection', features: [dev('r1', 'router', 0), dev('s1', 'switch', 1), dev('a1', 'ap', 2), dev('a2', 'ap', 3), dev('s2', 'switch', 4)] },
  links: [
    { id: 'l1', a: 'r1', b: 's1', kind: 'utp' },
    { id: 'l2', a: 's1', b: 'a1', kind: 'utp' },
    { id: 'l3', a: 's1', b: 'a2', kind: 'utp' },
    { id: 'l4', a: 'r1', b: 's2', kind: 'utp' },
  ],
  rooms: { type: 'FeatureCollection', features: [] },
} as unknown as Pick<Data, 'buildings' | 'devices' | 'links' | 'rooms'>

const rowsWith = (down: string[], warn: string[] = []) =>
  buildRows({
    data,
    live: {},
    st: (p) => (down.includes(p.id) ? 'down' : 'up'),
    metrics: new Map(warn.map((id) => [id, { latencyMs: 180, lossPct: 0, score: 0.95 }])),
    maint: new Set(),
    isWarn: (s) => (s ?? 0) >= 0.8,
    ports: new Map(),
  })

describe('devicesModel', () => {
  it('AP di bawah switch mati jadi Terputus, bukan Mati; switch mencatat berapa yang ikut terputus', () => {
    const rows = rowsWith(['s1', 'a1', 'a2'])
    const by = Object.fromEntries(rows.map((r) => [r.id, r]))
    expect(by.s1!.tone).toBe('down')
    expect(by.s1!.cutCount).toBe(2)
    expect(by.s1!.cutAp).toBe(true)
    expect(by.a1!.tone).toBe('cut')
    expect(by.a1!.parentName).toBe('S1')
    const c = countByStatus(rows)
    expect(c.down).toBe(1)
    expect(c.cut).toBe(2)
    expect(c.all).toBe(5)
    expect(matchStatus(by.a1!, 'down')).toBe(false)
    expect(matchStatus(by.a1!, 'cut')).toBe(true)
  })

  it('yang bermasalah selalu di atas: Mati, Peringatan, lalu Terputus, lalu Normal; urutan berlaku di dalam grup', () => {
    const rows = rowsWith(['s1', 'a1', 'a2'], ['s2'])
    const sorted = sortRows(rows, 'name', 'desc')
    expect(sorted.map((r) => r.id)).toEqual(['s1', 's2', 'a2', 'a1', 'r1'])
    const pg = paginate(sorted, 1, 3)
    expect(pg.pages).toBe(2)
    expect(pg.sections.map((s) => [s.key, s.total, s.rows.length])).toEqual([['attention', 2, 2], ['cut', 2, 1]])
    const p2 = paginate(sorted, 9, 3) // halaman di luar batas dipotong ke halaman terakhir
    expect(p2.page).toBe(2)
    expect([p2.from, p2.to]).toEqual([4, 5])
  })

  it('keterangan grup Terputus menyebut induk yang mati, lantai ringkas, median', () => {
    const r = (type: string, parentName?: string) => ({ tone: 'cut' as const, type, parentName })
    expect(cutNote([r('ap', 'Switch 3'), r('ap', 'Switch 1'), r('ap', 'Switch 3')])).toBe('AP di bawah Switch 1 dan Switch 3 yang mati')
    expect(cutNote([r('ap', 'Switch 1'), r('switch', 'Router 1')])).toBe('Perangkat di bawah Router 1 dan Switch 1 yang mati')
    expect(cutNote([r('ap', 'A'), r('ap', 'B'), r('ap', 'C')])).toBe('AP di bawah A, B dan C yang mati')
    expect(cutNote([{ tone: 'up', type: 'ap' }])).toBe('')
    expect(shortFloor('Lantai 2')).toBe('Lt 2')
    expect(median([5, 1, 3])).toBe(3)
    expect(median([1, 2, 3, 4])).toBe(2.5)
    expect(median([])).toBeNull()
  })

  it('ringkasan jenis untuk subjudul', () => {
    expect(typeSummary(rowsWith([]) as DeviceRow[])).toBe('1 router, 2 switch, 2 AP')
  })

  it('validasi form: nama dan IP wajib, IP unik menyebut pemakainya, MAC opsional', () => {
    const peers = data.devices.features.map((f) => f.properties)
    const base: DeviceDraft = { name: 'Switch 9', type: 'switch', model: '', ip: '10.0.0.9', mac: '', building: 'b', level: 1, room: '' }
    expect(validateDraft(base, peers, null, () => 'LTB')).toEqual({})
    expect(validateDraft({ ...base, name: ' ', ip: '' }, peers, null, () => 'LTB')).toMatchObject({ name: expect.any(String), ip: expect.any(String) })
    expect(validateDraft({ ...base, ip: '10.0.0.2' }, peers, null, () => 'LTB').ip).toBe('Dipakai S1 (LTB).')
    expect(validateDraft({ ...base, ip: '10.0.0.2' }, peers, 's1', () => 'LTB').ip).toBeUndefined()
    expect(validateDraft({ ...base, ip: '10.0.0.300' }, peers, null, () => 'LTB').ip).toMatch(/Format IP/)
    expect(validateDraft({ ...base, mac: 'xx' }, peers, null, () => 'LTB').mac).toMatch(/MAC/)
    expect(validateDraft({ ...base, name: 's2' }, peers, null, () => 'LTB').name).toMatch(/sudah dipakai/)
  })
})
