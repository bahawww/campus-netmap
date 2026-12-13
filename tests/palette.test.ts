// Pagar palet (PLAN.md §3, §9.2). Port dari .scratch/ui-overhaul/palette-check.py:
// kontras WCAG 2.x + simulasi deuteranopia Machado 2009 (ΔE76).
// Dua lapis: (1) palet target "Batu & Petrol" harus lolos semua aturan, (2) tokens.css nyata
// (2) token tema Astryx "netmap" (satu sumber UI) dicek dengan aturan yang sama.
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

// Palet target: arah Apple (PALETTE-REVAMP.md), disetel agar lolos AA.
const TARGET: Record<'light' | 'dark', Mode> = {
  light: {
    bg: '#FFFFFF', surface: '#F5F5F7', 'surface-2': '#E8E8ED', fg: '#1D1D1F', muted: '#5E5E63', subtle: '#636368',
    neutral: '#86868B', border: '#D2D2D7', 'border-strong': '#86868B', accent: '#0066CC', success: '#0B7550',
    warning: '#8A5300', error: '#B8283A', 'surface-accent': '#E8F1FC', 'surface-success': '#E2F2EB',
    'surface-warning': '#FBEEDA', 'surface-error': '#FBE6E9', 'accent-fill': '#0071E3', 'error-fill': '#B8283A',
    'success-fill': '#0B7550', 'warning-fill': '#8A5300', 'on-fill': '#FFFFFF', ink: '#1D1D1F', 'on-ink': '#F5F5F7',
    'chart-1': '#0071E3', 'chart-2': '#0F7D8A', 'chart-3': '#636368', 'chart-4': '#4F6B2A', 'chart-5': '#8A4F7D',
    cta: '#0071E3', 'cta-hover': '#006EDB', 'on-cta': '#FFFFFF',
  },
  dark: {
    bg: '#0A0A0C', surface: '#161617', 'surface-2': '#1D1D1F', fg: '#F5F5F7', muted: '#A1A1A6', subtle: '#8E8E93',
    neutral: '#6E6E73', border: '#2C2C2E', 'border-strong': '#6E6E73', accent: '#2997FF', success: '#34D399',
    warning: '#F0913A', error: '#F87171', 'surface-accent': '#0D2340', 'surface-success': '#0E2A24',
    'surface-warning': '#2A1C10', 'surface-error': '#2E1520', 'accent-fill': '#0071E3', 'error-fill': '#B8283A',
    'success-fill': '#11744F', 'warning-fill': '#8A5300', 'on-fill': '#FFFFFF', ink: '#2C2C2E', 'on-ink': '#F5F5F7',
    'chart-1': '#2997FF', 'chart-2': '#4CC3CF', 'chart-3': '#A1A1A6', 'chart-4': '#9CC062', 'chart-5': '#D99BD0',
    cta: '#0071E3', 'cta-hover': '#006EDB', 'on-cta': '#FFFFFF',
  },
}
const TARGET_MAP: Record<'light' | 'dark', Mode> = {
  light: { ground: '#F2F2F5', normal: '#3A3A3F', unknown: '#86868B', maint: '#8A6A8C', warn: '#A66800', down: '#C42B3B' },
  dark: { ground: '#111113', normal: '#C7C7CC', unknown: '#6E6E73', maint: '#C08DBA', warn: '#F0913A', down: '#FF6B6B' },
}

