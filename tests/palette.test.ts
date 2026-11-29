// Pagar palet (PLAN.md §3, §9.2). Port dari .scratch/ui-overhaul/palette-check.py:
// kontras WCAG 2.x + simulasi deuteranopia Machado 2009 (ΔE76).
// Dua lapis: (1) palet target "Batu & Petrol" harus lolos semua aturan, (2) tokens.css nyata
// dicek dengan aturan yang sama; pelanggaran yang sudah ada sebelum fase 2 dicatat di KNOWN dan
// hanya boleh berkurang. Fase 2 harus mengosongkan KNOWN.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MAP } from '../src/mapPalette'

type Hex = string
type Mode = Record<string, Hex>

const rgb = (h: Hex) => [0, 2, 4].map((i) => parseInt(h.slice(1 + i, 3 + i), 16) / 255)
const toLin = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
const lum = (h: Hex) => {
  const [r, g, b] = rgb(h).map(toLin)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a: Hex, b: Hex) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
// #rrggbbaa dikomposit ke atas latar padat (tint lama masih alpha).
const flatten = (h: Hex, under: Hex): Hex => {
  if (h.length !== 9) return h
  const a = parseInt(h.slice(7, 9), 16) / 255
  const top = rgb(h)
  const bot = rgb(under)
  return '#' + top.map((t, i) => Math.round((t * a + bot[i] * (1 - a)) * 255).toString(16).padStart(2, '0')).join('')
}
const M = [
  [0.367322, 0.860646, -0.227968],
  [0.280085, 0.672501, 0.047413],
  [-0.01182, 0.04294, 0.968881],
]
const lab = (h: Hex) => {
  const l = rgb(h).map(toLin)
  const c = M.map((row) => Math.max(0, Math.min(1, row[0] * l[0] + row[1] * l[1] + row[2] * l[2])))
  const X = 0.4124 * c[0] + 0.3576 * c[1] + 0.1805 * c[2]
  const Y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  const Z = 0.0193 * c[0] + 0.1192 * c[1] + 0.9505 * c[2]
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const [x, y, z] = [f(X / 0.9505), f(Y), f(Z / 1.089)]
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
export const deutanDE = (a: Hex, b: Hex) => {
  const [A, B] = [lab(a), lab(b)]
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2])
}

const TEXT = ['fg', 'muted', 'subtle', 'accent', 'success', 'warning', 'error']
const STATUS = ['accent', 'success', 'warning', 'error']
const GROUNDS = ['bg', 'surface', 'surface-2']

/** Daftar pelanggaran aturan §3.1 untuk satu mode. Token yang belum ada dilewati. */
function violations(p: Mode): string[] {
  const out: string[] = []
  const has = (...k: string[]) => k.every((x) => p[x])
  const need = (name: string, ratio: number, min: number) => {
    if (ratio < min) out.push(`${name} ${ratio.toFixed(2)} < ${min}`)
  }
  for (const t of TEXT)
    for (const g of GROUNDS) if (has(t, g)) need(`${t}/${g}`, contrast(p[t], flatten(p[g], p.bg)), 4.5)
  for (const t of STATUS)
    if (has(t, `surface-${t}`)) need(`${t}/surface-${t}`, contrast(p[t], flatten(p[`surface-${t}`], p.bg)), 4.5)
  for (const t of ['neutral', 'border-strong'])
    for (const g of ['bg', 'surface']) if (has(t, g)) need(`${t}/${g}`, contrast(p[t], flatten(p[g], p.bg)), 3)
  for (const k of ['accent', 'error', 'success', 'warning'])
    if (has(`${k}-fill`, 'on-fill')) need(`on-fill/${k}-fill`, contrast(p['on-fill'], p[`${k}-fill`]), 4.5)
  if (has('ink', 'on-ink')) need('on-ink/ink', contrast(p['on-ink'], p.ink), 4.5)
  for (const k of ['cta', 'cta-hover']) if (has(k, 'on-cta')) need(`on-cta/${k}`, contrast(p['on-cta'], p[k]), 4.5)
  for (let i = 1; i <= 5; i++) if (has(`chart-${i}`)) need(`chart-${i}/bg`, contrast(p[`chart-${i}`], p.bg), 3)
  return out
}

