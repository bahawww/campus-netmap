// Pagar shim warna di src/index.css: memastikan alias Tailwind lama yang resolve ke token --fw-*
// tetap memenuhi WCAG 2.x AA (>= 4,5:1) di terang & gelap, langkah hover -50 vs -100 berbeda,
// dan langkah teks -700 tidak mengarah ke *-fill.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { contrast, parseTokens } from './palette.test'

type Mode = 'light' | 'dark'

const tokensCss = readFileSync(new URL('../src/formwork/tokens.css', import.meta.url), 'utf8')
const indexCss = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
const tokens = parseTokens(tokensCss)

/** Parse semua `--color-<name>: <value>;` dari blok `@theme inline { ... }` di src/index.css. */
function parseShimAliases(css: string): Record<string, string> {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const m = clean.match(/@theme\s+inline\s*\{([\s\S]*?)\}/)
  const out: Record<string, string> = {}
  if (!m) return out
  for (const [, k, v] of m[1].matchAll(/--color-([\w-]+):\s*([^;]+?)\s*;/g)) out[k] = v.trim()
  return out
}

const aliases = parseShimAliases(indexCss)

const hexToRgb = (h: string) => [0, 2, 4].map((i) => parseInt(h.slice(1 + i, 3 + i), 16) / 255)
const rgbToHex = (c: number[]) =>
  '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0')).join('')

/** Campuran linear sRGB per kanal untuk color-mix(in srgb, A P%, B). */
function mixSrgb(aHex: string, pct: number, bHex: string): string {
  const a = hexToRgb(aHex)
  const b = hexToRgb(bHex)
  const p = pct / 100
  return rgbToHex(a.map((v, i) => v * p + b[i] * (1 - p)))
}

/** Resolve ekspresi CSS (`var(--fw-...)` atau `color-mix(in srgb, ..., ...)`) ke hex 6 digit. */
function resolveExpr(expr: string, mode: Mode): string {
  const trimmed = expr.trim()
  const varMatch = /^var\(--fw-([\w-]+)\)$/.exec(trimmed)
  if (varMatch) {
    const hex = tokens[mode][varMatch[1]]
    if (!hex) throw new Error(`Token --fw-${varMatch[1]} tidak ditemukan di mode ${mode}`)
    return hex
  }
  const mixMatch = /^color-mix\(\s*in\s+srgb\s*,\s*(.+?)\s+(\d+(?:\.\d+)?)%\s*,\s*(.+?)\s*\)$/.exec(trimmed)
  if (mixMatch) {
    const a = resolveExpr(mixMatch[1], mode)
    const pct = Number(mixMatch[2])
    const b = resolveExpr(mixMatch[3], mode)
    return mixSrgb(a, pct, b)
  }
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed
  throw new Error(`Ekspresi warna tidak didukung: ${trimmed}`)
}

/** Resolve nama warna (alias shim, token --fw-*, white, atau <warna>/<persen> di atas bg). */
function resolveColor(name: string, mode: Mode, role: 'fg' | 'bg'): string {
  const slash = /^(.+?)\/(\d+)$/.exec(name)
  if (slash) {
    const base = resolveColor(slash[1], mode, role)
    return mixSrgb(base, Number(slash[2]), tokens[mode].bg)
  }
  if (name === 'white') {
    if (role === 'fg') return mode === 'dark' ? tokens.dark['on-fill'] : '#FFFFFF'
    return mode === 'dark' ? tokens.dark.bg : '#FFFFFF'
  }
  if (aliases[name]) return resolveExpr(aliases[name], mode)
  if (tokens[mode][name]) return tokens[mode][name]
  throw new Error(`Warna tidak dikenal: ${name}`)
}

