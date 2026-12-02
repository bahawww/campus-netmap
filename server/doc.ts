import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { db, tx } from './db.ts'
import { Y, getYDoc } from './y.ts'
import { KINDS, SERVER, idOf, type Kind } from './kinds.ts'
export { KINDS, SERVER, idOf, type Kind }

// Dokumen peta bersama (Yjs) yang tersimpan di SQLite: setiap update ditambahkan ke ydoc_updates, lalu dipadatkan berkala.
// public/data/* hanya dipakai sekali untuk mengisi database kosong; server tidak lagi menulis ke sana.
export type MapData = Record<Kind, unknown[]>

export const doc = getYDoc('netmap')

export const capture = (): MapData => Object.fromEntries(KINDS.map((k) => [k, [...doc.getMap(k).values()]])) as MapData
export const counts = (d: MapData) => Object.fromEntries(KINDS.map((k) => [k, (d[k] ?? []).length]))

// Ganti seluruh isi peta dalam satu transaksi (semua editor online ikut berubah). Hanya entitas yang beda yang ditulis.
export function replaceAll(d: MapData, origin: unknown = SERVER) {
  doc.transact(() => {
    for (const k of KINDS) {
      const m = doc.getMap(k)
      const keep = new Map((d[k] ?? []).map((v) => [idOf(k, v), v]))
      for (const key of [...m.keys()]) if (!keep.has(key)) m.delete(key)
      keep.forEach((v, key) => { if (JSON.stringify(m.get(key)) !== JSON.stringify(v)) m.set(key, v) })
    }
  }, origin)
}

// Baca berkas format public/data (building.json, *.geojson, links.json) menjadi MapData
export function readSeed(dir: string): MapData | null {
  const f = (n: string) => resolve(dir, n)
  if (!existsSync(f('building.json'))) return null
  const json = (n: string, fallback: unknown) => (existsSync(f(n)) ? JSON.parse(readFileSync(f(n), 'utf8')) : fallback)
  const b = json('building.json', [])
  const fc = (n: string) => (json(n, { features: [] }) as { features: unknown[] }).features
  return { buildings: Array.isArray(b) ? b : [b], rooms: fc('rooms.geojson'), devices: fc('devices.geojson'), links: json('links.json', []), doors: fc('doors.geojson'), pins: json('pins.json', []), views: json('views.json', []) }
}

const COMPACT_AT = 2000 // jumlah baris update sebelum dipadatkan jadi satu
let rows = 0
function compact() {
  const state = Y.encodeStateAsUpdate(doc)
  tx(() => { db.exec('DELETE FROM ydoc_updates'); db.prepare('INSERT INTO ydoc_updates (data) VALUES (?)').run(state) })
  rows = 1
}

// Muat dokumen dari database (sekali per proses). Database kosong: isi dari seedDir.
// readOnly: hanya memuat (tanpa seed, tanpa compact, tanpa menulis) — aman dipakai saat server lain masih jalan (cli export).
export function bindDoc(seedDir: string, log: (s: string) => void = console.log, readOnly = false) {
  const g = globalThis as { netmapBound?: boolean }
  if (g.netmapBound) return
  g.netmapBound = true
  const stored = (db.prepare('SELECT data FROM ydoc_updates ORDER BY id').all() as { data: Uint8Array }[]).map((r) => r.data)
  if (stored.length) Y.applyUpdate(doc, Y.mergeUpdates(stored), SERVER)
  else if (!readOnly) {
    const seed = readSeed(seedDir)
    if (seed) { replaceAll(seed); log(`netmap: database kosong, diisi dari ${seedDir} (${JSON.stringify(counts(seed))})`) }
  }
  if (readOnly) return
  compact()
  const ins = db.prepare('INSERT INTO ydoc_updates (data) VALUES (?)')
  doc.on('update', (u: Uint8Array) => { ins.run(u); if (++rows >= COMPACT_AT) compact() })
}
