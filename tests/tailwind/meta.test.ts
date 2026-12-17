// Meta-tes: setiap aturan wajib menangkap fixture pelanggarannya, dan contoh bersih tidak boleh dilaporkan.
// Fixture diberi path virtual app/fixtures/<nama> supaya aturan berlaku padanya; fixture tidak pernah ikut pemindaian nyata.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadProject, type SourceFile } from './scan'
import { RULES } from './rules'

const DIR = join(import.meta.dirname, 'fixtures')
const virt = (name: string, rel = `app/fixtures/${name}`): SourceFile => ({ rel, src: readFileSync(join(DIR, name), 'utf8') })

/** Fixture pelanggaran per aturan. Aturan 2 punya dua: literal di .tsx dan CSS di app/ selain globals.css. */
const VIOLATIONS: Record<number, string[]> = {
  1: ['r1-arbitrary.tsx'],
  2: ['r2-hex.tsx', 'r2-css.css'],
  3: ['r3-palette.tsx'],
  4: ['r4-type.tsx'],
  5: ['r5-spacing.tsx'],
  6: ['r6-primitives.tsx'],
  7: ['r7-stylex.tsx'],
  8: ['r8-radius.tsx'],
  9: ['r9-h1.tsx'],
  10: ['r10-touch.tsx'],
  11: ['r11-dark.css', 'r11-globals.css'],
  12: ['r12-slop.tsx'],
  13: ['r13-inline.tsx'],
  14: ['r14-theme.css'],
  15: ['r15-var.tsx'],
}
const CLEAN = 'clean.tsx'
// Fixture pendamping: contoh bersih khusus (globals.css standar) dan berkas setengah-porting StyleX + Tailwind
const EXTRA = ['clean-globals.css', 'half-ported.tsx', 'r15-defs.css']
// Fixture yang hanya berlaku bila path-nya globals.css
const AS_GLOBALS = new Set(['r11-globals.css', 'r14-theme.css'])
const relOf = (name: string) => (AS_GLOBALS.has(name) ? 'app/globals.css' : undefined)

describe('meta: penjaga Tailwind menangkap fixture pelanggaran', () => {
  it('setiap berkas fixture terpakai oleh satu aturan atau contoh bersih', () => {
    const used = [...Object.values(VIOLATIONS).flat(), CLEAN, ...EXTRA].sort()
    expect(readdirSync(DIR).sort()).toEqual(used)
  })

  it('pemindaian nyata tidak membaca fixture', () => {
    expect(loadProject().filter((f) => f.rel.includes('fixtures'))).toEqual([])
  })

  for (const rule of RULES) {
    it(`aturan ${rule.id} menangkap fixture pelanggarannya`, () => {
      for (const name of VIOLATIONS[rule.id]) {
        const f = virt(name, relOf(name))
        const hits = rule.check([f])
        expect(hits, `aturan ${rule.id} tidak menangkap ${name}`).not.toEqual([])
        expect(hits.every((h) => h.startsWith(`${f.rel}:`))).toBe(true)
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

  it('aturan 8 menyebut radius bawaan, aturan 9 menyebut <h1> kedua, aturan 12 menyebut kelas slop', () => {
    const r8 = RULES.find((r) => r.id === 8)!.check([virt('r8-radius.tsx')])
    expect(r8.map((h) => /'([^']+)'/.exec(h)![1]).sort()).toEqual(['rounded-2xl', 'rounded-md', 'rounded-t-lg'])
    expect(RULES.find((r) => r.id === 9)!.check([virt('r9-h1.tsx')]).join('\n')).toMatch(/r9-h1\.tsx:6:/)
    const r12 = RULES.find((r) => r.id === 12)!.check([virt('r12-slop.tsx')]).join('\n')
    for (const k of ['backdrop-blur-md', 'shadow-xl', 'transition-all', 'bg-linear-to-r', 'from-cta']) expect(r12).toContain(`'${k}'`)
  })

  it('aturan 10: coarse:h-11, h-ctl, atau elemen non-interaktif lolos', () => {
    const r10 = RULES.find((r) => r.id === 10)!
    const ok = (cls: string) => r10.check([{ rel: 'app/x.tsx', src: `export const A = () => <div className="${cls}" />` }])
    expect(ok('h-8 coarse:h-11 cursor-pointer')).toEqual([])
    expect(ok('h-ctl cursor-pointer')).toEqual([])
    expect(ok('size-8 rounded-pill')).toEqual([])
    expect(ok('h-8 cursor-pointer')).not.toEqual([])
  })

  it('aturan 9: berkas dengan penanda h1-bersyarat boleh punya beberapa <h1>; primitif src/ui tidak boleh punya <h1>', () => {
    const r9 = RULES.find((r) => r.id === 9)!
    const two = readFileSync(join(DIR, 'r9-h1.tsx'), 'utf8')
    expect(r9.check([{ rel: 'app/x.tsx', src: `// h1-bersyarat: cabang memuat dan siap saling lepas\n${two}` }])).toEqual([])
    expect(r9.check([{ rel: 'src/ui/Judul.tsx', src: 'export const J = () => <h1 className="text-page">x</h1>' }])).not.toEqual([])
  })

  it('aturan 11 dan 14: globals.css standar lolos, pelanggaran menyebut tiap nama yang salah', () => {
    const clean = virt('clean-globals.css', 'app/globals.css')
    expect(RULES.find((r) => r.id === 11)!.check([clean])).toEqual([])
    expect(RULES.find((r) => r.id === 14)!.check([clean])).toEqual([])
    const bad = RULES.find((r) => r.id === 14)!.check([virt('r14-theme.css', 'app/globals.css')]).join('\n')
    for (const k of ['--text-xs', '--font-weight-bold', '--radius-md', '--spacing: 4px', 'reset --color-*']) expect(bad).toContain(k)
  })

  it('berkas setengah-porting (StyleX + Astryx + Tailwind) tidak diblokir aturan mana pun di src/ maupun app/', () => {
    for (const rel of ['src/screens/Setengah.tsx', 'src/components/Setengah.tsx']) {
      const f = virt('half-ported.tsx', rel)
      for (const rule of RULES.filter((r) => r.id !== 7)) expect(rule.check([f, virt('clean-globals.css', 'app/globals.css')]), `aturan ${rule.id} ${rel}`).toEqual([])
    }
  })

  it('aturan 7 tetap melarang impor StyleX di app/ dan src/ui/ (bagian dari setengah-porting hanya di src/ lain)', () => {
    expect(RULES.find((r) => r.id === 7)!.check([virt('half-ported.tsx', 'src/ui/X.tsx')])).not.toEqual([])
  })

  it('aturan 15: hanya token yang salah ketik dilaporkan, token terdefinisi lolos', () => {
    const r15 = RULES.find((r) => r.id === 15)!
    const hits = r15.check([virt('r15-var.tsx'), virt('r15-defs.css')])
    expect(hits).toHaveLength(1)
    expect(hits[0]).toContain('--color-mutted')
  })
})
