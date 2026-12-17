// Meta-tes: setiap aturan wajib menangkap fixture pelanggarannya, dan contoh bersih tidak boleh dilaporkan.
// Fixture diberi path virtual app/fixtures/<nama> supaya aturan berlaku padanya; fixture tidak pernah ikut pemindaian nyata.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadProject, type SourceFile } from './scan'
import { RULES } from './rules'

const DIR = join(import.meta.dirname, 'fixtures')
const virt = (name: string): SourceFile => ({ rel: `app/fixtures/${name}`, src: readFileSync(join(DIR, name), 'utf8') })

/** Fixture pelanggaran per aturan. Aturan 2 punya dua: literal di .tsx dan CSS di app/ selain globals.css. */
const VIOLATIONS: Record<number, string[]> = {
  1: ['r1-arbitrary.tsx'],
  2: ['r2-hex.tsx', 'r2-css.css'],
  3: ['r3-palette.tsx'],
  4: ['r4-type.tsx'],
  5: ['r5-spacing.tsx'],
  6: ['r6-primitives.tsx'],
  7: ['r7-stylex.tsx'],
}
const CLEAN = 'clean.tsx'

describe('meta: penjaga Tailwind menangkap fixture pelanggaran', () => {
  it('setiap berkas fixture terpakai oleh satu aturan atau contoh bersih', () => {
    const used = [...Object.values(VIOLATIONS).flat(), CLEAN].sort()
    expect(readdirSync(DIR).sort()).toEqual(used)
  })

  it('pemindaian nyata tidak membaca fixture', () => {
    expect(loadProject().filter((f) => f.rel.includes('fixtures'))).toEqual([])
  })

  for (const rule of RULES) {
    it(`aturan ${rule.id} menangkap fixture pelanggarannya`, () => {
      for (const name of VIOLATIONS[rule.id]) {
        const hits = rule.check([virt(name)])
        expect(hits, `aturan ${rule.id} tidak menangkap ${name}`).not.toEqual([])
        expect(hits.every((h) => h.startsWith(`app/fixtures/${name}:`))).toBe(true)
      }
    })
  }

  it('aturan 1 dan 3 menyebut kelas yang salah', () => {
    expect(RULES[0].check([virt('r1-arbitrary.tsx')]).join('\n')).toMatch(/'text-\[13px\]'/)
    expect(RULES[2].check([virt('r3-palette.tsx')]).join('\n')).toMatch(/'bg-red-500'/)
  })

  it('aturan 6 menangkap Button tanpa size dan variant, IconButton tanpa label, tetapi tidak komponen lama', () => {
    const hits = RULES[5].check([virt('r6-primitives.tsx')]).join('\n')
    expect(hits).toMatch(/<Button> tanpa size=/)
    expect(hits).toMatch(/<Button> tanpa variant=/)
    expect(hits).toMatch(/<IconButton> tanpa label=/)
    expect(hits).not.toMatch(/LegacyButton/)
  })

  it('contoh bersih lolos semua aturan', () => {
    const clean = virt(CLEAN)
    for (const rule of RULES) {
      const hits = rule.check([clean])
      expect(hits, `aturan ${rule.id}: ${hits.join('\n')}`).toEqual([])
    }
  })
})
