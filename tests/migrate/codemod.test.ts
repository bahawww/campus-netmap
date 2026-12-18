// Tes golden codemod StyleX -> Tailwind (scripts/migrate/stylex-to-tw.ts). Fixture: tests/migrate/fixtures/<nama>.in.tsx -> <nama>.out.tsx.
// Perbarui golden: UPDATE_GOLDEN=1 npx vitest run tests/migrate. Keluaran .out.tsx ikut diperiksa tipe (lihat docs/migration/PORTING.md).
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { run, summarize, transform } from '../../scripts/migrate/stylex-to-tw.ts'
import { invalidClasses } from '../../scripts/migrate/tw.ts'
import { RULES } from '../tailwind/rules'

const ROOT = join(import.meta.dirname, '..', '..')
const DIR = join(import.meta.dirname, 'fixtures')
const NAMES = ['static', 'left']
const read = (n: string, kind: 'in' | 'out') => readFileSync(join(DIR, `${n}.${kind}.tsx`), 'utf8')
const conv = (n: string) => transform(read(n, 'in'), join(DIR, `${n}.in.tsx`), { root: ROOT })

describe('codemod: golden', () => {
  for (const n of NAMES) {
    it(`${n}: keluaran sama dengan .out.tsx`, () => {
      const { code } = conv(n)
      if (process.env.UPDATE_GOLDEN) writeFileSync(join(DIR, `${n}.out.tsx`), code)
      expect(code).toBe(read(n, 'out'))
    })
    it(`${n}: idempoten (menjalankan ulang tidak mengubah apa pun)`, () => {
      const out = read(n, 'out')
      expect(transform(out, join(DIR, `${n}.out.tsx`), { root: ROOT }).code).toBe(out)
    })
  }

  it('static: aturan penjaga desain (nilai arbitrer, hex, skala tipe, kisi 4 px) bersih', () => {
    const f = [{ rel: 'app/fixtures/static.out.tsx', src: read('static', 'out') }]
    for (const rule of RULES.filter((r) => [1, 2, 4, 5].includes(r.id))) expect(rule.check(f), `aturan ${rule.id}`).toEqual([])
  })

  it('static: semua kelas yang dipancarkan dikenal compiler Tailwind dengan tema app', async () => {
    const { report } = conv('static')
    expect(report.classes.length).toBeGreaterThan(30)
    expect(await invalidClasses(ROOT, report.classes)).toEqual([])
  })

  it('static: aturan per konstruksi', () => {
    const out = read('static', 'out')
    // override terurut: base muted + (active ? on : off) menjadi pilihan eksplisit, bukan dua kelas warna yang bertabrakan
    expect(out).toContain("active ? 'text-accent bg-surface-accent' : 'text-fg'")
    expect(out).toContain("!active && 'text-muted', active && 'text-accent bg-surface-accent'")
    // hover berbungkus media hover meleburnya ke hover:, reduced motion, sentuh, ponsel, fokus
    for (const k of ['hover:bg-surface-2', 'motion-reduce:transition-none', 'coarse:min-h-11', 'phone:p-3', 'focus-visible:outline-accent', 'disabled:opacity-70']) expect(out).toContain(k)
    expect(out).toContain('bg-accent/30') // color-mix oklab -> modifier opasitas
    expect(out).toContain("cn('nm-material', 'text-fg')") // withClass
    expect(out).toContain('stylex.props(kit.hint, u.truncate)') // kit.hint: lineHeight 1.625 tak punya padanan, tetap StyleX
    expect(out).not.toContain('const s = stylex.create') // create kosong dihapus
    expect(out).not.toMatch(/import \{[^}]*\b(c|r|bp|motion|mq|fw|t|withClass)\b[^}]*\} from '..\/..\/..\/src\/styles/) // impor yatim dibuang
  })
})