/** Aturan peta §3.2: sinyal di atas ground, dan normal vs down harus beda tanpa hue. */
function mapViolations(p: Mode): string[] {
  const out: string[] = []
  for (const k of ['normal', 'unknown', 'maint', 'warn', 'down']) {
    const r = contrast(p[k], p.ground)
    if (r < 3) out.push(`${k}/ground ${r.toFixed(2)} < 3`)
  }
  const d = deutanDE(p.normal, p.down)
  if (d < 30) out.push(`deutan normal/down ${d.toFixed(1)} < 30`)
  return out
}

// Palet target: spec "Cool-Tinted Monochrome Blue + Acid Lime" (PALETTE-REVAMP.md), disetel agar lolos AA.
const TARGET: Record<'light' | 'dark', Mode> = {
  light: {
    bg: '#FFFFFF', surface: '#F4F7FC', 'surface-2': '#E8EFFA', fg: '#0B1324', muted: '#4B5875', subtle: '#56627D',
    neutral: '#7A86A0', border: '#DCE4F2', 'border-strong': '#7783A0', accent: '#1E49A8', success: '#0B7550',
    warning: '#8A5300', error: '#B8283A', 'surface-accent': '#E3EBFA', 'surface-success': '#E2F2EB',
    'surface-warning': '#FBEEDA', 'surface-error': '#FBE6E9', 'accent-fill': '#2558C8', 'error-fill': '#B8283A',
    'success-fill': '#0B7550', 'warning-fill': '#8A5300', 'on-fill': '#FFFFFF', ink: '#0B1324', 'on-ink': '#F1F5FC',
    'chart-1': '#2558C8', 'chart-2': '#0F7D8A', 'chart-3': '#56627D', 'chart-4': '#4F6B2A', 'chart-5': '#8A4F7D',
    cta: '#E4F74E', 'cta-hover': '#D4E83B', 'on-cta': '#0B1324',
  },
  dark: {
    bg: '#070D19', surface: '#0F182B', 'surface-2': '#17243F', fg: '#F1F5FC', muted: '#95A5C6', subtle: '#8394B6',
    neutral: '#5E6E90', border: '#223254', 'border-strong': '#5E6E90', accent: '#6FA0FF', success: '#34D399',
    warning: '#F0913A', error: '#F87171', 'surface-accent': '#14244A', 'surface-success': '#0E2A24',
    'surface-warning': '#2A1C10', 'surface-error': '#2E1520', 'accent-fill': '#3B6FE0', 'error-fill': '#B8283A',
    'success-fill': '#11744F', 'warning-fill': '#8A5300', 'on-fill': '#FFFFFF', ink: '#17243F', 'on-ink': '#F1F5FC',
    'chart-1': '#6FA0FF', 'chart-2': '#4CC3CF', 'chart-3': '#95A5C6', 'chart-4': '#9CC062', 'chart-5': '#D99BD0',
    cta: '#D9EE46', 'cta-hover': '#E4F75C', 'on-cta': '#070D19',
  },
}
const TARGET_MAP: Record<'light' | 'dark', Mode> = {
  light: { ground: '#EEF2F8', normal: '#2E3A52', unknown: '#7A86A0', maint: '#8A5F86', warn: '#A66800', down: '#C42B3B' },
  dark: { ground: '#0B1322', normal: '#B4C2DD', unknown: '#5E6E90', maint: '#C08DBA', warn: '#F0913A', down: '#FF6B6B' },
}

const HEX_6_OR_8 = /^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/

// Token warna wajib di :root dan .dark (PLAN §3.1 + §3.3).
const REQUIRED_TOKENS = [
  'bg', 'surface', 'surface-2', 'fg', 'muted', 'subtle', 'neutral', 'border', 'border-strong',
  'accent', 'success', 'warning', 'error',
  'surface-accent', 'surface-success', 'surface-warning', 'surface-error',
  'accent-fill', 'error-fill', 'success-fill', 'warning-fill', 'on-fill',
  'ink', 'on-ink',
  'cta', 'cta-hover', 'on-cta',
  'chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5',
] as const

/** Ambil semua deklarasi dengan prefiks tertentu dari blok :root dan .dark di tokens.css. */
function parsePrefixed(css: string, prefix: RegExp): Record<'light' | 'dark', Record<string, string>> {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const block = (sel: RegExp) => {
    const m = clean.match(sel)
    const mode: Record<string, string> = {}
    if (!m) return mode
    for (const [, k, v] of m[1].matchAll(prefix)) mode[k] = v
    return mode
  }
  return { light: block(/:root\s*\{([^}]*)\}/), dark: block(/(?:^|\n)\.dark\s*\{([^}]*)\}/) }
}

