import { defineConfig } from 'vitest/config'

// Konfigurasi vitest berdiri sendiri, tanpa plugin transformasi: kode app ditulis Tailwind, jadi tidak ada kompilator gaya.
// fs.strict off: worktree memakai node_modules lewat symlink di luar root, server modul vitest menolak berkasnya.
// Terpisah dari server: tes tidak boleh memasang plugin server (auth, ping, WebSocket).
export default defineConfig({ server: { fs: { strict: false } }, test: { include: ['tests/**/*.test.{ts,tsx}'], setupFiles: ['vitest.setup.ts'] } })
