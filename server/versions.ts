import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ServerPlugin } from './host.ts'
import { dataDir, db, meta, tx } from './db.ts'
import { capture, counts, doc, replaceAll, type MapData } from './doc.ts'
import { KINDS, RESTORE, idOf } from './kinds.ts'
import { checkEntity } from './validate.ts'
import type { Doc } from 'yjs'
import { can, reqUser } from './auth.ts'
import { audit } from './audit.ts'
import { idempotent } from './idem.ts'

// Versi data: snapshot otomatis (tiap ada perubahan, paling sering 1 per 5 menit) + simpan manual + kembalikan.
// Disimpan di tabel versions (JSON terkompresi gzip); maksimum 100 snapshot otomatis.
const AUTO_EVERY = 5 * 60_000
const MAX_AUTO = 100
const MAX_SNAPSHOT_BYTES = 10 * 1024 * 1024 // batas ukuran respons snapshot (10 MiB)
const VERSION_ID_RE = /^\d{1,20}$/

interface Row { id: string; t: number; label: string; auto: number; counts: string }
interface DataRow { id: string; t: number; label: string; auto: number; data: Uint8Array }

export function saveVersion(label: string, auto: boolean, data: MapData = capture()) {
  let t = Date.now()
  while (db.prepare('SELECT 1 FROM versions WHERE id = ?').get(String(t))) t++ // dua simpan dalam milidetik yang sama
  const id = String(t)
  tx(() => {
    db.prepare('INSERT INTO versions (id, t, label, auto, counts, data) VALUES (?, ?, ?, ?, ?, ?)').run(id, t, label, auto ? 1 : 0, JSON.stringify(counts(data)), gzipSync(JSON.stringify(data)))
    db.prepare('DELETE FROM versions WHERE auto = 1 AND id NOT IN (SELECT id FROM versions WHERE auto = 1 ORDER BY t DESC LIMIT ?)').run(MAX_AUTO)
  })
  return id
}
// Batas dekompresi snapshot saat restore (audit S6): cukup lega untuk peta besar, tetapi menahan bom gzip
const MAX_RESTORE_BYTES = 64 * 1024 * 1024
export const readVersion = (id: string): MapData | null => {
  const r = db.prepare('SELECT data FROM versions WHERE id = ?').get(id) as { data: Uint8Array } | undefined
  return r ? JSON.parse(gunzipSync(r.data, { maxOutputLength: MAX_RESTORE_BYTES }).toString('utf8')) as MapData : null
}

// Periksa snapshot dengan validator server sebelum ditulis ke dokumen live (audit S6). Relasi dicek terhadap isi snapshot itu sendiri.
// Tiap entitas dianggap sudah ada sebelumnya (old = dirinya), jadi data lama yang dulu sah (mis. level lantai belum 0..n-1) tetap bisa dikembalikan,
// sedangkan bentuk rusak, kunci ganda, atau rujukan ke entitas yang tidak ada ditolak.
export function checkSnapshot(s: unknown): string[] {
  if (typeof s !== 'object' || s === null || Array.isArray(s)) return ['snapshot bukan objek']
  const d = s as Record<string, unknown>, bad: string[] = []
  const tmp = new (doc.constructor as new () => Doc)() // instance Yjs yang sama dengan dokumen live (hindari impor Yjs ganda)
  for (const k of KINDS) {
    if (d[k] !== undefined && !Array.isArray(d[k])) { bad.push(`${k}: bukan daftar`); continue }
    const m = tmp.getMap(k)
    for (const v of (d[k] as unknown[] | undefined) ?? []) {
      const key = typeof v === 'object' && v !== null ? idOf(k, v) : ''
      if (!key || key === 'undefined' || key === 'null') bad.push(`${k}: entitas tanpa id atau bukan objek`)
      else if (m.has(key)) bad.push(`${k} ${key}: id ganda`)
      else m.set(key, v)
    }
  }
  for (const k of KINDS) tmp.getMap(k).forEach((v, key) => { const why = checkEntity(tmp, k, key, v as never, v as never); if (why) bad.push(`${k} ${key}: ${why}`) })
  tmp.destroy()
  return bad
}

// Sekali saja: pindahkan snapshot lama (.netmap-data/versions/*.json) ke database. Berkas lama dibiarkan.
function importLegacy(log: (s: string) => void) {
  const dir = resolve(dataDir, 'versions')
  if (meta.get('legacy_versions') || !existsSync(dir)) return
  let n = 0
  tx(() => {
    for (const f of readdirSync(dir).filter((x) => /^\d+\.json$/.test(x))) {
      try {
        const s = JSON.parse(readFileSync(resolve(dir, f), 'utf8')) as { id: string; t: number; label: string; auto: boolean; data: MapData }
        db.prepare('INSERT OR IGNORE INTO versions (id, t, label, auto, counts, data) VALUES (?, ?, ?, ?, ?, ?)').run(String(s.id), s.t, s.label, s.auto ? 1 : 0, JSON.stringify(counts(s.data)), gzipSync(JSON.stringify(s.data)))
        n++
      } catch { /* berkas rusak dilewati */ }
    }
    meta.set('legacy_versions', String(Date.now()))
  })
  log(`netmap: ${n} versi lama diimpor dari ${dir}`)
}

