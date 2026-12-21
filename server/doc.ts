import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { db, tx } from './db.ts'
import { Y, getYDoc } from './y.ts'
import { KINDS, RESTORE, SERVER, idOf, type Kind } from './kinds.ts'
export { KINDS, RESTORE, SERVER, idOf, type Kind }

// Dokumen peta bersama (Yjs) yang tersimpan di SQLite: setiap update ditambahkan ke ydoc_updates, lalu dipadatkan berkala.
// public/data/* hanya dipakai sekali untuk mengisi database kosong; server tidak lagi menulis ke sana.
export type MapData = Record<Kind, unknown[]> & {
  vlans?: unknown[]
  site?: Record<string, unknown>
}

export const doc = getYDoc('netmap')

const RESTORE_SEQ_KEY = '_restoreSeq'

export const maps = () => ({
  buildings: doc.getMap('buildings'),
  rooms: doc.getMap('rooms'),
  devices: doc.getMap('devices'),
  links: doc.getMap('links'),
  doors: doc.getMap('doors'),
  views: doc.getMap('views'),
  vlans: doc.getMap('vlans'),
  site: doc.getMap('site'),
})

function readSiteConfig(): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  doc.getMap('site').forEach((v, k) => {
    if (k !== RESTORE_SEQ_KEY) out[k] = v
  })
  return out
}

export const getRestoreSeq = (): number => {
  const v = Number(doc.getMap('site').get(RESTORE_SEQ_KEY) ?? 0)
  return Number.isFinite(v) && v > 0 ? v : 0
}

export const capture = (): MapData => ({
  ...(Object.fromEntries(KINDS.map((k) => [k, [...doc.getMap(k).values()]])) as Record<Kind, unknown[]>),
  vlans: [...doc.getMap('vlans').values()],
  site: readSiteConfig(),
})

let snapshotVersion = 0
let cachedSnapshot: Readonly<MapData> | null = null
doc.on('update', () => {
  snapshotVersion++
  cachedSnapshot = null
})

export const getSnapshotVersion = (): number => snapshotVersion

export function getCachedSnapshot(): Readonly<MapData> {
  if (cachedSnapshot === null) {
    const snap = capture()
    for (const k of KINDS) Object.freeze(snap[k])
    if (snap.vlans) Object.freeze(snap.vlans)
    if (snap.site) Object.freeze(snap.site)
    cachedSnapshot = Object.freeze(snap)
  }
  return cachedSnapshot
}

export const counts = (d: MapData) => ({
  ...Object.fromEntries(KINDS.map((k) => [k, (d[k] ?? []).length])),
  vlans: (d.vlans ?? []).length,
})

// Ganti seluruh isi peta dalam satu transaksi (semua editor online ikut berubah). Hanya entitas yang beda yang ditulis.
export function replaceAll(d: MapData, origin: unknown = SERVER) {
  doc.transact(() => {
    for (const k of KINDS) {
      const m = doc.getMap(k)
      const keep = new Map((d[k] ?? []).map((v) => [idOf(k, v), v]))
      for (const key of [...m.keys()]) if (!keep.has(key)) m.delete(key)
      keep.forEach((v, key) => { if (JSON.stringify(m.get(key)) !== JSON.stringify(v)) m.set(key, v) })
    }
    const vlansMap = doc.getMap('vlans')
    const keepVlans = new Map((d.vlans ?? []).map((v) => [String((v as { id?: string }).id), v]))
    for (const key of [...vlansMap.keys()]) if (!keepVlans.has(key)) vlansMap.delete(key)
    keepVlans.forEach((v, key) => { if (JSON.stringify(vlansMap.get(key)) !== JSON.stringify(v)) vlansMap.set(key, v) })

    const siteMap = doc.getMap('site')
    const nextSite = d.site && typeof d.site === 'object' && !Array.isArray(d.site) ? d.site : {}
    for (const key of [...siteMap.keys()]) {
      if (key === RESTORE_SEQ_KEY) continue
      if (!(key in nextSite)) siteMap.delete(key)
    }
    for (const [key, val] of Object.entries(nextSite)) {
      if (key === RESTORE_SEQ_KEY) continue
      if (JSON.stringify(siteMap.get(key)) !== JSON.stringify(val)) siteMap.set(key, val)
    }

    if (origin === RESTORE) {
      siteMap.set(RESTORE_SEQ_KEY, getRestoreSeq() + 1)
      doc.getArray('log').push([{ t: Date.now(), u: 'server', x: 'Pulihkan versi' }])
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
  return { buildings: Array.isArray(b) ? b : [b], rooms: fc('rooms.geojson'), devices: fc('devices.geojson'), links: json('links.json', []), doors: fc('doors.geojson'), views: json('views.json', []) }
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