// Token nyata = variabel light-dark() pada tema Astryx netmap (hasil build), dipetakan ke nama app seperti tokens.css.
const theme = readFileSync(new URL('../src/themes/netmap/netmap.css', import.meta.url), 'utf8')
const pair = (name: string): [string, string] => {
  const m = new RegExp(`--color-${name}: light-dark\\((#[0-9a-fA-F]{6,8}), (#[0-9a-fA-F]{6,8})\\);`).exec(theme)
  if (!m) throw new Error(`token tema --color-${name} tidak ada`)
  return [m[1], m[2]]
}
const appTokens = (i: 0 | 1): Mode => {
  const t = (n: string) => pair(n)[i]
  // bg/surface bertukar di terang-gelap, sama dengan pemetaan di tokens.css
  const bg = i === 0 ? t('background-surface') : t('background-body')
  return {
    bg, surface: i === 0 ? t('background-body') : t('background-surface'),
    fg: t('text-primary'), muted: t('text-secondary'), 'border-strong': t('icon-secondary'),
    accent: t('accent'), success: t('success'), warning: t('warning'), error: t('error'),
    cta: t('accent'), 'on-cta': t('on-accent'),
  }
}

describe('tema netmap', () => {
  const css = readFileSync(new URL('../src/formwork/tokens.css', import.meta.url), 'utf8')
  for (const [mode, i] of [['light', 0], ['dark', 1]] as const) {
    it(`${mode}: teks ≥ 4,5:1, grafis ≥ 3:1, tombol utama lolos`, () => {
      expect(violations(appTokens(i))).toEqual([])
    })
    it(`${mode}: mapPalette sejalan dengan tema (bg, surface, fg, accent) dan sinyal peta lolos`, () => {
      const t = appTokens(i), pal = MAP[mode]
      for (const [k, v] of [['bg', t.bg], ['surface', t.surface], ['fg', t.fg]] as const) expect(pal.surface[k].toUpperCase(), k).toBe(v.toUpperCase())
      expect(pal.sig.select.toUpperCase()).toBe(t.accent.toUpperCase())
      expect(mapViolations({ ground: pal.ground, ...pal.sig })).toEqual([])
      expect(contrast(pal.sig.select, pal.ground)).toBeGreaterThanOrEqual(3)
    })
    it(`${mode}: tombol CTA tidak terbaca sebagai peringatan (deuteranopia ΔE ≥ 15 dari warning, sig-warn)`, () => {
      const t = appTokens(i)
      for (const v of [t.warning, MAP[mode].sig.warn]) expect(deutanDE(t.cta, v)).toBeGreaterThanOrEqual(15)
    })
  }
  it('tokens.css tanpa hex: semua warna lewat tema atau mapPalette', () => {
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '').match(/#[0-9a-fA-F]{3,8}\b/g)?.filter((h) => h !== '#000') ?? []).toEqual([]) // #000 = topeng pudar, bukan warna
  })
  it('kaca (--glass-alpha): teks tetap ≥ 4,5:1 di atas latar terburuk hitam/putih', () => {
    const m = css.match(/--glass-alpha:\s*([\d.]+)%/)
    expect(m, '--glass-alpha di tokens.css').not.toBeNull()
    const alpha = Math.round((Number(m![1]) / 100) * 255).toString(16).padStart(2, '0')
    const bad: string[] = []
    for (const [mode, i] of [['light', 0], ['dark', 1]] as const)
      for (const under of ['#000000', '#FFFFFF']) {
        const p = appTokens(i)
        for (const t of ['fg', 'muted']) {
          const r = contrast(p[t], flatten(p.bg + alpha, under))
          if (r < 4.5) bad.push(`${mode} ${t} di atas ${under}: ${r.toFixed(2)}`)
        }
      }
    expect(bad).toEqual([])
  })
  it('spec: tanpa abu murni/hitam (r=g=b, kecuali #FFFFFF) di mapPalette.ts', () => {
    const map = readFileSync(new URL('../src/mapPalette.ts', import.meta.url), 'utf8').split('const LEGACY_DEF')[0]
    const gray = [...map.matchAll(/#([0-9a-fA-F]{6})\b/g)]
      .map((m) => m[1].toUpperCase())
      .filter((h) => h !== 'FFFFFF' && h.slice(0, 2) === h.slice(2, 4) && h.slice(2, 4) === h.slice(4, 6))
    expect(gray).toEqual([])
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