describe('codemod: tidak pernah membuang deklarasi diam-diam', () => {
  it('left: setiap entri tetap ada dan bertanda TODO(tw) berikut alasannya', () => {
    const inp = read('left', 'in'); const out = read('left', 'out')
    const inputEntries = inp.match(/^ {2}(\w+): [^\n]+,$/gm) ?? []
    expect(inputEntries.length).toBeGreaterThanOrEqual(10)
    for (const line of inputEntries) expect(out, line).toContain(line)
    const reasons = [...out.matchAll(/TODO\(tw\): (.+)/g)].map((m) => m[1]).join('\n')
    for (const r of ['dynamic-fn', 'off-grid:paddingBlock', 'value:backgroundColor', 'pseudo-element', 'dynamic-value:animationName', 'conflict:padding/paddingTop', 'xstyle', 'spread-on-component', 'className-conflict', 'keyframes']) expect(reasons, r).toContain(r)
  })
  it('left: panggilan yang tidak aman tetap utuh, yang aman pindah', () => {
    const out = read('left', 'out')
    for (const call of ['stylex.props(s.ok, s.odd)', 'stylex.props(s.dyn(n))', 'stylex.props(s.pad, s.padTop)', 'xstyle={s.forX}', '{...stylex.props(s.shared)}']) expect(out).toContain(call)
    expect(out).toContain('<div className="flex gap-2 text-fg" />')
  })
  it('left: dengan --components, spread pada komponen ikut pindah', () => {
    const { code } = transform(read('left', 'in'), join(DIR, 'left.in.tsx'), { root: ROOT, components: true })
    expect(code).toContain('<Panel className="m-0">')
  })
})

describe('codemod: CLI --dry / --write', () => {
  const SRC = `import * as stylex from '@stylexjs/stylex'\nconst s = stylex.create({ a: { display: 'flex', gap: 8 }, b: { paddingBlock: 3 } })\nexport const X = () => <div {...stylex.props(s.a)}><i {...stylex.props(s.b)} /></div>\n`
  it('--dry tidak menulis, --write menulis', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nm-codemod-'))
    const f = join(dir, 'a.tsx')
    writeFileSync(f, SRC)
    const dry = run(['--dry', f], ROOT)
    expect(readFileSync(f, 'utf8')).toBe(SRC)
    expect(dry[0].calls).toMatchObject({ total: 2, converted: 1 })
    run(['--write', f], ROOT)
    const out = readFileSync(f, 'utf8')
    expect(out).toContain('<div className="flex gap-2">')
    expect(out).toContain('/* TODO(tw): off-grid:paddingBlock:3 */ b: { paddingBlock: 3 }')
  })
})

describe('codemod: dry run atas seluruh src/', () => {
  it('tidak melempar, angka konsisten, dan semua kelas valid di compiler Tailwind', async () => {
    const reports = run(['--dry', '--components'], ROOT)
    const s = summarize(reports)
    console.info(`DRY src/: berkas ${s.files}, panggilan ${s.callsConverted}/${s.callsTotal}, entri ${s.entriesConverted}/${s.entriesTotal}, xstyle ${s.xstyle}`)
    // Fase 3 sudah memindahkan hampir semua stylex.create; sisanya modul bersama dan xstyle transisi (dicabut Fase 4).
    // Ambang lama (>100 berkas, >1500 panggilan, >50 % terkonversi) menggambarkan src sebelum port. Konversi diuji lewat fixture di atas.
    expect(s.files).toBeGreaterThan(0)
    expect(s.callsTotal).toBeGreaterThanOrEqual(s.files)
    expect(s.callsConverted).toBeLessThanOrEqual(s.callsTotal)
    expect(s.entriesConverted).toBeLessThanOrEqual(s.entriesTotal)
    expect(await invalidClasses(ROOT, reports.flatMap((r) => r.classes))).toEqual([])
  }, 120_000)
  it('run tanpa --components memberi hasil <= dengan --components', () => {
    const a = summarize(run(['--dry'], ROOT)); const b = summarize(run(['--dry', '--components'], ROOT))
    expect(a.callsConverted).toBeLessThanOrEqual(b.callsConverted)
  }, 120_000)
})
