// Verifikasi kelas terhadap compiler Tailwind sungguhan dengan tema app/globals.css (bukan tebakan nama).
// Kelas valid bila `.<kelas>` muncul di CSS hasil build.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const esc = (c: string) => c.replace(/([^\w-])/g, '\\$1')

/** Kelas dari `classes` yang TIDAK menghasilkan CSS. */
export async function invalidClasses(root: string, classes: string[]): Promise<string[]> {
  const req = createRequire(join(root, 'package.json'))
  const { compile } = req('tailwindcss') as { compile(css: string, o: object): Promise<{ build(c: string[]): string }> }
  const css = readFileSync(join(root, 'app/globals.css'), 'utf8')
  const c = await compile(css, {
    base: root,
    loadStylesheet: async (id: string, base: string) => {
      const p = id === 'tailwindcss' ? req.resolve('tailwindcss/index.css') : req.resolve(id, { paths: [base] })
      return { path: p, base: '.', content: readFileSync(p, 'utf8') }
    },
  })
  const uniq = [...new Set(classes)]
  const out = c.build(uniq)
  return uniq.filter((k) => !out.includes(`.${esc(k)}`))
}

/** CSS hasil build untuk daftar kelas (dipakai tes pemetaan). */
export async function cssOf(root: string, classes: string[]): Promise<string> {
  const req = createRequire(join(root, 'package.json'))
  const { compile } = req('tailwindcss') as { compile(css: string, o: object): Promise<{ build(c: string[]): string }> }
  const css = readFileSync(join(root, 'app/globals.css'), 'utf8')
  const c = await compile(css, {
    base: root,
    loadStylesheet: async (id: string, base: string) => {
      const p = id === 'tailwindcss' ? req.resolve('tailwindcss/index.css') : req.resolve(id, { paths: [base] })
      return { path: p, base: '.', content: readFileSync(p, 'utf8') }
    },
  })
  return c.build(classes)
}
