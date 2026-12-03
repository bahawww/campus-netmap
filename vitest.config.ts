import { defineConfig } from 'vitest/config'

// Terpisah dari vite.config.ts: tes tidak boleh memasang plugin server (auth, ping, WebSocket).
// fs.strict off: worktree memakai node_modules lewat symlink di luar root, Vite menolak ?url worker-nya.
// testTimeout 30 dtk: tes render SSR halaman (kiosk, pages6c, regress-b) memuat seluruh pohon modul Astryx dan butuh ~4,5 dtk
// sendirian; di bawah beban paralel bawaan 5 dtk terlewati walau asersinya lolos.
export default defineConfig({ server: { fs: { strict: false } }, test: { include: ['tests/**/*.test.{ts,tsx}'], setupFiles: ['vitest.setup.ts'], testTimeout: 30_000 } })
