import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Hanya untuk dev server: editor menyimpan data ke public/data lewat POST /api/save.
// Header X-Netmap wajib supaya form dari situs lain tidak bisa menulis (memicu preflight CORS).
function saveApi(): Plugin {
  const files = { buildings: 'building.json', rooms: 'rooms.geojson', devices: 'devices.geojson', links: 'links.json' } as const
  return {
    name: 'netmap-save-api',
    configureServer(server) {
      server.middlewares.use('/api/save', (req, res) => {
        const fail = (code: number, msg: string) => { res.statusCode = code; res.end(msg) }
        if (req.method !== 'POST' || req.headers['x-netmap'] !== '1') return fail(403, 'forbidden')
        let body = ''
        req.on('data', (c) => { body += c; if (body.length > 20e6) req.destroy() })
        req.on('end', async () => {
          try {
            const d = JSON.parse(body)
            if (!Array.isArray(d.buildings) || d.rooms?.type !== 'FeatureCollection' || d.devices?.type !== 'FeatureCollection' || !Array.isArray(d.links)) return fail(400, 'bad data')
            const dir = resolve(server.config.publicDir, 'data')
            await Promise.all((Object.keys(files) as (keyof typeof files)[]).map((k) =>
              writeFile(resolve(dir, files[k]), JSON.stringify(d[k], null, k === 'buildings' || k === 'links' ? 2 : 1) + '\n')))
            res.end('ok')
          } catch (e) {
            fail(400, e instanceof Error ? e.message : 'error')
          }
        })
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), saveApi()],
  // Simpan dari editor tidak boleh memicu reload halaman
  server: { watch: { ignored: ['**/public/data/**'] } },
})
