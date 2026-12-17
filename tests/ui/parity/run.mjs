// Pembanding paritas W4: Astryx vs src/ui, keadaan terbuka. Jalankan lewat tests/ui/parity/run.sh (docker playwright).
// Env: BASE, E2E_USER, E2E_PASS, OUT (folder keluaran, bawaan /tmp/parity), LIBS (astryx,ui), ONLY (daftar skenario), DUMP=1 (simpan HTML).
import { chromium, request } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const BASE = process.env.BASE ?? 'http://127.0.0.1:5194'
const OUT = process.env.OUT ?? '/tmp/parity'
const LIBS = (process.env.LIBS ?? 'astryx,ui').split(',')
const ONLY = process.env.ONLY?.split(',')
mkdirSync(OUT, { recursive: true })

const api = await request.newContext({ baseURL: BASE })
const res = await api.post('/login', { form: { user: process.env.E2E_USER, pass: process.env.E2E_PASS }, maxRedirects: 0 })
if (res.status() !== 303) throw new Error(`login ${res.status()}`)
const storageState = await api.storageState()

export const VIEWPORTS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } }
export const open = {
  'popover-end': (p) => p.getByRole('button', { name: 'Buka popover' }).click(),
  'popover-start': (p) => p.getByRole('button', { name: 'Buka popover' }).click(),
  'popover-nonmodal': (p) => p.getByRole('button', { name: 'Buka popover' }).click(),
  'menu-end': (p) => p.getByRole('button', { name: /Urut/ }).click(),
  'menu-start': (p) => p.getByRole('button', { name: /Urut/ }).click(),
  tooltip: (p) => p.getByRole('button', { name: 'Simpan' }).hover(),
  toast: () => Promise.resolve(),
  'toast-phone': () => Promise.resolve(),
  'sheet-62': (p) => p.getByRole('button', { name: 'Buka lembar' }).click(),
  'sheet-90': (p) => p.getByRole('button', { name: 'Buka lembar' }).click(),
  palette: () => Promise.resolve(),
}
const phoneOnly = new Set(['toast-phone', 'sheet-62', 'sheet-90'])
const deskOnly = new Set(['popover-end', 'popover-start', 'popover-nonmodal', 'menu-end', 'menu-start', 'tooltip', 'toast', 'palette'])

const browser = await chromium.launch()
const shots = []
for (const vp of ['desktop', 'phone']) {
  for (const scheme of ['light', 'dark']) {
    for (const [sc, act] of Object.entries(open)) {
      if (ONLY && !ONLY.includes(sc)) continue
      if (vp === 'desktop' && phoneOnly.has(sc)) continue
      if (vp === 'phone' && deskOnly.has(sc) && !['palette', 'popover-end', 'menu-end'].includes(sc)) continue
      for (const lib of LIBS) {
        const ctx = await browser.newContext({ viewport: VIEWPORTS[vp], storageState, colorScheme: scheme, reducedMotion: 'reduce', locale: 'id-ID', hasTouch: vp === 'phone', isMobile: false })
        const page = await ctx.newPage()
        await page.addInitScript((m) => localStorage.setItem('netmap-theme', m), scheme)
        await page.goto(`${BASE}/dev/parity-w4?s=${sc}&lib=${lib}`)
        await page.waitForTimeout(500)
        await act(page)
        await page.waitForTimeout(900)
        const name = `${sc}.${vp}.${scheme}.${lib}`
        await page.screenshot({ path: `${OUT}/${name}.png` })
        if (process.env.DUMP) writeFileSync(`${OUT}/${name}.html`, await page.content())
        shots.push(name)
        await ctx.close()
      }
    }
  }
}
await browser.close()
writeFileSync(`${OUT}/list.json`, JSON.stringify(shots))
console.log('shots', shots.length)
