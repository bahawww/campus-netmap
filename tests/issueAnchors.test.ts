import { describe, expect, it } from 'vitest'
import { issueAnchor, issueRadius, issuesToGeoJSON, useIssues, type Issue } from '../src/checks'
import { close, halfwayAlong, rectRing, type Pt } from '../src/geo'
import type { Data } from '../src/dataStore'

const makeData = (): Data => ({
  buildings: [
    {
      id: 'b1',
      name: 'Gedung A',
      center: [110.434, -7.052],
      outline: rectRing([110.43, -7.055], [110.438, -7.049]),
      zoom: 19,
      floors: [
        { level: 0, name: 'Lantai 1' },
        { level: 1, name: 'Lantai 2', outline: rectRing([110.431, -7.054], [110.435, -7.05]) },
      ],
    },
    {
      id: 'b2',
      name: 'Gedung B',
      center: [110.45, -7.06],
      outline: rectRing([110.448, -7.062], [110.452, -7.058]),
      zoom: 19,
      floors: [{ level: 0, name: 'Lantai 1' }],
    },
  ],
  rooms: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'R101' },
        geometry: { type: 'Polygon', coordinates: [close(rectRing([110.431, -7.053], [110.433, -7.051]))] },
      },
      {
        type: 'Feature',
        properties: { id: 'r-empty', building: 'b1', level: 0, kind: 'room', name: '' },
        geometry: { type: 'Polygon', coordinates: [[]] },
      },
    ],
  },
  devices: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { id: 'd1', building: 'b1', level: 0, name: 'SW1', type: 'switch', ip: '10.0.0.1', status: 'up', room: 'r1' },
        geometry: { type: 'Point', coordinates: [110.432, -7.052] },
      },
      {
        type: 'Feature',
        properties: { id: 'd2', building: 'b1', level: 0, name: 'AP1', type: 'ap', ip: '10.0.0.1', status: 'up', room: 'r1' },
        geometry: { type: 'Point', coordinates: [110.434, -7.05] },
      },
    ],
  },
  links: [
    { id: 'l1', a: 'd1', b: 'd2', kind: 'utp', route: 'straight' },
    { id: 'l2', a: 'd1', b: 'd2', kind: 'utp', via: [[110.436, -7.052]] },
    { id: 'l-broken', a: 'd1', b: 'missing-dev', kind: 'utp' },
  ],
  doors: { type: 'FeatureCollection', features: [] },
})

const closePt = (got: Pt | null, want: Pt) => {
  expect(got).not.toBeNull()
  expect(got![0]).toBeCloseTo(want[0], 7)
  expect(got![1]).toBeCloseTo(want[1], 7)
}

describe('issueAnchor', () => {
  it('mengembalikan koordinat perangkat untuk isu perangkat (tunggal maupun ganda)', () => {
    const d = makeData()
    const single: Issue = { key: 'noip-d1', sev: 'warn', text: 'SW1 belum punya IP', bid: 'b1', level: 0, ids: ['d1'] }
    const dup: Issue = { key: 'dup-10.0.0.1', sev: 'err', text: 'IP ganda', bid: 'b1', level: 0, ids: ['d1', 'd2'] }
    closePt(issueAnchor(single, d), [110.432, -7.052])
    closePt(issueAnchor(dup, d), [110.432, -7.052])
  })

  it('mengembalikan titik tengah ruangan untuk isu ruangan', () => {
    const d = makeData()
    const iss: Issue = { key: 'nm-r1', sev: 'warn', text: 'Ruangan tanpa nama', bid: 'b1', level: 0, ids: ['r1'] }
    closePt(issueAnchor(iss, d), [110.432, -7.052])
  })

  it('mengembalikan titik tengah jalur untuk isu kabel (lurus dan berbelok)', () => {
    const d = makeData()
    const straight: Issue = { key: 'utp-l1', sev: 'err', text: 'Kabel panjang', bid: 'b1', level: 0, ids: ['l1'] }
    const bent: Issue = { key: 'utp-l2', sev: 'warn', text: 'Kabel berbelok', bid: 'b1', level: 0, ids: ['l2'] }
    closePt(issueAnchor(straight, d), [110.433, -7.051])
    // jalur a(110.432,-7.052) -> via(110.436,-7.052) -> b(110.434,-7.050): ruas 1 = 0.004, ruas 2 = 0.00283; separuh = 0.00341 jatuh di ruas 1
    closePt(issueAnchor(bent, d), [110.4354142, -7.052])
  })

  it('mengembalikan titik tengah floorShape/outline lantai untuk isu bentuk lantai (ids kosong)', () => {
    const d = makeData()
    const customFloor: Issue = { key: 'fo-b1-1', sev: 'err', text: 'Bentuk lantai keluar', bid: 'b1', level: 1, ids: [] }
    const fallbackFloor: Issue = { key: 'fo-b1-0', sev: 'err', text: 'Bentuk lantai', bid: 'b1', level: 0, ids: [] }
    closePt(issueAnchor(customFloor, d), [110.433, -7.052])
    closePt(issueAnchor(fallbackFloor, d), [110.434, -7.052])
  })

  it('mengembalikan null bila titik jangkar tidak dapat dihitung', () => {
    const d = makeData()
    expect(issueAnchor({ key: 'x1', sev: 'err', text: 'hilang', bid: 'b1', level: 0, ids: ['tidak-ada'] }, d)).toBeNull()
    expect(issueAnchor({ key: 'utp-l-broken', sev: 'err', text: 'ujung hilang', bid: 'b1', level: 0, ids: ['l-broken'] }, d)).toBeNull()
    expect(issueAnchor({ key: 'fo-missing-0', sev: 'err', text: 'gedung hilang', bid: 'missing-b', level: 0, ids: [] }, d)).toBeNull()
    expect(issueAnchor({ key: 'nm-r-empty', sev: 'warn', text: 'ring kosong', bid: 'b1', level: 0, ids: ['r-empty'] }, d)).toBeNull()
  })
})

