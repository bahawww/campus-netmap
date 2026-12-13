import stylex from '@stylexjs/unplugin/vite'
import { defineConfig } from 'vitest/config'
import { stylexOptions } from './stylex.options.ts'

// Terpisah dari vite.config.ts: tes tidak boleh memasang plugin server (auth, ping, WebSocket).
// fs.strict off: worktree memakai node_modules lewat symlink di luar root, Vite menolak ?url worker-nya.
export default defineConfig({ plugins: [stylex({ ...stylexOptions, dev: false })], server: { fs: { strict: false } }, test: { include: ['tests/**/*.test.{ts,tsx}'], setupFiles: ['vitest.setup.ts'] } })
