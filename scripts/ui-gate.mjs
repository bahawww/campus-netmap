// Gerbang UI (PLAN.md §9.4-9.5): screenshot terang/gelap × 1440/390 + axe-core per route + 1 peta deuteranopia.
// Dijalankan di container Playwright oleh scripts/ui-gate.sh, bukan dependensi proyek.
// Env: BASE_URL, OUT, GATE_USER, GATE_PASS, AXE_BASELINE (report.json run sebelumnya).
// Keluar 1 bila ada temuan baru dibanding baseline, 2 bila tidak ada yang baru tapi target 0 belum tercapai.
import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'

const { BASE_URL, OUT, GATE_USER, GATE_PASS, AXE_BASELINE } = process.env
if (!BASE_URL || !OUT || !GATE_USER || !GATE_PASS) throw new Error('BASE_URL, OUT, GATE_USER, GATE_PASS wajib')
mkdirSync(OUT, { recursive: true })

const ROUTES = ['/', '/perangkat', 'DETAIL', '/alarm', '/anomali', '/pemantauan', '/laporan', '/akses', '/digital-twin', '/dinding']
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }]
const settle = (page) => page.waitForTimeout(2500) // polling + WebSocket: networkidle tidak pernah tercapai

const browser = await chromium.launch()
const loginCtx = await browser.newContext({ viewport: SIZES[0] })
const loginPage = await loginCtx.newPage()
await loginPage.goto(BASE_URL + '/login')
await loginPage.fill('input[name=user]', GATE_USER)
await loginPage.fill('input[name=pass]', GATE_PASS)
await Promise.all([loginPage.waitForURL((u) => !u.pathname.startsWith('/login')), loginPage.click('form button')])
if (new URL(loginPage.url()).pathname.startsWith('/login')) {
  await browser.close()
  throw new Error('login gagal: masih di /login (periksa kredensial)')
}

await loginPage.goto(BASE_URL + '/perangkat')
await settle(loginPage)
if (new URL(loginPage.url()).pathname.startsWith('/login')) {
  await browser.close()
  throw new Error('sesi tidak aktif: redirect ke /login saat membuka /perangkat')
}
const detail = await loginPage.$$eval('a[href^="/perangkat/"]', (as) => as[0]?.getAttribute('href') ?? null)
const storageState = await loginCtx.storageState()
await loginCtx.close()

// Satu context per tema agar addInitScript tidak menumpuk di loop.
const themePages = {}
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: SIZES[0], storageState })
  await ctx.addInitScript((t) => localStorage.setItem('netmap-theme', t), theme)
  themePages[theme] = await ctx.newPage()
}

const slug = (r) => (r === '/' ? 'ringkasan' : r.replace(/^\//, '').replace(/[^\w-]+/g, '_'))
const report = { base: BASE_URL, at: new Date().toISOString(), routes: {} }
let failed = false

for (const r0 of ROUTES) {
  if (r0 === 'DETAIL' && !detail) {
    report.routes['perangkat-detail'] = {
      route: null,
      axe: {},
      errors: ['tidak ada link detail perangkat (a[href^="/perangkat/"]) di /perangkat'],
    }
    failed = true
    continue
  }
  const route = r0 === 'DETAIL' ? detail : r0
  const name = r0 === 'DETAIL' ? 'perangkat-detail' : slug(route)
  const entry = (report.routes[name] = { route, axe: {}, errors: [] })
  for (const theme of ['light', 'dark']) {
    const page = themePages[theme]
    for (const s of SIZES) {
      await page.setViewportSize({ width: s.width, height: s.height })
      const res = await page.goto(BASE_URL + route)
      if (!res || res.status() >= 400) { entry.errors.push(`${theme}/${s.width}: HTTP ${res?.status()}`); failed = true; continue }
      await settle(page)
      if (new URL(page.url()).pathname.startsWith('/login')) {
        entry.errors.push(`${theme}/${s.width}: redirect ke /login`)
        failed = true
        continue
      }
      const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
      // Kiosk.tsx memaksa mode gelap di /dinding, jadi kedua pass tema selalu mengharapkan dark.
      const expectDark = route === '/dinding' || theme === 'dark'
      if (isDark !== expectDark) {
        entry.errors.push(`${theme}/${s.width}: tema tidak cocok (dark=${isDark})`)
        failed = true
      }
      const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
      if (hscroll) entry.errors.push(`${theme}/${s.width}: scroll horizontal`)
      await page.screenshot({ path: `${OUT}/${name}.${theme}.${s.width}.png`, fullPage: false })
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      entry.axe[`${theme}.${s.width}`] = axe.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0]?.target?.join(' ') }))
    }
  }
}

