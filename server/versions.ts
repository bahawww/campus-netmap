import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getYDoc } from 'y-websocket/bin/utils'
import type { Plugin } from 'vite'

// Versi data: snapshot otomatis (tiap ada perubahan, paling sering 1 per 5 menit) + simpan manual + kembalikan.
// File di .netmap-data/versions/<waktu>.json; maksimum 100 snapshot otomatis disimpan.
const KINDS = ['buildings', 'rooms', 'devices', 'links', 'doors'] as const
const AUTO_EVERY = 5 * 60_000
const MAX_AUTO = 100

interface Snap { id: string; t: number; label: string; auto: boolean; data: Record<(typeof KINDS)[number], unknown[]> }

export function versions(): Plugin {
  return {
    name: 'netmap-versions',
    configureServer(server) {
      const dir = resolve(server.config.root, '.netmap-data', 'versions')
      mkdirSync(dir, { recursive: true })
      const doc = getYDoc('netmap')
      const capture = () => Object.fromEntries(KINDS.map((k) => [k, [...doc.getMap(k).values()]])) as Snap['data']
      const read = (id: string): Snap | null => { try { return JSON.parse(readFileSync(resolve(dir, `${id}.json`), 'utf8')) as Snap } catch { return null } }
      const list = () => readdirSync(dir).filter((f) => f.endsWith('.json')).sort().reverse()
      const counts = (s: Snap) => Object.fromEntries(KINDS.map((k) => [k, s.data[k].length]))
      const save = (label: string, auto: boolean) => {
        const t = Date.now(), id = `${t}`
        writeFileSync(resolve(dir, `${id}.json`), JSON.stringify({ id, t, label, auto, data: capture() } satisfies Snap))
        const autos = list().map((f) => f.replace('.json', '')).filter((i) => read(i)?.auto)
        autos.slice(MAX_AUTO).forEach((i) => unlinkSync(resolve(dir, `${i}.json`)))
        return id
      }

      let last = '', timer: ReturnType<typeof setTimeout> | undefined, lastAt = 0
      doc.on('update', () => {
        clearTimeout(timer)
        timer = setTimeout(() => {
          if (!doc.getMap('buildings').size || Date.now() - lastAt < AUTO_EVERY) return
          const sig = JSON.stringify(capture())
          if (sig === last) return
          last = sig; lastAt = Date.now(); save('Otomatis', true)
        }, 20_000)
      })

      const body = (req: import('node:http').IncomingMessage) => new Promise<Record<string, unknown>>((done) => {
        let b = ''
        req.on('data', (c) => { b += c; if (b.length > 10_000) req.destroy() })
        req.on('end', () => { try { done(JSON.parse(b || '{}')) } catch { done({}) } })
      })
      const json = (res: import('node:http').ServerResponse, code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) }

      server.middlewares.use('/api/versions', async (req, res) => {
        const url = (req.url ?? '/').split('?')[0]
        if (req.method === 'GET' && url === '/') {
          return json(res, 200, list().slice(0, 150).flatMap((f) => { const s = read(f.replace('.json', '')); return s ? [{ id: s.id, t: s.t, label: s.label, auto: s.auto, counts: counts(s) }] : [] }))
        }
        if (req.method !== 'POST') return json(res, 405, { error: 'method' })
        const b = await body(req)
        if (url === '/') return json(res, 200, { id: save(String(b.label ?? 'Manual').slice(0, 80) || 'Manual', false) })
        if (url === '/restore') {
          const s = typeof b.id === 'string' && /^\d+$/.test(b.id) ? read(b.id) : null
          if (!s) return json(res, 404, { error: 'tidak ada' })
          save('Sebelum dikembalikan', false) // pengaman: kondisi sekarang disimpan dulu
          doc.transact(() => {
            for (const k of KINDS) {
              const m = doc.getMap(k)
              const keep = new Map(s.data[k].map((v) => [idOf(k, v), v]))
              for (const key of [...m.keys()]) if (!keep.has(key)) m.delete(key)
              keep.forEach((v, key) => m.set(key, v))
            }
          }, 'restore')
          return json(res, 200, { ok: true })
        }
        json(res, 404, { error: 'url' })
      })
    },
  }
}

// Kunci entitas di Y.Map = id (rooms/devices/doors di properties.id)
const idOf = (kind: (typeof KINDS)[number], v: unknown): string => {
  const o = v as { id?: string; properties?: { id: string } }
  return kind === 'buildings' || kind === 'links' ? String(o.id) : String(o.properties?.id)
}