describe('halfwayAlong', () => {
  it('menghitung titik separuh panjang polyline di ruas pertama maupun kedua', () => {
    closePt(halfwayAlong([[0, 0], [4, 0], [4, 2]]), [3, 0]) // total 6, separuh 3 jatuh di ruas 1
    closePt(halfwayAlong([[0, 0], [1, 0], [1, 5]]), [1, 2]) // total 6, separuh 3 jatuh di ruas 2
    closePt(halfwayAlong([[0, 0], [0, 0], [2, 0]]), [1, 0]) // ruas nol panjang dilewati
  })
})

describe('issuesToGeoJSON', () => {
  it('menyaring isu hanya untuk gedung dan lantai aktif dengan properti lengkap serta melewati yang null', () => {
    const d = makeData()
    const issues: Issue[] = [
      { key: 'noip-d1', sev: 'warn', text: 'SW1 belum punya IP', bid: 'b1', level: 0, ids: ['d1'] },
      { key: 'utp-l1', sev: 'err', text: 'Kabel panjang', bid: 'b1', level: 0, ids: ['l1'] },
      { key: 'utp-l-broken', sev: 'err', text: 'Ujung hilang', bid: 'b1', level: 0, ids: ['l-broken'] },
      { key: 'fo-b1-1', sev: 'err', text: 'Lantai lain', bid: 'b1', level: 1, ids: [] },
      { key: 'fo-b2-0', sev: 'err', text: 'Gedung lain', bid: 'b2', level: 0, ids: [] },
    ]
    const fc = issuesToGeoJSON(issues, d, 'b1', 0)
    expect(fc.type).toBe('FeatureCollection')
    expect(fc.features).toHaveLength(2)
    expect(fc.features[0]).toEqual({
      type: 'Feature',
      properties: { id: 'noip-d1', ids: ['d1'], severity: 'warn', bid: 'b1', level: 0 },
      geometry: { type: 'Point', coordinates: [110.432, -7.052] },
    })
    expect(fc.features[1].properties).toEqual({
      id: 'utp-l1',
      ids: ['l1'],
      severity: 'err',
      bid: 'b1',
      level: 0,
    })
    expect(fc.features[1].geometry.coordinates[0]).toBeCloseTo(110.433, 7)
    expect(fc.features[1].geometry.coordinates[1]).toBeCloseTo(-7.051, 7)
  })
})

describe('useIssues store', () => {
  it('menyimpan dan memperbarui daftar isu bersama', () => {
    const sample: Issue[] = [{ key: 'k1', sev: 'err', text: 'Galat', bid: 'b1', level: 0, ids: ['d1'] }]
    useIssues.getState().setIssues(sample)
    expect(useIssues.getState().issues).toEqual(sample)
    useIssues.getState().setIssues([])
    expect(useIssues.getState().issues).toEqual([])
  })
})

describe('issueRadius', () => {
  it('error lebih besar dari peringatan, dan keduanya positif', () => {
    expect(issueRadius('err')).toBeGreaterThan(issueRadius('warn'))
    expect(issueRadius('warn')).toBeGreaterThan(0)
  })
})
