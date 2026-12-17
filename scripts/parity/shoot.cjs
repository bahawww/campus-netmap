// Dijalankan di container Playwright oleh run.sh. Satu tag = satu sisi, satu ulangan. Lihat run.sh untuk env.
const { chromium } = require('@playwright/test')
const fs = require('fs')
const { HOST, TAG, USERN, PASSW } = process.env
const REC = process.env.REC === '1', API = '/o/api.json'
const routes = process.env.ROUTES.split(' ').filter(Boolean)
const hooks = process.env.HOOKS ? require(process.env.HOOKS) : { states: [] }
const VPS = { d: { viewport: { width: 1440, height: 900 } }, m: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } }
const slug = (r) => (r === '/' ? 'home' : r.slice(1).replace(/\//g, '_'))
const store = REC ? {} : JSON.parse(fs.readFileSync(API, 'utf8'))
const FREEZE = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}'

async function open(ctx, route) {
  const page = await ctx.newPage()
  // API GET direkam sekali (base ulangan 1) lalu diputar ulang: data hidup (monitor, alarm) tidak jadi derau
  await page.route('**/api/**', async (rt) => {
    const req = rt.request(), u = new URL(req.url()), key = req.method() + ' ' + u.pathname + u.search
    if (req.method() !== 'GET') return rt.continue()
    if (REC) { const res = await rt.fetch(); if (!(key in store)) store[key] = { status: res.status(), headers: res.headers(), body: (await res.body()).toString('base64') }; return rt.fulfill({ response: res }) }
    const hit = store[key]; if (!hit) return rt.continue()
    const h = { ...hit.headers }; delete h['content-encoding']; delete h['content-length']
    return rt.fulfill({ status: hit.status, headers: h, body: Buffer.from(hit.body, 'base64') })
  })
  await page.clock.install({ time: new Date('2026-12-17T10:00:00Z') })
  await page.clock.setFixedTime(new Date('2026-12-17T10:00:00Z'))
  await page.goto(HOST + route, { waitUntil: 'networkidle' })
  await page.addStyleTag({ content: FREEZE })
  await page.evaluate(() => document.fonts.ready)
  return page
}
;(async () => {
  const b = await chromium.launch()
  for (const [vn, vp] of Object.entries(VPS)) for (const theme of ['light', 'dark']) {
    const ctx = await b.newContext({ ...vp, colorScheme: 'light', reducedMotion: 'reduce', locale: 'id-ID', timezoneId: 'UTC' })
    const r = await ctx.request.post(HOST + '/login', { form: { user: USERN, pass: PASSW }, headers: { Origin: HOST }, maxRedirects: 0 })
    if (r.status() !== 303) throw new Error('login gagal: ' + r.status())
    await ctx.addInitScript((t) => { try { localStorage.setItem('netmap-theme', t) } catch {} }, theme)
    const jobs = routes.map((route) => ({ route, name: slug(route) }))
    for (const s of hooks.states || []) jobs.push({ route: s.route, name: `${slug(s.route)}~${s.name}`, run: s.run })
    for (const j of jobs) {
      const page = await open(ctx, j.route)
      if (j.run) { await j.run(page, { vp: vn, theme }); await page.addStyleTag({ content: FREEZE }) }
      await page.waitForTimeout(2500)
      await page.screenshot({ path: `/o/shots/${TAG}_${j.name}_${vn}_${theme}.png` })
      await page.close()
    }
    await ctx.close()
  }
  if (REC) fs.writeFileSync(API, JSON.stringify(store))
  await b.close()
})().catch((e) => { console.error(e); process.exit(1) })