/** Ambil semua deklarasi `--fw-*` mentah dari blok :root dan .dark di tokens.css. */
function parseRawTokens(css: string): Record<'light' | 'dark', Record<string, string>> {
  return parsePrefixed(css, /--fw-([\w-]+):\s*([^;]+?)\s*;/g)
}

/** Ambil `--fw-*` (hex 6/8 digit) dari blok :root dan .dark di tokens.css. */
export function parseTokens(css: string): Record<'light' | 'dark', Mode> {
  const raw = parseRawTokens(css)
  const onlyHex = (entries: Record<string, string>): Mode =>
    Object.fromEntries(Object.entries(entries).filter(([, v]) => HEX_6_OR_8.test(v)))
  return { light: onlyHex(raw.light), dark: onlyHex(raw.dark) }
}

// Semua pasangan harus lolos sejak fase 2 (KNOWN kosong).
const KNOWN: Record<'light' | 'dark', string[]> = {
  light: [],
  dark: [],
}

describe('palet target Batu & Petrol (PLAN §3)', () => {
  for (const mode of ['light', 'dark'] as const) {
    it(`${mode}: semua teks ≥ 4,5:1, grafis ≥ 3:1, fill & ink lolos`, () => {
      expect(violations(TARGET[mode])).toEqual([])
    })
    it(`${mode}: sinyal peta ≥ 3:1 di ground, deutan normal/down ≥ 30`, () => {
      expect(mapViolations(TARGET_MAP[mode])).toEqual([])
    })
  }
  it('angka kunci sama dengan PLAN §3 (cek port tidak menyimpang dari palette-check.py)', () => {
    expect(contrast(TARGET.light.fg, TARGET.light.bg)).toBeCloseTo(18.54, 1)
    expect(contrast(TARGET.dark.warning, TARGET.dark.bg)).toBeCloseTo(8.16, 1)
    expect(deutanDE(TARGET_MAP.light.normal, TARGET_MAP.light.down)).toBeCloseTo(57.8, 0)
    expect(deutanDE(TARGET_MAP.dark.normal, TARGET_MAP.dark.down)).toBeCloseTo(51.3, 0)
  })
})

