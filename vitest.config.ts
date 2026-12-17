import { createRequire } from 'node:module'
import { defineConfig } from 'vitest/config'
import { stylexOptions } from './stylex.options.ts'

// Tanpa vite.config.ts dan tanpa @stylexjs/unplugin: StyleX dikompilasi langsung oleh @babel/core + @stylexjs/babel-plugin.
// configFile/babelrc off supaya babel.config.js (preset next/babel milik Next) tidak ikut terbaca; opsi sama dengan stylex.options.ts.
// fs.strict off: worktree memakai node_modules lewat symlink di luar root, Vite menolak ?url worker-nya.
const req = createRequire(import.meta.url)
const babel = req('@babel/core') as typeof import('@babel/core')
const stylexPlugin = req.resolve('@stylexjs/babel-plugin')

const stylex = {
  name: 'netmap-stylex-test',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    const file = id.split('?')[0]
    if (!/\.[jt]sx?$/.test(file) || file.includes('/node_modules/') || !code.includes('@stylexjs/stylex')) return null
    const out = babel.transformSync(code, {
      filename: file, babelrc: false, configFile: false, sourceMaps: true,
      parserOpts: { plugins: ['typescript', 'jsx'] },
      plugins: [[stylexPlugin, { ...stylexOptions, dev: false, runtimeInjection: false, unstable_moduleResolution: { type: 'commonJS' } }]],
    })
    return out?.code ? { code: out.code, map: out.map } : null
  },
}

// Terpisah dari server: tes tidak boleh memasang plugin server (auth, ping, WebSocket).
export default defineConfig({ plugins: [stylex], server: { fs: { strict: false } }, test: { include: ['tests/**/*.test.{ts,tsx}'], setupFiles: ['vitest.setup.ts'] } })
