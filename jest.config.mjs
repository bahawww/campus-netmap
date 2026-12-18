// Jest lewat next/jest (SWC). Transformer SWC milik Next dibungkus jest.transform.cjs: import.meta diganti padanan
// CommonJS sebelum diteruskan ke SWC.
import { createRequire } from 'node:module'
import nextJest from 'next/jest.js'

const require = createRequire(import.meta.url)
const createJestConfig = nextJest({ dir: './' })

/** @type {import('jest').Config} */
const config = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.{ts,tsx}'],
  setupFiles: ['<rootDir>/jest.setup.ts'],
  // expect(nilai, pesan): pesan kedua seperti Vitest. jest.teardown.ts memutus provider Yjs agar teardown happy-dom selesai.
  setupFilesAfterEnv: ['jest-expect-message', '<rootDir>/jest.teardown.ts'],
  // Sama dengan bawaan happy-dom di Vitest: location = http://localhost:3000.
  testEnvironmentOptions: { url: 'http://localhost:3000/' },
  modulePathIgnorePatterns: ['<rootDir>/.next/'],
  // Paket yang hanya menerbitkan entri ESM ("import") tanpa entri "require": arahkan ke berkas ESM-nya, lalu transformasi SWC.
  moduleNameMapper: { '^maplibre-gl$': '<rootDir>/node_modules/maplibre-gl/dist/maplibre-gl.mjs' },
  // Seperti worker Vitest yang diakhiri setelah tes: provider Yjs/WebSocket dan timer polling tidak menahan proses.
  forceExit: true,
}

const base = await createJestConfig(config)()
const wrapper = require.resolve('./jest.transform.cjs')
for (const [pattern, entry] of Object.entries(base.transform)) {
  if (Array.isArray(entry) && String(entry[0]).includes('jest-transformer')) base.transform[pattern] = [wrapper, { ...entry[1], isEsmProject: false }]
}
// Paket node_modules yang hanya terbit sebagai ESM ikut ditransformasi SWC (Jest berjalan sebagai CommonJS).
const esmOnly = ['maplibre-gl', 'three', '@lucasmarkes/hairline', 'magic-string', 'intl-messageformat', '@formatjs']
base.transformIgnorePatterns = [
  esmOnly.length ? `/node_modules/(?!(${esmOnly.join('|')})/)` : '/node_modules/',
  '^.+\\.module\\.(css|sass|scss)$',
]
export default base
