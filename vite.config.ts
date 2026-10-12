import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { getYDoc, setupWSConnection } from 'y-websocket/bin/utils'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { monitor } from './server/monitor.ts'
import { versions } from './server/versions.ts'
import { defineConfig, loadEnv, type Plugin, type PreviewServer, type ViteDevServer } from 'vite'
import { WebSocketServer } from 'ws'

// Server kolaborasi (hanya dev server): WebSocket /collab = dokumen Yjs bersama untuk semua editor.
// Setiap perubahan ditulis balik (tertunda 0,8 detik) ke public/data/*, jadi file itu selalu berisi keadaan terbaru.
function collab(): Plugin {
  const files = { buildings: 'building.json', rooms: 'rooms.geojson', devices: 'devices.geojson', links: 'links.json', doors: 'doors.geojson' } as const
  return {
    name: 'netmap-collab',
    configureServer(server) {
      const wss = new WebSocketServer({ noServer: true })
      server.httpServer?.on('upgrade', (req, socket, head) => {
        if (!req.url?.startsWith('/collab')) return // sisanya (HMR Vite) bukan urusan kita
        // Hanya dari halaman situs ini sendiri (Origin = Host)
        const origin = req.headers.origin
        let host = ''
        try { host = new URL(origin ?? '').host } catch { /* Origin rusak / "null" */ }
        if (!host || host !== req.headers.host) return void socket.destroy()
        wss.handleUpgrade(req, socket, head, (ws) => setupWSConnection(ws, req, { docName: 'netmap' }))
      })

      const doc = getYDoc('netmap')
      const dir = () => resolve(server.config.publicDir, 'data')
      const vals = (k: keyof typeof files) => [...doc.getMap(k).values()]
      const persist = async () => {
        if (!doc.getMap('buildings').size) return // dokumen kosong jangan menimpa file
        const fc = (features: unknown[]) => ({ type: 'FeatureCollection', features })
        const out = { buildings: vals('buildings'), rooms: fc(vals('rooms')), devices: fc(vals('devices')), links: vals('links'), doors: fc(vals('doors')) }
        await Promise.all((Object.keys(files) as (keyof typeof files)[]).map((k) =>
          writeFile(resolve(dir(), files[k]), JSON.stringify(out[k], null, k === 'buildings' || k === 'links' ? 2 : 1) + '\n')))
      }
      let t: ReturnType<typeof setTimeout> | undefined
      doc.on('update', () => { clearTimeout(t); t = setTimeout(() => persist().catch((e) => server.config.logger.error(String(e))), 800) })
    },
  }
}

// Login sederhana: semua halaman, data, dan /collab hanya untuk yang sudah login (cookie sesi HttpOnly).
// Kredensial dari .env.local (NETMAP_USER / NETMAP_PASS), sesi disimpan di memori server.
const loginPage = (err: boolean) => `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Masuk</title>
<style>body{font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;background:#f1f3f5}form{display:flex;flex-direction:column;gap:10px;width:260px}input,button{padding:9px;font-size:15px;border:1px solid #bbb;border-radius:6px}button{cursor:pointer;background:#fff;font-weight:600}p{color:#c92a2a;margin:0;font-size:14px}</style></head>
<body><form method="post" action="/login"><h3 style="margin:0">Peta Jaringan Kampus</h3>${err ? '<p>User atau password salah</p>' : ''}<input name="user" placeholder="User" autocomplete="username" autofocus required><input name="pass" type="password" placeholder="Password" autocomplete="current-password" required><button>Masuk</button></form></body></html>`

function auth(user: string, pass: string): Plugin {
  const sessions = new Set<string>()
  const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }
  const sidOf = (req: IncomingMessage) => /(?:^|;\s*)netmap_sid=([0-9a-f]+)/.exec(req.headers.cookie ?? '')?.[1]
  const authed = (req: IncomingMessage) => { const sid = sidOf(req); return !!sid && sessions.has(sid) }
  const guard = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? '/').split('?')[0]
      const html = (code: number, body: string) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(body) }
      if (path === '/logout') {
        const sid = sidOf(req); if (sid) sessions.delete(sid)
        res.writeHead(302, { location: '/login', 'set-cookie': 'netmap_sid=; Path=/; Max-Age=0' }); return void res.end()
      }
      if (path === '/login' && req.method === 'POST') {
        let body = ''
        req.on('data', (c) => { body += c; if (body.length > 2000) req.destroy() })
        req.on('end', () => setTimeout(() => { // jeda 1 detik = pelan untuk tebak-tebakan
          const f = new URLSearchParams(body)
          if (same(f.get('user') ?? '', user) && same(f.get('pass') ?? '', pass)) {
            const sid = randomBytes(24).toString('hex'); sessions.add(sid)
            const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''
            res.writeHead(302, { location: '/', 'set-cookie': `netmap_sid=${sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800${secure}` }); return void res.end()
          }
          html(401, loginPage(true))
        }, 1000))
        return
      }
      if (authed(req)) return path === '/login' ? (res.writeHead(302, { location: '/' }), void res.end()) : next()
      if (path === '/login') return html(200, loginPage(false))
      if (req.method === 'GET' && req.headers.accept?.includes('text/html')) { res.writeHead(302, { location: '/login' }); return void res.end() }
      res.writeHead(401); res.end('Unauthorized')
    })
    // WebSocket kolaborasi: tolak tanpa sesi (didaftarkan lebih dulu dari handler collab)
    server.httpServer?.prependListener('upgrade', (req, socket) => { if (req.url?.startsWith('/collab') && !authed(req)) socket.destroy() })
  }
  return { name: 'netmap-auth', configureServer: (s) => guard(s), configurePreviewServer: (s) => guard(s) }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'NETMAP_')
  if (!env.NETMAP_USER || !env.NETMAP_PASS) throw new Error('Isi NETMAP_USER dan NETMAP_PASS di .env.local')
  return {
  plugins: [auth(env.NETMAP_USER, env.NETMAP_PASS), react(), collab(), monitor(), versions()],
  // Dev server: pra-bundel paket yang hanya dimuat lazy. Tanpa ini Vite menemukannya saat klik "Topologi", lalu bundel ulang & reload (tunggu lama).
  optimizeDeps: { include: ['@xyflow/react', 'jspdf', 'jspdf-autotable', 'write-excel-file/browser'] },
  // Build produksi: pustaka besar dipisah supaya diunduh paralel & tetap ter-cache saat kode aplikasi berubah
  build: { rolldownOptions: { output: { codeSplitting: { groups: [
    { name: 'maplibre', test: /node_modules[\\/](maplibre-gl|react-map-gl)/, priority: 30 },
    { name: 'collab', test: /node_modules[\\/](yjs|y-websocket|lib0|y-protocols)/, priority: 20 },
    { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|zustand)[\\/]/, priority: 10 },
  ] } } } },
  // Simpan dari server tidak boleh memicu reload halaman
  server: {
    watch: { ignored: ['**/public/data/**', '**/.netmap-data/**'] },
    allowedHosts: ['map.louvre.my.id'],
  },
  }
})
