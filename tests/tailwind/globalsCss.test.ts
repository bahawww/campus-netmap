// Bukti pemasangan Tailwind v4 (Fase 2): tanpa preflight, urutan layer, utilitas di layer `utilities`, tema tidak bertabrakan,
// skop gelap bersarang tidak menyimpang dari @theme. Membangun app/globals.css langsung lewat @tailwindcss/node (tanpa Next).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
// @tailwindcss/node memasang module.registerHooks() saat dimuat (cache-busting ESM untuk @plugin/@config); Jest menolaknya karena
// hook akan menempel ke loader Jest sendiri. globals.css tidak memuat modul JS, jadi hook itu tidak berperan: lewati saat memuat.
const { compile } = (() => {
  const mod = require('node:module') as Record<string, unknown>
  const saved = { register: mod.register, registerHooks: mod.registerHooks }
  mod.register = undefined; mod.registerHooks = undefined
  try { return require('@tailwindcss/node') as typeof import('@tailwindcss/node') } finally { Object.assign(mod, saved) }
})()
const ROOT = join(import.meta.dirname, '..', '..')
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8')
const globals = read('app/globals.css')

/** Blok `{...}` yang dibuka oleh `head` (kurung seimbang). */
function block(src: string, head: string): string {
  const i = src.indexOf(head)
  if (i < 0) throw new Error(`tidak ada: ${head}`)
  let d = 0
  for (let j = src.indexOf('{', i); j < src.length; j++) {
    if (src[j] === '{') d++
    else if (src[j] === '}' && --d === 0) return src.slice(src.indexOf('{', i) + 1, j)
  }
  throw new Error(`blok tidak tertutup: ${head}`)
}
const decls = (b: string, re: RegExp) => new Map([...b.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm)].filter((m) => re.test(m[1])).map((m) => [m[1], m[2].trim()]))

async function build(candidates: string[]): Promise<string> {
  const c = await compile(globals, { base: join(ROOT, 'app'), onDependency: () => {} })
  return c.build(candidates)
}

describe('urutan layer dan impor', () => {
  it('layers.css mendeklarasikan satu urutan, utilities terakhir', () => {
    expect(read('src/layers.css')).toMatch(/@layer reset, theme, base, components, utilities;/)
  })
  it('globals.ts: layers.css pertama, globals.css terakhir (utilitas Tailwind menang seri atas tokens.css)', () => {
    const imports = [...read('app/globals.ts').matchAll(/^import '([^']+)'/gm)].map((m) => m[1])
    expect(imports[0]).toBe('../src/layers.css')
    expect(imports.at(-1)).toBe('./globals.css')
  })
  it('globals.css tidak memuat preflight dan memindai hanya src/ dan app/', () => {
    expect(globals).not.toMatch(/@import\s+["']tailwindcss["']/)
    expect(globals).not.toMatch(/@import[^;]*preflight/)
    expect(globals).toMatch(/@import "tailwindcss\/theme\.css" layer\(theme\)/)
    expect(globals).toMatch(/@import "tailwindcss\/utilities\.css" layer\(utilities\) source\(none\)/)
  })
})

describe('keluaran build', () => {
  it('p-2, bg-surface, dark:, coarse: ada di @layer utilities; tema di @layer theme; tanpa preflight', async () => {
    const css = await build(['p-2', 'bg-surface', 'dark:bg-surface', 'coarse:h-11', 'animate-spin', 'duration-standard', 'leading-relaxed', 'bg-background-muted'])
    const util = block(css, '@layer utilities')
    expect(util).toMatch(/\.p-2\s*\{\s*padding:\s*calc\(var\(--spacing\) \* 2\)/)
    expect(util).toMatch(/\.bg-surface\s*\{\s*background-color:\s*var\(--color-surface\)/)
    expect(util).toMatch(/\.dark\\:bg-surface:where\(\.dark, \.dark \*\)/)
    expect(util).toMatch(/@media \(pointer: coarse\)\s*\{\s*\.coarse\\:h-11/)
    expect(util).toMatch(/\.animate-spin/)
    expect(util).toMatch(/\.duration-standard\s*\{\s*transition-duration:\s*var\(--dur-standard\)/)
    expect(util).toMatch(/\.leading-relaxed/)
    expect(util).toMatch(/\.bg-background-muted/)
    expect(block(css, '@layer theme')).toContain('--spacing: 4px')
    // preflight Tailwind (bukan milik repo) tidak boleh ikut
    expect(css).not.toContain('::file-selector-button')
    expect(css).not.toContain('-webkit-text-size-adjust')
  })
  it('kelas yang tidak dipakai tidak menghasilkan CSS (tanpa nilai di luar sistem)', async () => {
    const css = await build(['bg-red-500', 'text-sm', 'rounded-lg', 'shadow-md'])
    for (const k of ['bg-red-500', 'text-sm', 'rounded-lg', 'shadow-md']) expect(css).not.toContain(`.${k}`)
  })
})

describe('tema vs token lama', () => {
  const theme = decls(block(globals, '@theme static'), /^--(color|shadow)-/)
  const nested = decls(block(globals, '  :root, .dark'), /./)
  it('satu blok @theme static saja (tes sinkron di bawah membaca blok pertama; token baru masuk bagian yang ada, bukan blok baru)', () => {
    expect(globals.match(/^@theme\b/gm)).toHaveLength(1)
  })
  it('setiap warna dan bayangan @theme dideklarasikan ulang di skop :root, .dark dengan nilai sama', () => {
    expect(theme.size).toBeGreaterThan(50)
    for (const [k, v] of theme) expect(nested.get(k), k).toBe(v)
  })
  it('tidak bentrok dengan token lama: nama sama di tokens.css bernilai sama', () => {
    const legacy = decls(read('src/formwork/tokens.css'), /^--(color|shadow|radius|font|text|ease)-/)
    for (const [k, v] of legacy) {
      const mine = decls(block(globals, '@theme static'), /./).get(k)
      if (mine !== undefined && !/^--text-(page|body)/.test(k)) expect(mine.replace(/\s+/g, ' '), k).toBe(v.replace(/\s+/g, ' '))
    }
  })
})