// Daftar pasangan teks + latar yang dipakai di src/ (dari temuan review Fase 2 + tombol solid text-white).
const PAIRS: ReadonlyArray<{ label: string; fg: string; bg: string }> = [
  // Tombol & pill solid dengan text-white
  { label: 'text-white / bg-primary-600', fg: 'white', bg: 'primary-600' },
  { label: 'text-white / bg-red-600', fg: 'white', bg: 'red-600' },
  { label: 'text-white / bg-emerald-600', fg: 'white', bg: 'emerald-600' },
  { label: 'text-white / bg-amber-600', fg: 'white', bg: 'amber-600' },
  { label: 'text-white / bg-sky-600', fg: 'white', bg: 'sky-600' },
  // 1.1 MapView popup & Topology text
  { label: 'text-accent / bg-surface (MapView popup)', fg: 'accent', bg: 'surface' },
  { label: 'text-primary-700 / bg-surface', fg: 'primary-700', bg: 'surface' },
  { label: 'text-accent / bg-white (Topology node)', fg: 'accent', bg: 'white' },
  { label: 'text-error / bg-white (Topology node/edge)', fg: 'error', bg: 'white' },
  // 1.2 PortGrid conflict & used
  { label: 'text-red-900 / bg-surface-error (PortGrid clash)', fg: 'red-900', bg: 'surface-error' },
  { label: 'text-emerald-900 / bg-emerald-100 (PortGrid used)', fg: 'emerald-900', bg: 'emerald-100' },
  // 1.3 MapView maintenance badge
  { label: 'text-on-ink / bg-ink (MapView maintenance)', fg: 'on-ink', bg: 'ink' },
  // 1.4 Monitoring neutral badge
  { label: 'text-dash-muted / bg-dash-neutral/10 (Monitoring)', fg: 'dash-muted', bg: 'dash-neutral/10' },
  // 2.1 Hover -100 pada pill/tombol status
  { label: 'text-error / bg-red-100 (DeviceDetail/DevicePanel hover)', fg: 'error', bg: 'red-100' },
  { label: 'text-red-800 / bg-red-100', fg: 'red-800', bg: 'red-100' },
  { label: 'text-accent / bg-primary-100 (DevicePanel hover)', fg: 'accent', bg: 'primary-100' },
  { label: 'text-amber-900 / bg-amber-100 (DigitalTwin SimSwitch hover)', fg: 'amber-900', bg: 'amber-100' },
  { label: 'text-sky-900 / bg-sky-100 (DigitalTwin ReplaySwitch hover)', fg: 'sky-900', bg: 'sky-100' },
  // 2.2 & 2.3 Hover slate-100 & summary
  { label: 'text-slate-700 / bg-slate-100 (hover btn/chip/seg)', fg: 'slate-700', bg: 'slate-100' },
  { label: 'text-slate-600 / bg-white (ui.ts summary base)', fg: 'slate-600', bg: 'white' },
  // 4.1 ConfirmDialog & 4.2 EditorPanel icon tile & MapLibre attribution
  { label: 'text-muted / bg-bg (ConfirmDialog & MapLibre attrib)', fg: 'muted', bg: 'bg' },
  { label: 'text-fg / bg-bg (MapLibre attrib link)', fg: 'fg', bg: 'bg' },
  { label: 'text-fg / bg-surface-2 (EditorPanel icon tile)', fg: 'fg', bg: 'surface-2' },
]

describe('shim warna src/index.css', () => {
  for (const mode of ['light', 'dark'] as const) {
    it(`${mode}: semua pasangan kelas teks+latar >= 4,5:1`, () => {
      const fails: string[] = []
      for (const p of PAIRS) {
        const fgHex = resolveColor(p.fg, mode, 'fg')
        const bgHex = resolveColor(p.bg, mode, 'bg')
        const ratio = contrast(fgHex, bgHex)
        if (ratio < 4.5) fails.push(`${p.label}: ${ratio.toFixed(2)} (${fgHex} on ${bgHex})`)
      }
      expect(fails).toEqual([])
    })

    it(`${mode}: langkah -50 dan -100 berbeda untuk red/primary/amber/sky`, () => {
      for (const ramp of ['red', 'primary', 'amber', 'sky'] as const) {
        const c50 = resolveColor(`${ramp}-50`, mode, 'bg')
        const c100 = resolveColor(`${ramp}-100`, mode, 'bg')
        expect(c100, `${ramp}-50 dan ${ramp}-100 sama (${c50})`).not.toBe(c50)
      }
    })
  }

  it('tidak ada langkah teks *-700 yang resolve ke *-fill', () => {
    for (const ramp of ['primary', 'red', 'emerald', 'amber', 'sky'] as const) {
      const raw = aliases[`${ramp}-700`]
      expect(raw, `--color-${ramp}-700 harus terdefinisi`).toBeDefined()
      expect(raw, `--color-${ramp}-700 tidak boleh memakai *-fill`).not.toMatch(/-fill\b/)
    }
  })
})