// Badan > 10KB: selesai dengan null (dijawab 413), tidak menggantung
const body = (req: IncomingMessage) => new Promise<Record<string, unknown> | null>((done) => {
  let b = ''
  req.on('data', (c) => { if (b.length <= 10_000) b += c; if (b.length > 10_000) { b = ''; done(null) } })
  req.on('end', () => { try { done(JSON.parse(b || '{}')) } catch { done({}) } })
  req.on('close', () => done({}))
})
const json = (res: ServerResponse, code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) }

export function versions(): ServerPlugin {
  return {
    name: 'netmap-versions',
    install(server) {
      importLegacy((s) => server.config.logger.info(s))
      let last = '', timer: ReturnType<typeof setTimeout> | undefined, lastAt = 0
      const snap = () => {
        if (!doc.getMap('buildings').size) return
        const wait = lastAt + AUTO_EVERY - Date.now()
        if (wait > 0) { timer = setTimeout(snap, wait); return } // masih dalam jendela: jadwalkan ulang, jangan buang suntingan terakhir
        const data = capture(), sig = JSON.stringify(data)
        if (sig === last) return
        last = sig; lastAt = Date.now(); saveVersion('Otomatis', true, data)
      }
      doc.on('update', () => { clearTimeout(timer); timer = setTimeout(snap, 20_000) })
      server.httpServer?.on('close', () => clearTimeout(timer))

      server.middlewares.use('/api/versions', async (req, res) => {
        const url = (req.url ?? '/').split('?')[0]
        const user = reqUser(req)
        if (!can(user, 'viewer')) return json(res, 401, { error: 'auth' })
        if (req.method === 'GET' && url === '/') {
          const rows = db.prepare('SELECT id, t, label, auto, counts FROM versions ORDER BY t DESC LIMIT 150').all() as unknown as Row[]
          return json(res, 200, rows.map((r) => ({ id: r.id, t: r.t, label: r.label, auto: !!r.auto, counts: JSON.parse(r.counts) })))
        }
        if (req.method === 'GET' && url.endsWith('/data')) {
          const id = url.slice(1, -'/data'.length)
          if (!VERSION_ID_RE.test(id)) return json(res, 400, { error: 'id tidak valid' })
          const row = db.prepare('SELECT id, t, label, auto, data FROM versions WHERE id = ?').get(id) as DataRow | undefined
          if (!row) return json(res, 404, { error: 'tidak ada' })
          let text = ''
          try {
            text = gunzipSync(row.data, { maxOutputLength: MAX_SNAPSHOT_BYTES }).toString('utf8')
          } catch (e) {
            if ((e as { code?: string })?.code === 'ERR_BUFFER_TOO_LARGE') return json(res, 413, { error: 'terlalu besar' })
            return json(res, 500, { error: 'snapshot rusak' })
          }
          let parsed: MapData
          try { parsed = JSON.parse(text) as MapData } catch { return json(res, 500, { error: 'snapshot rusak' }) }
          const payload = JSON.stringify({ id: row.id, t: row.t, label: row.label, auto: !!row.auto, data: parsed })
          if (Buffer.byteLength(payload, 'utf8') > MAX_SNAPSHOT_BYTES) return json(res, 413, { error: 'terlalu besar' })
          res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
          return void res.end(payload)
        }
        if (req.method !== 'POST') return json(res, 405, { error: 'method' })
        if (url === '/') {
          if (!can(user, 'editor')) return json(res, 403, { error: 'Hanya editor' })
          const b = await body(req)
          if (!b) return json(res, 413, { error: 'terlalu besar' })
          const label = String(b.label ?? 'Manual').slice(0, 80) || 'Manual'
          return idempotent(req, res, `versions${url}`, () => { const id = saveVersion(label, false); audit(user, 'versi.simpan', label, id); return [200, { id }] })
        }
        if (url === '/restore') {
          if (!can(user, 'admin')) return json(res, 403, { error: 'Hanya admin' })
          const b = await body(req)
          if (!b) return json(res, 413, { error: 'terlalu besar' })
          return idempotent(req, res, `versions${url}`, () => {
            let s: MapData | null
            try { s = typeof b.id === 'string' && VERSION_ID_RE.test(b.id) ? readVersion(b.id) : null } catch (e) {
              return (e as { code?: string })?.code === 'ERR_BUFFER_TOO_LARGE' ? [413, { error: 'Snapshot terlalu besar untuk dikembalikan' }] : [422, { error: 'Snapshot rusak, tidak bisa dikembalikan' }]
            }
            if (!s) return [404, { error: 'tidak ada' }]
            const bad = checkSnapshot(s)
            if (bad.length) return [422, { error: `Versi ini tidak bisa dikembalikan: ${bad.length} entitas tidak lolos validasi. Peta tidak diubah.`, problems: bad.slice(0, 20) }]
            saveVersion('Sebelum dikembalikan', false) // pengaman: kondisi sekarang disimpan dulu
            replaceAll(s, RESTORE)
            audit(user, 'versi.pulihkan', String(b.id))
            return [200, { ok: true }]
          })
        }
        json(res, 404, { error: 'url' })
      })
    },
  }
}
