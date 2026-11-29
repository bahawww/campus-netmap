import { readFile, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import type { ServerPlugin } from './host.ts'

// Produksi: aset ber-hash dikompres gzip sekali lalu disimpan di memori, dan boleh di-cache browser selamanya
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.pbf': 'application/x-protobuf', '.ttf': 'font/ttf' }
export function assets(): ServerPlugin {
  const cache = new Map<string, Buffer>()
  return {
    name: 'netmap-assets',
    previewOnly: true,
    install(server) {
      const out = resolve(server.config.root, server.config.build.outDir)
      server.middlewares.use('/assets', (req, res, next) => {
        const f = (req.url ?? '').split('?')[0]
        if (req.method !== 'GET' || !/^\/[\w.-]+\.(m?js|css|svg|woff2?)$/.test(f)) return next()
        res.setHeader('cache-control', 'private, max-age=31536000, immutable')
        if (!/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')) || /\.woff2$/.test(f)) return next()
        const send = (gz: Buffer) => { res.writeHead(200, { 'content-type': TYPES[extname(f)], 'content-encoding': 'gzip', vary: 'accept-encoding', 'cache-control': 'private, max-age=31536000, immutable' }); res.end(gz) }
        const hit = cache.get(f)
        if (hit) return send(hit)
        readFile(resolve(out, 'assets', f.slice(1))).then((buf) => { const gz = gzipSync(buf, { level: 9 }); cache.set(f, gz); send(gz) }, () => next())
      })
    },
  }
}

// Server mandiri: berkas lain dari dist/ (index.html, ikon, aset tanpa gzip). Rute aplikasi (mis. /d/<id>) = index.html.
export function staticFiles(dir: string) {
  const root = resolve(dir)
  return async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0])
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return void res.end() }
    let file = resolve(root, '.' + path)
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403); return void res.end() }
    const st = await stat(file).catch(() => null)
    if (!st || st.isDirectory()) {
      if (extname(path) && path !== '/') { res.writeHead(404); return void res.end('Not found') }
      file = resolve(root, 'index.html')
    }
    const buf = await readFile(file).catch(() => null)
    if (!buf) { res.writeHead(404); return void res.end('Not found') }
    const ext = extname(file)
    res.writeHead(200, { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': ext === '.html' ? 'no-cache' : path.startsWith('/assets/') ? 'private, max-age=31536000, immutable' : 'private, max-age=3600', 'x-content-type-options': 'nosniff' })
    res.end(req.method === 'HEAD' ? undefined : buf)
  }
}