// Peta dengan filter deuteranopia (Machado 2009, sev 1.0, diterapkan pada sRGB: cukup untuk cek mata).
const deutanEntry = report.routes['digital-twin'] ?? (report.routes['digital-twin'] = { route: '/digital-twin', axe: {}, errors: [] })
for (const theme of ['light', 'dark']) {
  const page = themePages[theme]
  await page.setViewportSize(SIZES[0])
  const res = await page.goto(BASE_URL + '/digital-twin')
  if (!res || res.status() >= 400) { deutanEntry.errors.push(`${theme}/${SIZES[0].width}: HTTP ${res?.status()} (deutan)`); failed = true; continue }
  await settle(page)
  if (new URL(page.url()).pathname.startsWith('/login')) {
    deutanEntry.errors.push(`${theme}/${SIZES[0].width}: redirect ke /login`)
    failed = true
    continue
  }
  const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
  if (isDark !== (theme === 'dark')) {
    deutanEntry.errors.push(`${theme}/${SIZES[0].width}: tema tidak cocok (dark=${isDark})`)
    failed = true
  }
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute"><filter id="deut"><feColorMatrix type="matrix" values="0.367 0.861 -0.228 0 0 0.280 0.673 0.047 0 0 -0.012 0.043 0.969 0 0 0 0 0 1 0"/></filter></svg>')
    document.documentElement.style.filter = 'url(#deut)'
  })
  await page.screenshot({ path: `${OUT}/digital-twin.deutan.${theme}.1440.png` })
}
await browser.close()

// Ratchet terhadap baseline: yang menggagalkan hanya route×tema×lebar×rule axe baru dan masalah halaman baru.
// Baseline lama memakai kunci light/dark (= 1440) dan dipetakan ke light.1440/dark.1440.
// Target §9.4 tetap 0; jumlah absolut selalu dicetak supaya ratchet tidak terbaca sebagai "lulus".
const hasBaselineFile = Boolean(AXE_BASELINE && existsSync(AXE_BASELINE))
const base = hasBaselineFile ? JSON.parse(readFileSync(AXE_BASELINE, 'utf8')) : { routes: {} }
const normAxeKey = (k) => (k === 'light' || k === 'dark' ? `${k}.1440` : k)
const key = (n, t, id) => `${n}|${t}|${id}`
const known = new Set(), knownPage = new Set()
let baselineHas390 = false
for (const [n, e] of Object.entries(base.routes ?? {})) {
  for (const [rawKey, vs] of Object.entries(e.axe ?? {})) {
    const t = normAxeKey(rawKey)
    if (t.endsWith('.390')) baselineHas390 = true
    for (const v of vs) known.add(key(n, t, v.id))
  }
  for (const err of e.errors ?? []) knownPage.add(`${n}|${err}`)
}
let total = 0, pageIssues = 0
for (const [n, e] of Object.entries(report.routes)) {
  for (const [t, vs] of Object.entries(e.axe)) {
    for (const v of vs) {
      total++
      if (hasBaselineFile && !baselineHas390 && t.endsWith('.390')) {
        console.log(`AXE [tanpa baseline 390] ${n} ${t} ${v.impact} ${v.id} ×${v.nodes} ${v.sample ?? ''}`)
        continue
      }
      const isNew = !known.has(key(n, t, v.id))
      if (isNew) failed = true
      console.log(`AXE ${isNew ? 'BARU ' : ''}${n} ${t} ${v.impact} ${v.id} ×${v.nodes} ${v.sample ?? ''}`)
    }
  }
  for (const err of e.errors) {
    pageIssues++
    const isNew = !knownPage.has(`${n}|${err}`)
    if (isNew) failed = true
    console.log(`PAGE ${isNew ? 'BARU ' : ''}${n} ${err}`)
  }
}
console.log(`axe serious/critical (route×tema×lebar×rule): ${total} (target 0, baseline ${known.size}${hasBaselineFile && !baselineHas390 ? ', tanpa baseline 390' : ''})`)
console.log(`masalah halaman (HTTP/redirect/tema/scroll horizontal): ${pageIssues} (target 0, baseline ${knownPage.size})`)
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
// 0 = target tercapai, 2 = tidak ada yang baru tapi target belum 0 (ratchet), 1 = gagal
process.exit(failed ? 1 : total || pageIssues ? 2 : 0)
