import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { belowRoomsOf, voidRingsOf, type LayerCat } from '../src/editorLayers'

// Regresi tahap 2: perbaikan lama yang belum punya uji (lihat docs/invariants.md, "Regresi dari perbaikan lama").
// Uji komponen (butuh DOM) ada di tests/render.test.tsx.

const read = (p: string) => readFileSync(p, 'utf8')
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.ts') ? [join(d, e.name)] : []))
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
// import/export ... from '...' (tanpa `import type`) dan import dinamis: hanya yang tetap ada saat dijalankan
const valueImports = (s: string) => [...code(s).matchAll(/(?:^|[;\n])\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1] ?? m[2])
const SERVER = walk('server')

describe('0d5ddb1 build: semua paket yang diimpor server ada di dependencies produksi', () => {
  const pkg = JSON.parse(read('package.json')) as { dependencies: Record<string, string>; devDependencies: Record<string, string> }
  const bare = new Set(SERVER.flatMap((f) => valueImports(read(f)).filter((s) => !s.startsWith('.') && !s.startsWith('node:')).map((s) => (s.startsWith('@') ? s.split('/').slice(0, 2).join('/') : s.split('/')[0]))))
  it('pemindai menemukan impor paket (graphology, ws, yjs) dan tidak kosong', () => {
    expect([...bare]).toEqual(expect.arrayContaining(['graphology', 'ws', 'yjs']))
  })
  it.each([...bare])('%s ada di dependencies (image produksi memakai npm ci --omit=dev)', (name) => {
    expect(pkg.dependencies, `${name} dipakai server/** tapi tidak di dependencies`).toHaveProperty(name)
  })
})

describe('d3f46c6 server: dari src hanya mengimpor tipe', () => {
  const fromSrc = SERVER.flatMap((f) => valueImports(read(f)).filter((s) => /(^|\/)src\//.test(s)).map((s) => `${relative('.', f)} -> ${s}`))
  it('tidak ada import nilai (non-`import type`) dari ../src di server/** (image produksi tidak menyalin src/)', () => {
    expect(fromSrc).toEqual([])
  })
  it('pemindai mengenali import nilai dan mengabaikan import type', () => {
    expect(valueImports("import { A } from '../../src/x.ts'\nimport type { B } from '../../src/y.ts'\nexport { C } from '../../src/z.ts'")).toEqual(['../../src/x.ts', '../../src/z.ts'])
    expect(valueImports("import { type D, E } from '../src/w.ts'")).toEqual(['../src/w.ts'])
  })
})

describe('9298569 server: keep-alive lebih lama dari proxy/klien umum', () => {
  const src = read('server/index.ts')
  const num = (name: string) => Number(/\b(\w+)\s*=\s*([\d_]+)/.exec(src.split('\n').find((l) => l.includes(name))!)![2].replace(/_/g, ''))
  it('keepAliveTimeout >= 65 dtk dan headersTimeout lebih besar darinya', () => {
    expect(num('keepAliveTimeout')).toBeGreaterThanOrEqual(65_000)
    expect(num('headersTimeout')).toBeGreaterThan(num('keepAliveTimeout'))
  })
})

describe('7b6d8bb editor: Void tersembunyi tidak melubangi lantai, bayangan lantai bawah ikut layer', () => {
  type R = { properties: { id: string; kind: string; building: string; level: number }; geometry: { coordinates: number[][][] } }
  const r = (id: string, kind: string, level: number, building = 'b1'): R => ({ properties: { id, kind, building, level }, geometry: { coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } })
  const none = () => false
  const hide = (...cats: LayerCat[]) => (c: LayerCat) => cats.includes(c)
  const rooms = [r('v1', 'void', 1), r('a', 'room', 0), r('c', 'corridor', 0), r('s', 'stair', 0), r('v0', 'void', 0), r('x', 'room', 0, 'b2'), r('up', 'room', 1)]

  it('cincin Void lantai ini dibalik (lubang), Void lantai/gedung lain tidak ikut', () => {
    expect(voidRingsOf(rooms, 'b1', 1, false)).toEqual([[[0, 0], [1, 1], [1, 0], [0, 0]]])
  })
  it('layer Void disembunyikan: tanpa lubang sama sekali', () => {
    expect(voidRingsOf(rooms, 'b1', 1, true)).toEqual([])
    expect(belowRoomsOf(rooms, 'b1', 1, hide('void'))).toEqual([])
  })
  it('bayangan lantai bawah: isi lantai bawah gedung ini tanpa Void; kategori tersembunyi ikut hilang', () => {
    expect(belowRoomsOf(rooms, 'b1', 1, none).map((f) => f.properties.id)).toEqual(['a', 'c', 's'])
    expect(belowRoomsOf(rooms, 'b1', 1, hide('stair', 'corridor')).map((f) => f.properties.id)).toEqual(['a'])
  })
  it('lantai tanpa Void tidak punya bayangan', () => {
    expect(belowRoomsOf(rooms, 'b2', 1, none)).toEqual([])
  })
  it('properti: Void tersembunyi selalu kosong; ada Void, hasil tak pernah memuat Void atau kategori tersembunyi', () => {
    const kind = fc.constantFrom('room', 'corridor', 'stair', 'void')
    const rs = fc.array(fc.record({ id: fc.string(), kind, level: fc.integer({ min: 0, max: 2 }) }), { maxLength: 12 })
    const hidden = fc.subarray(['room', 'corridor', 'stair', 'void'] as LayerCat[])
    fc.assert(fc.property(rs, fc.integer({ min: 0, max: 2 }), hidden, (list, lv, h) => {
      const all = list.map((x) => r(x.id, x.kind, x.level))
      const hid = hide(...h)
      const below = belowRoomsOf(all, 'b1', lv, hid)
      if (h.includes('void')) { expect(below).toEqual([]); expect(voidRingsOf(all, 'b1', lv, true)).toEqual([]) }
      for (const f of below) { expect(f.properties.level).toBe(lv - 1); expect(f.properties.kind).not.toBe('void'); expect(h).not.toContain(f.properties.kind) }
    }), { numRuns: 200 })
  })
})
