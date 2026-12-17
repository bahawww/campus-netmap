// dihapus di Fase 4, pengganti: tests/tailwind/designSystem.test.ts aturan 15
// Setiap var(--x) di src harus punya definisi. Salah ketik nama token (var(--color-mutted)) tidak error di CSS: properti
// diam-diam jatuh ke nilai awal (transparan/hitam). Pindah Tailwind -> StyleX menulis ulang ratusan referensi token,
// jadi tes ini menjaga setiap nama tetap nyata.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

const ROOT = join(import.meta.dirname, '..')
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })
const read = (p: string) => readFileSync(p, 'utf8')

const srcFiles = walk(join(ROOT, 'src')).filter((f) => /\.(tsx?|css)$/.test(f))
// Definisi: deklarasi --x: di CSS app + tema Astryx (paket dan tema netmap hasil generate)
const astryxCss = [
  ...walk(join(ROOT, 'node_modules/@astryxdesign/core/src')).filter((f) => f.endsWith('.css')),
  ...walk(join(ROOT, 'node_modules/@astryxdesign/core/dist')).filter((f) => /\.(css|js)$/.test(f)),
  ...walk(join(ROOT, 'node_modules/@astryxdesign/theme-neutral')).filter((f) => /\.(css|js)$/.test(f)),
]
const DECL = /(?:^|[\s{;(,'"`])(--[a-zA-Z0-9-]+)\s*['"`]?\s*:/g
const defined = new Set<string>()
for (const f of [...srcFiles, ...astryxCss]) for (const m of read(f).matchAll(DECL)) defined.add(m[1])
// Dipasang saat runtime lewat style.setProperty / atribut style, atau sengaja memakai fallback var(--x, nilai)
// --radix-*: dipasang Radix di elemen konten saat runtime
const RUNTIME = /^--(?:sig|sev|radix)-|^--(?:i|pop-origin|tree-x|tree-w|fade-[lrtb]|color-data-categorical-[a-z]+)$/
for (const f of srcFiles) for (const m of read(f).matchAll(/setProperty\(\s*['"`](--[a-zA-Z0-9-]+)/g)) defined.add(m[1])

const refs = new Map<string, string>()
// Nama yang disusun dari template (`var(--color-${tone})`) berakhir dengan '-' dan dilewati
for (const f of srcFiles) for (const m of read(f).matchAll(/var\(\s*(--[a-zA-Z0-9-]+)(\$?)/g)) if (!m[2] && !m[1].endsWith('-') && !refs.has(m[1])) refs.set(m[1], f.slice(ROOT.length + 1))

describe('token CSS', () => {
  it('setiap var(--x) yang dirujuk src punya definisi', () => {
    const missing = [...refs].filter(([v]) => !defined.has(v) && !RUNTIME.test(v)).map(([v, f]) => `${v} (${f})`)
    expect(missing).toEqual([])
  })

  it('properti: nama token acak yang tidak dideklarasikan selalu tertangkap', () => {
    // Detektor tidak boleh lolos untuk nama yang benar-benar tidak ada (tanpa ini tes di atas bisa lulus karena set definisi bocor)
    fc.assert(fc.property(fc.stringMatching(/^[a-z]{6,12}$/), (s) => {
      const v = `--zz-${s}`
      return !defined.has(v) && !RUNTIME.test(v)
    }))
  })
})
