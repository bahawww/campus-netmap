import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { contrast } from './palette.test'

// Skala keparahan (Kritis..Info) dipakai sebagai teks dan titik: kontras >= 4,5:1 di bg, surface, surface-2 kedua mode
const css = readFileSync('src/formwork/tokens.css', 'utf8')
const block = (sel: string) => css.slice(css.indexOf(`${sel} {\n  --fw-bg`))
const vars = (src: string) => Object.fromEntries([...src.slice(0, src.indexOf('\n}')).matchAll(/--(fw-[\w-]+|sig-[\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]))
const SEV = ['critical', 'high', 'medium', 'low', 'info']

describe('token keparahan', () => {
  for (const [mode, sel] of [['terang', ':root'], ['gelap', '.dark']] as const) {
    it(`kontras teks keparahan mode ${mode}`, () => {
      const v = vars(block(sel))
      for (const s of SEV) for (const g of ['fw-bg', 'fw-surface', 'fw-surface-2']) {
        expect(v[`fw-sev-${s}`], `fw-sev-${s}`).toBeDefined()
        expect(contrast(v[`fw-sev-${s}`], v[g]), `${s} di ${g}`).toBeGreaterThanOrEqual(4.5)
      }
    })
  }
})
