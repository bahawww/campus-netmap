import { describe, expect, it } from 'vitest'
import { MAP, SEV } from '../src/mapPalette'
import { contrast } from './palette.test'

// Skala keparahan (Kritis..Info) dipakai sebagai teks dan titik: kontras >= 4,5:1 di bg, surface, surface-2 kedua mode
describe('token keparahan', () => {
  for (const mode of ['light', 'dark'] as const) {
    it(`kontras teks keparahan mode ${mode}`, () => {
      const g = MAP[mode].surface
      for (const [name, hex] of Object.entries(SEV[mode]))
        for (const ground of [g.bg, g.surface, g.surface2]) expect(contrast(hex, ground), `${name} di ${ground}`).toBeGreaterThanOrEqual(4.5)
    })
  }
})
