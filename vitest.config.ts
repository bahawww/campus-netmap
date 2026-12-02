import { defineConfig } from 'vitest/config'

// Terpisah dari vite.config.ts: tes tidak boleh memasang plugin server (auth, ping, WebSocket).
export default defineConfig({ test: { include: ['tests/**/*.test.{ts,tsx}'] } })
