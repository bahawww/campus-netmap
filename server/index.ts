// Server produksi mandiri (tanpa Vite): node server/index.ts
// Menjalankan plugin server yang sama dengan dev (server/plugins.ts) di atas node:http, lalu menyajikan dist/.
// Env: PORT (5173), HOST (0.0.0.0), NETMAP_DATA (./.netmap-data), NETMAP_USER/NETMAP_PASS (admin pertama), lihat docs/architecture.md.
import { existsSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import type { ServerHost } from './host.ts'
import { assets, staticFiles } from './assets.ts'
import { db, meta } from './db.ts'
import { serverPlugins } from './plugins.ts'

if (existsSync('.env.local')) process.loadEnvFile('.env.local')
const root = process.cwd()
const PORT = Number(process.env.PORT) || 5173, HOST = process.env.HOST || '0.0.0.0'

// Middleware ala connect (yang dipakai Vite): use(fn) atau use('/awalan', fn); awalan dibuang dari req.url seperti connect
import type { Handler as Fn, Next } from './host.ts'
const stack: { route: string; fn: Fn }[] = []
function use(fn: Fn): void
function use(route: string, fn: Fn): void
function use(a: string | Fn, b?: Fn) { stack.push(typeof a === 'string' ? { route: a.replace(/\/$/, ''), fn: b! } : { route: '', fn: a }) }
const middlewares = { use }
const fail = (res: ServerResponse, e: unknown) => {
  console.error(e)
  if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' })
  res.end('Internal error')
}
const serveStatic = staticFiles(resolve(root, 'dist'))
function handle(req: IncomingMessage, res: ServerResponse) {
  const orig = req.url ?? '/'
  const path = orig.split('?')[0]
  let i = 0
  const next: Next = (err) => {
    req.url = orig
    if (err) return fail(res, err)
    const layer = stack[i++]
    if (!layer) return void serveStatic(req, res).catch((e) => fail(res, e))
    if (layer.route) {
      if (path !== layer.route && !path.startsWith(layer.route + '/')) return next()
      const rest = orig.slice(layer.route.length)
      req.url = rest.startsWith('/') ? rest : '/' + rest
    }
    try {
      const r = layer.fn(req, res, next)
      if (r instanceof Promise) r.catch((e) => fail(res, e))
    } catch (e) { fail(res, e) }
  }
  next()
}

const httpServer = createServer(handle)
// Keep-alive bawaan Node 5 dtk: browser jauh (Tailscale/proxy) sering memakai ulang soket tepat saat server menutupnya,
// hasilnya RST dan fetch gagal ("Failed to fetch"). Tahan soket diam lebih lama dari klien/proxy umumnya.
httpServer.keepAliveTimeout = 65_000
httpServer.headersTimeout = 66_000
const host: ServerHost = {
  middlewares, httpServer,
  config: { root, publicDir: resolve(root, 'public'), build: { outDir: 'dist' }, logger: { info: (s: string) => console.log(s), warn: (s: string) => console.warn(s), error: (s: string) => console.error(s) } },
}
for (const p of [...serverPlugins(process.env), assets()]) p.install(host)
// Detak: CLI import menolak jalan selama server hidup (dokumen di memori server akan menimpa hasil import)
const beat = () => meta.set('heartbeat', String(Date.now()))
beat(); setInterval(beat, 30_000).unref()

httpServer.listen(PORT, HOST, () => console.log(`netmap: http://${HOST}:${PORT} (data ${process.env.NETMAP_DATA || '.netmap-data'})`))
const stop = () => { meta.set('heartbeat', '0'); httpServer.close(); db.close(); process.exit(0) }
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
