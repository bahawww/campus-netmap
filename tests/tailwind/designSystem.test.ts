// Penjaga desain Tailwind atas kode nyata (app/, src/ui/, dan berkas src/ yang memakai className Tailwind).
// Aturan ada di rules.ts; tes ini hanya menjalankannya. Saat app/ dan src/ui/ belum ada, tiap aturan lulus.
import { describe, expect, it } from 'vitest'
import { loadProject } from './scan'
import { RULES } from './rules'

const project = loadProject()

describe('desain Tailwind (kode nyata)', () => {
  for (const rule of RULES) {
    it(rule.title, () => {
      const hits = rule.check(project)
      expect(hits, hits.join('\n')).toEqual([])
    })
  }
})
