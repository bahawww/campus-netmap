import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { getYDoc, setupWSConnection } from 'y-websocket/bin/utils'
import { defineConfig, type Plugin } from 'vite'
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

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), collab()],
  // Simpan dari server tidak boleh memicu reload halaman
  server: {
    watch: { ignored: ['**/public/data/**'] },
    allowedHosts: ['map.louvre.my.id'],
  },
})
