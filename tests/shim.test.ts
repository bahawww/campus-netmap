// dihapus di Fase 4, pengganti: tests/tailwind/designSystem.test.ts aturan 2, 3, 12
// Pagar Fase 8 (PLAN.md §9.3): pastikan seluruh src/ bersih dari shim warna lama,
// kelas warna bernama Tailwind, token dash-*, var(--status-*), warna literal di luar allowlist,
// serta kelas slop (backdrop-blur, rounded-2xl, shadow-2xl, shadow-xs, transition-all, text-[Npx]).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SRC_DIR = join(ROOT, 'src')

// Allowlist sumber warna tunggal & utilitas matematis/kanvas SDF (PLAN.md §9.3)
const HEX_ALLOWLIST = new Set([
  'src/formwork/tokens.css',
  'src/styles/app.stylex.ts',
  'src/mapPalette.ts',
  'src/plan.ts',
  'src/basemap.ts',
  'src/deviceIcons.ts',
  'src/textOn.ts',
  'src/shell/BottomNav.tsx', // shadow-sm segmen sub-menu: warna 10% hitam persis seperti Tailwind
  // keluaran generate `astryx theme` (sumber: themes/netmap/*.json, di-regenerasi, bukan diedit tangan)
  'src/themes/netmap/netmap.css',
  'src/themes/netmap/netmap.js',
])

function walkSrc(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) out.push(...walkSrc(full))
    else if (/\.(?:ts|tsx|css)$/.test(name)) out.push(full)
  }
  return out
}

const ALL_FILES = walkSrc(SRC_DIR)

describe('pagar Fase 8: satu sumber warna & anti-slop', () => {
  it('src/index.css tidak lagi menyimpan shim warna legacy atau --status-*', () => {
    const css = readFileSync(join(SRC_DIR, 'index.css'), 'utf8')
    expect(css).not.toMatch(/--color-(?:dash|slate|primary|red|emerald|amber|sky|orange|violet|blue)-/)
    expect(css).not.toMatch(/--status-/)
    expect(css).not.toMatch(/--shadow-xs/)
  })

  it('nol kelas warna bernama Tailwind atau dash-* di seluruh src/', () => {
    const hits: string[] = []
    const re = /\b(?:slate|violet|purple|indigo|sky|amber|emerald|red|orange|blue|primary)-[0-9]{2,3}\b|dash-/g
    for (const file of ALL_FILES) {
      const rel = relative(ROOT, file)
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, idx) => {
        if (re.test(line)) hits.push(`${rel}:${idx + 1}: ${line.trim()}`)
        re.lastIndex = 0
      })
    }
    expect(hits).toEqual([])
  })

  it('nol warna literal hex/rgb/hsl di luar allowlist (§9.3)', () => {
    const hits: string[] = []
    const re = /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsl\(/g
    for (const file of ALL_FILES) {
      const rel = relative(ROOT, file)
      if (HEX_ALLOWLIST.has(rel)) continue
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, idx) => {
        if (re.test(line)) hits.push(`${rel}:${idx + 1}: ${line.trim()}`)
        re.lastIndex = 0
      })
    }
    expect(hits).toEqual([])
  })

  it('nol kelas slop, var(--status-*), glif slop, dan text-[Npx/rem] di seluruh src/', () => {
    const hits: string[] = []
    const re = /var\(--status-|\b(?:backdrop-blur|rounded-2xl|shadow-2xl|shadow-xs|transition-all)\b|text-\[[0-9.]+(?:px|rem|em)\]|[▾▸👁]/gu
    for (const file of ALL_FILES) {
      const rel = relative(ROOT, file)
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, idx) => {
        if (re.test(line)) hits.push(`${rel}:${idx + 1}: ${line.trim()}`)
        re.lastIndex = 0
      })
    }
    expect(hits).toEqual([])
  })

  it('blur hanya di src/formwork/tokens.css (nm-glass, nm-map-float, popup MapLibre) (tanpa backdrop-filter di file lain)', () => {
    const re = /backdrop-filter|backdropFilter/
    const hits = ALL_FILES.map((f) => relative(ROOT, f))
      .filter((rel) => rel !== join('src', 'formwork', 'tokens.css') && re.test(readFileSync(join(ROOT, rel), 'utf8')))
    expect(hits).toEqual([])
  })
})
