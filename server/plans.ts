import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import type { ServerPlugin } from './host.ts'
import { audit } from './audit.ts'
import { can, reqUser } from './auth.ts'
import { dataDir } from './db.ts'

// Denah latar (gambar impor per lantai): POST /api/plans (isi = gambar PNG/JPEG mentah) → { id }; GET /api/plans/<id> = gambarnya.
// File di .netmap-data/plans/; yang tersimpan di dokumen bersama hanya id-nya. Isi dicek dari byte awal (bukan dari header), SVG tidak diterima.
const MAX = 15 * 1024 * 1024
const ID = /^[0-9a-f]{24}\.(png|jpg)$/

// Hapus berkas denah yatim di <data>/plans yang lebih tua dari minAgeMs dan tidak ada di referencedFiles.
export function gcUnusedPlans(referencedFiles: Set<string>, minAgeMs = 3_600_000): number {
  const dir = resolve(dataDir, 'plans')
  if (!existsSync(dir)) return 0
  const cutoff = Date.now() - minAgeMs
  let removed = 0
  for (const name of readdirSync(dir)) {
    if (!ID.test(name) || referencedFiles.has(name)) continue
    const full = resolve(dir, name)
    try {
      const st = statSync(full)
      if (!st.isFile() || st.mtimeMs > cutoff) continue
      unlinkSync(full)
      removed++
    } catch {
      // abaikan jika berkas sudah terhapus bersamaan
    }
  }
  return removed
}

export function plans(): ServerPlugin {
  return {
    name: 'netmap-plans',
    install(server) {
      const dir = resolve(dataDir, 'plans')
      mkdirSync(dir, { recursive: true })
      server.middlewares.use('/api/plans', (req, res) => {
        const url = (req.url ?? '/').split('?')[0]
        const json = (code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) }
        if (req.method === 'GET') {
          const id = url.slice(1)
          if (!ID.test(id)) return json(404, { error: 'tidak ada' })
          let buf: Buffer
          try { buf = readFileSync(resolve(dir, id)) } catch { return json(404, { error: 'tidak ada' }) }
          res.writeHead(200, { 'content-type': id.endsWith('.png') ? 'image/png' : 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' })
          return void res.end(buf)
        }
        if (req.method !== 'POST' || url !== '/') return json(405, { error: 'method' })
        if (!can(reqUser(req), 'editor')) return json(403, { error: 'Hanya editor' })
        const chunks: Buffer[] = []
        let size = 0
        req.on('data', (c: Buffer) => { size += c.length; if (size > MAX) { json(413, { error: 'terlalu besar' }); req.destroy() } else chunks.push(c) })
        req.on('end', () => {
          if (size > MAX) return
          const buf = Buffer.concat(chunks)
          const ext = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'png' : buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? 'jpg' : ''
          if (!ext) return json(415, { error: 'bukan PNG/JPEG' })
          const id = `${randomBytes(12).toString('hex')}.${ext}`
          writeFileSync(resolve(dir, id), buf)
          audit(req, 'denah.unggah', id)
          json(200, { id })
        })
      })
    },
  }
}
