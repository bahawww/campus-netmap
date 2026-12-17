// Galeri app/dev/ui menggantikan AstryxSmoke: setiap ekspor nilai src/ui/index.ts harus disebut `covers` di registry.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

/** Nama ekspor nilai (bukan `type`) dari `export { A, type B } from` dan `export * as`. */
function valueExports(src: string): string[] {
  const out: string[] = []
  for (const m of src.matchAll(/export\s+(type\s+)?\{([^}]*)\}/g)) {
    if (m[1]) continue
    for (const part of m[2].split(',')) {
      const s = part.trim()
      if (s && !s.startsWith('type ')) out.push(s.split(/\s+as\s+/).pop()!)
    }
  }
  return out
}

describe('galeri UI (app/dev/ui)', () => {
  const registry = read('app/dev/ui/registry.tsx')
  const covered = new Set([...registry.matchAll(/covers:\s*\[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1])))

  it('setiap primitif yang diekspor src/ui/index.ts punya entri registry', () => {
    const missing = valueExports(read('src/ui/index.ts')).filter((n) => !covered.has(n))
    expect(missing, `tambahkan entri di app/dev/ui/registry.tsx untuk: ${missing.join(', ')}`).toEqual([])
  })

  it('registry tidak menyebut ekspor yang tidak ada', () => {
    const exported = new Set(valueExports(read('src/ui/index.ts')))
    expect([...covered].filter((n) => !exported.has(n))).toEqual([])
  })

  it('halaman tertutup di produksi tanpa NETMAP_DEV_PAGES=1', () => {
    const page = read('app/dev/ui/page.tsx')
    expect(page).toMatch(/NETMAP_DEV_PAGES/)
    expect(page).toMatch(/notFound\(\)/)
    expect(page).toMatch(/import '\.\.\/\.\.\/globals\.css'/)
  })
})
