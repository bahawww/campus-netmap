import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { checkEntity } from '../server/validate.ts'
import { fitServer, LIMITS } from '../src/serverFit'

// Batas di src/serverFit.ts harus sama dengan validator server: nilai tepat di batas lolos, lewat batas ditolak,
// dan nilai lewat batas setelah fitServer lolos lagi. Kalau validator berubah, uji ini memberi tahu.
const P: [number, number] = [110.43, -7.05]
const ring = [[110.43, -7.05], [110.4301, -7.05], [110.4301, -7.0499], [110.43, -7.0499], [110.43, -7.05]]
function doc() {
  const d = new Y.Doc()
  d.getMap('buildings').set('b1', { id: 'b1', name: 'G', center: P, outline: ring.slice(0, 4), zoom: 19, floors: [{ level: 0, name: 'L1' }] })
  d.getMap('rooms').set('r1', { type: 'Feature', properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'R' }, geometry: { type: 'Polygon', coordinates: [ring] } })
  d.getMap('devices').set('d1', { type: 'Feature', properties: { id: 'd1', building: 'b1', level: 0, type: 'switch', name: 'S', ip: '', status: 'up', room: 'R' }, geometry: { type: 'Point', coordinates: P } })
  d.getMap('devices').set('d2', { type: 'Feature', properties: { id: 'd2', building: 'b1', level: 0, type: 'switch', name: 'T', ip: '', status: 'up', room: 'R' }, geometry: { type: 'Point', coordinates: P } })
  return d
}
const base = {
  rooms: () => ({ type: 'Feature', properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'R' }, geometry: { type: 'Polygon', coordinates: [ring] } }),
  devices: () => ({ type: 'Feature', properties: { id: 'd1', building: 'b1', level: 0, type: 'switch', name: 'S', ip: '', status: 'up', room: 'R' }, geometry: { type: 'Point', coordinates: P } }),
  doors: () => ({ type: 'Feature', properties: { id: 'o1', building: 'b1', level: 0, room: 'r1', width: 1 }, geometry: { type: 'LineString', coordinates: [P, [P[0] + 1e-5, P[1]]] } }),
  links: () => ({ id: 'l1', a: 'd1', b: 'd2', kind: 'utp' }),
  buildings: () => ({ id: 'b1', name: 'G', center: P, outline: ring.slice(0, 4), zoom: 19, floors: [{ level: 0, name: 'L1' }] }),
  views: () => ({ id: 'v1', name: 'V', bid: 'b1', level: 0, is3d: false, mode: 'terurai', explode: 1, showCoverage: false, showLinks: false, traceSel: null, center: P, zoom: 19, pitch: 0, bearing: 0 }),
}
const LABEL = { rooms: 'ruangan', devices: 'perangkat', doors: 'pintu', links: 'kabel', buildings: 'gedung', views: 'tampilan' } as const
type K = keyof typeof base
const withField = (kind: K | 'floors', field: string, v: unknown) => {
  if (kind === 'floors') { const b = base.buildings(); return { kind: 'buildings' as const, x: { ...b, floors: [{ ...b.floors[0], [field]: v }] } } }
  const x = base[kind]() as Record<string, unknown>
  return { kind, x: 'properties' in x ? { ...x, properties: { ...(x.properties as object), [field]: v } } : { ...x, [field]: v } }
}
const key = (kind: K, x: Record<string, unknown>) => String(('properties' in x ? (x.properties as { id: string }).id : x.id))
const ok = (kind: K, x: Record<string, unknown>) => checkEntity(doc() as never, kind, key(kind, x), x as never, undefined)

describe('batas editor = batas validator server', () => {
  for (const [kind, rules] of Object.entries(LIMITS) as [K | 'floors', Record<string, unknown>][]) {
    for (const field of Object.keys(rules)) {
      it(`${kind}.${field}`, () => {
        const isText = typeof (withField(kind, field, 'x').x) === 'object' && ['name', 'code', 'use', 'ip', 'room', 'model', 'mac', 'notes', 'librenms', 'rack', 'portA', 'portB', 'label'].includes(field)
        const probe = isText ? Array.from({ length: 6000 }, (_, i) => 'a'.repeat(i + 1)).find((s) => { const { kind: k, x } = withField(kind, field, s); return ok(k, x) !== null }) : undefined
        if (isText) {
          expect(probe, 'validator punya batas panjang').toBeDefined()
          const max = probe!.length - 1
          const { kind: k, x } = withField(kind, field, probe)
          const fitted = fitServer(kind === 'floors' ? 'gedung' : LABEL[kind as K], x)
          expect(ok(k, fitted as never), 'setelah fitServer lolos').toBeNull()
          const got = kind === 'floors' ? (fitted as { floors: Record<string, string>[] }).floors[0][field] : ((fitted as { properties?: Record<string, string> }).properties ?? (fitted as Record<string, string>))[field]
          expect(got.length, 'dipotong tepat di batas server').toBe(max)
        } else {
          for (const v of [-1e9, -1, 0, 0.5, 1.5, 7, 52.4, 233, 234, 1e9]) {
            const { kind: k, x } = withField(kind, field, v)
            const fitted = fitServer(kind === 'floors' ? 'gedung' : LABEL[kind as K], x)
            expect(ok(k, fitted as never), `${field}=${v} setelah fitServer`).toBeNull()
            if (ok(k, x) === null) expect(fitted, `${field}=${v} sudah sah, tidak diubah`).toBe(x)
          }
        }
      })
    }
  }
})
