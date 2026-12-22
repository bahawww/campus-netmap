// Server mandiri (dev dan produksi): node server/index.ts
// Menjalankan plugin server (server/plugins.ts) di atas node:http; permintaan yang tidak ditangani plugin diserahkan ke Next.js (dev: HMR, prod: .next).
// Env: PORT (3073), HOST (0.0.0.0), NETMAP_DATA (./.netmap-data), NETMAP_USER/NETMAP_PASS (admin pertama), lihat docs/architecture.md.
import { existsSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import type { Duplex } from 'node:stream'
import type { ServerHost } from './host.ts'
import { db, meta } from './db.ts'
import { serverPlugins } from './plugins.ts'
import { compress } from './compress.ts'

if (existsSync('.env.local')) process.loadEnvFile('.env.local')
const root = process.cwd()
const PORT = Number(process.env.PORT) || 3073, HOST = process.env.HOST || '0.0.0.0'

// Middleware ala connect: use(fn) atau use('/awalan', fn); awalan dibuang dari req.url seperti connect
import type { Handler as Fn, Next } from './host.ts'
const stack: { route: string; fn: Fn }[] = []
function use(fn: Fn): void
function use(route: string, fn: Fn): void
function use(a: string | Fn, b?: Fn) { stack.push(typeof a === 'string' ? { route: a.replace(/\/$/, ''), fn: b! } : { route: '', fn: a }) }
const middlewares = { use }
stack.push({ route: '', fn: compress })
const fail = (res: ServerResponse, e: unknown) => {
  console.error(e)
  if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' })
  res.end('Internal error')
}
function handle(req: IncomingMessage, res: ServerResponse) {
  const orig = req.url ?? '/'
  const path = orig.split('?')[0]
  let i = 0
  const next: Next = (err) => {
    req.url = orig
    if (err) return fail(res, err)
    const layer = stack[i++]
    if (!layer) return void getNext().then((h) => h(req, res)).catch((e) => fail(res, e))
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
  config: { root, publicDir: resolve(root, 'public'), logger: { info: (s: string) => console.log(s), warn: (s: string) => console.warn(s), error: (s: string) => console.error(s) } },
}
for (const p of serverPlugins(process.env as { NETMAP_USER?: string; NETMAP_PASS?: string })) p.install(host)

// Next.js: handler terakhir untuk semua yang tidak ditangani plugin (halaman, /_next/*, public/).
// Disiapkan malas pada permintaan pertama, jadi start server (dan tes yang men-spawn-nya) tidak menunggu Next.
// Next memasang listener 'upgrade' pada permintaan pertama dan menutup soket (socket.end()) untuk jalur yang ia tangani
// (dulu catch-all app/[[...slug]] cocok dengan /collab, sekarang halaman not-found dan rute opsional app/(shell)/**), jadi
// WebSocket /collab bisa ikut mati. Karena itu listener Next hanya diteruskan untuk /_next/* (HMR) lewat httpServer tiruan.
const nextUpgrades = { on: (ev: 'upgrade', fn: (req: IncomingMessage, socket: Duplex, head: Buffer) => void) => httpServer.on(ev, (req, socket, head) => { if (req.url?.startsWith('/_next/')) fn(req, socket, head) }) }
let nextHandler: Promise<(req: IncomingMessage, res: ServerResponse) => Promise<void>> | undefined
function getNext() {
  return nextHandler ??= (async () => {
    const next = ((await import('next')) as unknown as { default: typeof import('next/dist/server/next.js').default }).default // nodenext melihat CJS next sebagai namespace
    const app = next({ dev: process.env.NODE_ENV !== 'production', dir: root, hostname: HOST, port: PORT, httpServer: nextUpgrades as never })
    await app.prepare()
    return app.getRequestHandler()
  })()
}
// Detak: CLI import menolak jalan selama server hidup (dokumen di memori server akan menimpa hasil import)
const beat = () => meta.set('heartbeat', String(Date.now()))
beat(); setInterval(beat, 30_000).unref()

httpServer.listen(PORT, HOST, () => {
  console.log(`netmap: http://${HOST}:${PORT} (data ${process.env.NETMAP_DATA || '.netmap-data'})`)
  // Produksi: siapkan Next sekarang supaya pengunjung pertama sesudah deploy tidak menunggu ~0,5 dtk. Gagal = dicoba lagi saat ada permintaan.
  if (process.env.NODE_ENV === 'production') void getNext().catch((e) => { nextHandler = undefined; console.error(e) })
})
const stop = () => { meta.set('heartbeat', '0'); httpServer.close(); db.close(); process.exit(0) }
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
