// Setiap empty state memakai figur Hairline (EmptyFigure) sebagai ikon, bukan kosong atau ikon Lucide.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(f) ? [p] : [] })

// Tag pembuka JSX sampai '>' penutupnya, dengan kurung kurawal seimbang.
function openTags(src: string, name: RegExp): string[] {
  const out: string[] = []
  for (const m of src.matchAll(name)) {
    let i = m.index! + m[0].length, depth = 0
    for (; i < src.length; i++) {
      const c = src[i]
      if (c === '{') depth++
      else if (c === '}') depth--
      else if (c === '>' && depth === 0) break
    }
    out.push(src.slice(m.index!, i + 1))
  }
  return out
}

describe('empty state punya figur Hairline', () => {
  const files = walk('src').filter((f) => !f.endsWith('AstryxSmoke.tsx'))
  const tags = files.flatMap((f) => openTags(readFileSync(f, 'utf8'), /<(?:Astryx)?EmptyState(?=[\s/>])/g).map((t) => [f, t] as const))

  it('ada empty state yang dipindai', () => expect(tags.length).toBeGreaterThan(30))
  it.each(tags.map(([f, t]) => [f, t.replace(/\s+/g, ' ').slice(0, 90), t]))('%s: %s', (_f, _short, tag) => {
    expect(tag).toMatch(/icon=\{(?:[^{}<]+\? )?<EmptyFigure name="[A-Z]\w+" label="[^"]+"/)
  })
})
