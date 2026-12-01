import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv, type Plugin, type PreviewServer, type ViteDevServer } from 'vite'
import type { ServerPlugin } from './server/host.ts'
import { assets } from './server/assets.ts'

// Plugin server (server/host.ts) dipasang di Vite dev dan vite preview. Server Vite memenuhi ServerHost secara struktural,
// jadi compiler memeriksa adaptasi ini. Produksi sebenarnya memakai server mandiri: node server/index.ts (lihat Dockerfile).
const toVite = (p: ServerPlugin): Plugin => ({
  name: p.name,
  ...(p.previewOnly ? {} : { configureServer: (s: ViteDevServer) => p.install(s) }),
  configurePreviewServer: (s: PreviewServer) => p.install(s),
})

// https://vite.dev/config/
export default defineConfig(async ({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'NETMAP_')
  Object.assign(process.env, env) // NETMAP_DATA, NETMAP_PROBE_TOKEN, dst. dibaca modul server dari process.env
  // Build tidak butuh plugin server (dan tidak membuka database)
  const server = command === 'serve' ? (await import('./server/plugins.ts')).serverPlugins(env).map(toVite) : []
  return {
  plugins: [...server.slice(0, 1), react(), tailwindcss(), ...server.slice(1), toVite(assets())],
  // Dev server: pra-bundel paket yang hanya dimuat lazy. Tanpa ini Vite menemukannya saat klik "Topologi", lalu bundel ulang & reload (tunggu lama).
  optimizeDeps: { include: ['@xyflow/react', 'jspdf', 'jspdf-autotable', 'write-excel-file/browser'] },
  // Build produksi: pustaka besar dipisah supaya diunduh paralel & tetap ter-cache saat kode aplikasi berubah
  build: { rolldownOptions: { output: { codeSplitting: { groups: [
    { name: 'maplibre', test: /node_modules[\\/](maplibre-gl|react-map-gl)/, priority: 30 },
    { name: 'collab', test: /node_modules[\\/](yjs|y-websocket|lib0|y-protocols)/, priority: 20 },
    { name: 'charts', test: /node_modules[\\/](recharts|react-redux|d3-[a-z-]+|victory-vendor|@reduxjs|reselect|immer|es-toolkit|decimal.js-light|eventemitter3)[\\/]/, priority: 25 },
    // Prioritas tertinggi: grup charts ikut menarik dependensinya, jadi tanpa ini react masuk chunk charts dan recharts termuat di semua halaman
    { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|zustand)[\\/]/, priority: 40 },
  ] } } } },
  // Simpan dari server tidak boleh memicu reload halaman
  server: {
    watch: { ignored: ['**/public/data/**', '**/.netmap-data/**', '**/tests/**'] },
    allowedHosts: ['map.louvre.my.id'],
  },
  preview: { allowedHosts: ['map.louvre.my.id'] },
  }
})