describe('tokens.css nyata', () => {
  const css = readFileSync(new URL('../src/formwork/tokens.css', import.meta.url), 'utf8')
  const raw = parseRawTokens(css)
  const tokens = parseTokens(css)
  for (const mode of ['light', 'dark'] as const) {
    it(`${mode}: semua deklarasi --fw-* berupa hex 6/8 digit`, () => {
      const invalid = Object.entries(raw[mode])
        .filter(([, v]) => !HEX_6_OR_8.test(v))
        .map(([k, v]) => `--fw-${k}: ${v}`)
      expect(invalid, 'deklarasi --fw-* harus hex 6/8 digit (bukan rgb/hsl/hex 3 digit/var)').toEqual([])
    })
    it(`${mode}: semua token wajib tersedia`, () => {
      const missing = REQUIRED_TOKENS.filter((k) => !tokens[mode][k])
      expect(missing, 'token wajib hilang').toEqual([])
    })
    it(`${mode}: tidak ada pelanggaran baru (ratchet KNOWN)`, () => {
      const got = violations(tokens[mode]).map((v) => v.split(' ')[0])
      expect(got.filter((v) => !KNOWN[mode].includes(v)), 'pelanggaran baru').toEqual([])
      expect(KNOWN[mode].filter((v) => !got.includes(v)), 'sudah lolos: hapus dari KNOWN').toEqual([])
    })
  }
  it('src/mapPalette.ts == tokens.css (--map-*, --sig-*, --fw-*) dan lolos aturan sinyal peta', () => {
    const mapCss = parsePrefixed(css, /--(map-ground|sig-[\w-]+):\s*([^;]+?)\s*;/g)
    const surfaceKeys = [
      ['bg', 'bg'],
      ['surface', 'surface'],
      ['surface2', 'surface-2'],
      ['fg', 'fg'],
      ['muted', 'muted'],
      ['subtle', 'subtle'],
      ['border', 'border'],
      ['borderStrong', 'border-strong'],
      ['ink', 'ink'],
      ['onInk', 'on-ink'],
      ['surfaceWarn', 'surface-warning'],
      ['surfaceError', 'surface-error'],
      ['accentFill', 'accent-fill'],
      ['errorFill', 'error-fill'],
      ['onFill', 'on-fill'],
    ] as const
    for (const mode of ['light', 'dark'] as const) {
      const pal = MAP[mode]
      const cssMap = mapCss[mode]
      expect(cssMap['map-ground']?.toUpperCase()).toBe(pal.ground.toUpperCase())
      for (const k of ['normal', 'unknown', 'maint', 'warn', 'down', 'select'] as const) {
        expect(cssMap[`sig-${k}`]?.toUpperCase(), `${mode} --sig-${k}`).toBe(pal.sig[k].toUpperCase())
      }
      for (const [surfKey, fwKey] of surfaceKeys) {
        expect(tokens[mode][fwKey]?.toUpperCase(), `${mode} --fw-${fwKey}`).toBe(pal.surface[surfKey].toUpperCase())
      }
      expect(mapViolations({ ground: pal.ground, ...pal.sig })).toEqual([])
      expect(contrast(pal.sig.select, pal.ground)).toBeGreaterThanOrEqual(3)
    }
  })
  it('kaca (--glass-alpha): teks tetap ≥ 4,5:1 di atas latar terburuk hitam/putih', () => {
    const m = css.match(/--glass-alpha:\s*([\d.]+)%/)
    expect(m, '--glass-alpha di tokens.css').not.toBeNull()
    const alpha = Math.round((Number(m![1]) / 100) * 255).toString(16).padStart(2, '0')
    const bad: string[] = []
    for (const mode of ['light', 'dark'] as const)
      for (const under of ['#000000', '#FFFFFF'])
        for (const t of ['fg', 'muted', 'subtle']) {
          const r = contrast(tokens[mode][t], flatten(tokens[mode].bg + alpha, under))
          if (r < 4.5) bad.push(`${mode} ${t} di atas ${under}: ${r.toFixed(2)}`)
        }
    expect(bad).toEqual([])
  })
  it('spec: tanpa abu murni/hitam (r=g=b, kecuali #FFFFFF) di tokens.css dan mapPalette.ts', () => {
    const map = readFileSync(new URL('../src/mapPalette.ts', import.meta.url), 'utf8').split('const LEGACY_DEF')[0]
    const gray = [...`${css}\n${map}`.matchAll(/#([0-9a-fA-F]{6})\b/g)]
      .map((m) => m[1].toUpperCase())
      .filter((h) => h !== 'FFFFFF' && h.slice(0, 2) === h.slice(2, 4) && h.slice(2, 4) === h.slice(4, 6))
    expect(gray).toEqual([])
  })
  it('spec: lime CTA tidak terbaca sebagai peringatan (deuteranopia ΔE ≥ 15 dari warning, warning-fill, sig-warn)', () => {
    const sigWarn = parsePrefixed(css, /--(sig-warn):\s*([^;]+?)\s*;/g)
    for (const mode of ['light', 'dark'] as const) {
      const p = tokens[mode]
      for (const [k, v] of [['warning', p.warning], ['warning-fill', p['warning-fill']], ['sig-warn', sigWarn[mode]['sig-warn']]] as const)
        expect(deutanDE(p.cta, v), `${mode} cta vs ${k}`).toBeGreaterThanOrEqual(15)
    }
  })
  it('warna kolaborator (peer) terpisah ≥ ΔE76 15 di deuteranopia dan ≥ 20 dari sig-down/sig-warn', () => {
    for (const mode of ['light', 'dark'] as const) {
      const { peer, sig } = MAP[mode]
      expect(peer.length).toBe(8)
      for (let i = 0; i < peer.length; i++) {
        for (let j = i + 1; j < peer.length; j++) {
          expect(deutanDE(peer[i], peer[j]), `${mode} peer ${peer[i]} vs ${peer[j]}`).toBeGreaterThanOrEqual(15)
        }
        expect(deutanDE(peer[i], sig.down), `${mode} peer ${peer[i]} vs sig.down`).toBeGreaterThanOrEqual(20)
        expect(deutanDE(peer[i], sig.warn), `${mode} peer ${peer[i]} vs sig.warn`).toBeGreaterThanOrEqual(20)
      }
    }
  })
})
