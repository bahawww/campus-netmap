// Tailwind sudah dicabut: gaya ditulis lewat StyleX (stylex.create) dan komponen Astryx (xstyle). Tanpa plugin Tailwind,
// className="flex gap-2" tidak lagi menghasilkan CSS apa pun dan elemen diam-diam kehilangan tata letak. Tes ini menolak
// setiap sisa kelas utilitas, direktif Tailwind di CSS, dan paket Tailwind, supaya swarm berikutnya tidak memasukkannya lagi.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { findTailwindCss, findUtilityStrings, isUtility } from './helpers/twDetect'

const ROOT = join(import.meta.dirname, '..')
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })
const files = walk(join(ROOT, 'src')).filter((f) => /\.(tsx?|css)$/.test(f))
const rel = (f: string) => f.slice(ROOT.length + 1)

describe('tanpa Tailwind', () => {
  it('tidak ada string kelas utilitas Tailwind di src', () => {
    const hits = files.filter((f) => !f.endsWith('.css')).flatMap((f) => findUtilityStrings(readFileSync(f, 'utf8')).map((h) => `${rel(f)}:${h.line}: ${h.text}`))
    expect(hits).toEqual([])
  })

  it('tidak ada direktif Tailwind (@theme/@utility/@apply/@custom-variant/import tailwindcss) di CSS', () => {
    const hits = files.filter((f) => f.endsWith('.css')).flatMap((f) => findTailwindCss(readFileSync(f, 'utf8')).map((h) => `${rel(f)}:${h.line}: ${h.text}`))
    expect(hits).toEqual([])
  })

  it('paket dan plugin Tailwind tidak terpasang', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
    expect(deps.filter((d) => /tailwind/i.test(d))).toEqual([])
    expect(readFileSync(join(ROOT, 'vite.config.ts'), 'utf8')).not.toMatch(/tailwind/i)
  })

  it('properti: detektor menangkap kelas utilitas umum di className mana pun', () => {
    const util = fc.constantFrom('flex', 'gap-2', 'px-3', 'text-caption', 'rounded-card', 'items-center', 'hover:bg-(--color-x)', 'max-sm:hidden', 'w-full')
    fc.assert(fc.property(fc.array(util, { minLength: 1, maxLength: 5 }), (toks) => {
      expect(toks.every(isUtility)).toBe(true)
      expect(findUtilityStrings(`const a = <div className="${toks.join(' ')}" />`).length).toBeGreaterThan(0)
    }))
  })
})
