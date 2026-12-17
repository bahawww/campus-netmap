// Menjaga docs/migration/PORTING.md tetap sama dengan tabel codemod: setiap baris tabel yang dihasilkan dari modul StyleX asli
// (scripts/migrate/porting-table.ts) wajib ada di dokumen, dan setiap kunci ekspor bersama wajib disebut.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { constRows, createRows, markdown } from '../../scripts/migrate/porting-table.ts'

const ROOT = join(import.meta.dirname, '..', '..')
const doc = readFileSync(join(ROOT, 'docs/migration/PORTING.md'), 'utf8')

describe('PORTING.md sinkron dengan codemod', () => {
  it('setiap baris tabel token bersama ada di dokumen', () => {
    const lines = [...markdown(constRows()).split('\n'), ...markdown(createRows()).split('\n')]
    expect(lines.length).toBeGreaterThan(100)
    for (const l of lines) expect(doc, l).toContain(l)
  })
  it('setiap kunci c, r, motion, mq, bp, net, mat di sumber StyleX tercakup', () => {
    const src = readFileSync(join(ROOT, 'src/styles/app.stylex.ts'), 'utf8') + readFileSync(join(ROOT, 'src/shell/shell.stylex.ts'), 'utf8')
    for (const ns of ['mq', 'bp', 'c', 'net', 'motion', 'r', 'mat']) {
      const body = new RegExp(`export const ${ns} = stylex\\.define(?:Consts|Vars)\\(\\{([\\s\\S]*?)\\n\\}\\)`).exec(src)![1]
      const keys = [...body.matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1])
      expect(keys.length).toBeGreaterThan(1)
      for (const k of keys) expect(doc, `${ns}.${k}`).toContain(`\`${ns}.${k}\``)
    }
  })
  it('kunci Astryx yang dipakai di src/ disebut', () => {
    for (const k of ['--color-text-primary', '--color-text-secondary', '--color-background-surface', '--color-background-body', '--color-border', '--color-background-muted', '--color-border-emphasized', '--radius-element', '--radius-inner', '--radius-container', '--spacing-N']) expect(doc, k).toContain(k)
  })
})
