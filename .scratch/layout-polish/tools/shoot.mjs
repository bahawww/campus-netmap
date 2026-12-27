// Screenshot routes + hidden states (themes x sizes) and run the layout detector.
// Env: BASE_URL OUT PASSFILE TOOLS_IN [ROUTES SIZES THEMES ONLY STATES MOTION OWNER]
//   ROUTES  comma list of paths or DETAIL/ALARMDETAIL/LAPDETAIL (default: the 13 routes)
//   STATES  comma list of state names to shoot, or "none" (default: all of STATE_DEFS)
//   ONLY    comma list of key prefixes; shoot only routes/states whose name starts with one
//   MOTION=1  real motion (default: reducedMotion=reduce)
//   OWNER=1   also save the owner crops owner-1..4.png (dark, 1440)
import { chromium } from 'playwright'
import { writeFileSync, readFileSync } from 'node:fs'
const { BASE_URL, OUT, PASSFILE } = process.env
const TOOLS_IN = process.env.TOOLS_IN || '/tools'
const PASS = readFileSync(PASSFILE, 'utf8').trim()
const DETECT = readFileSync(TOOLS_IN + '/detect.js', 'utf8')
const ROUTES = (process.env.ROUTES || '/,/perangkat,DETAIL,/alarm,ALARMDETAIL,/anomali,/pemantauan,/laporan,LAPDETAIL,/akses,/akun,/digital-twin,/dinding').split(',')
const parseSize = (s) => { const [w, h] = s.split('x').map(Number); return { width: w, height: h } }
const SIZES = (process.env.SIZES || '1440x900,1280x800,1024x768,390x844').split(',').map(parseSize)
const WIDE = parseSize('1920x1080') // PLAN T2b: laporan*/lapdetail* also at the owner's ~1920 viewport
const THEMES = (process.env.THEMES || 'dark,light').split(',')
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const keep = (name) => !ONLY || ONLY.some(p => name.startsWith(p))
// name|url|click-selector?  url "AKSESDETAIL" = first a[href^="/akses/"] on /akses
const STATE_DEFS = [
  'alarm-riwayat|/alarm?tab=riwayat',
  'alarm-maint|/alarm?tab=maintenance',
  'alarm-anomali|/alarm?tab=anomali',
  'akses-peran|/akses?tab=peran',
  'akses-log|/akses?tab=log',
  'akses-detail|AKSESDETAIL',
  'laporan-30|/laporan?hari=30',
  'twin-live|/digital-twin|role=tab[name=/^Live/]',
  'twin-alat|/digital-twin|role=tab[name=/^Alat/]',
  'perangkat-filter|/perangkat|button:has-text("Jenis, gedung, urutan")',
].map(l => { const [name, url, click] = l.split('|'); return { name, url, click } })
const wantStates = process.env.STATES === 'none' ? [] : process.env.STATES ? process.env.STATES.split(',') : STATE_DEFS.map(s => s.name)

const b = await chromium.launch()
const lc = await b.newContext({ viewport: SIZES[0] })
const lp = await lc.newPage()
await lp.goto(BASE_URL + '/login'); await lp.fill('input[name=user]', 'uilab'); await lp.fill('input[name=pass]', PASS)
await Promise.all([lp.waitForURL(u => !u.pathname.startsWith('/login')), lp.click('form button')])
const firstHref = async (route, sel) => { await lp.goto(BASE_URL + route); await lp.waitForTimeout(2500); return lp.$$eval(sel, as => as[0]?.getAttribute('href') ?? null) }
const dyn = { DETAIL: await firstHref('/perangkat', 'a[href^="/perangkat/"]'), ALARMDETAIL: await firstHref('/alarm', 'a[href^="/alarm/"]'), LAPDETAIL: await firstHref('/laporan', 'a[href^="/laporan/"]'), AKSESDETAIL: await firstHref('/akses', 'a[href^="/akses/"]') }
const state = await lc.storageState(); await lc.close()

const jobs = []
for (const r0 of ROUTES) {
  const route = dyn[r0] ?? r0; if (!route) continue
  const name = r0 in dyn ? r0.toLowerCase() : (route === '/' ? 'ringkasan' : route.slice(1).replace(/[^\w-]+/g, '_'))
  jobs.push({ name, url: route })
}
for (const s of STATE_DEFS) if (wantStates.includes(s.name)) jobs.push({ name: s.name, url: dyn[s.url] ?? s.url, click: s.click })

const report = {}
for (const theme of THEMES) {
  const ctx = await b.newContext({ viewport: SIZES[0], storageState: state, reducedMotion: process.env.MOTION ? 'no-preference' : 'reduce' })
  await ctx.addInitScript(t => localStorage.setItem('netmap-theme', t), theme)
  const p = await ctx.newPage()
  const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  for (const j of jobs) {
    if (!keep(j.name) || !j.url) continue
    const sizes = /^(laporan|lapdetail)/.test(j.name) ? [...SIZES, WIDE] : SIZES
    for (const s of sizes) {
      await p.setViewportSize(s); await p.goto(BASE_URL + j.url); await p.waitForTimeout(3000)
      if (j.click) { try { await p.locator(j.click).first().click({ timeout: 5000 }); await p.waitForTimeout(1200) } catch (e) { errs.push(`click ${j.name}: ${e.message.slice(0, 120)}`) } }
      report[j.name + '.' + theme + '.' + s.width] = await p.evaluate('(' + DETECT + ')()')
      await p.screenshot({ path: OUT + '/' + j.name + '.' + theme + '.' + s.width + '.png' })
    }
  }
  if (process.env.OWNER && theme === 'dark') {
    const crop = async (n, url, sel, click) => {
      try {
        await p.setViewportSize(SIZES[0]); await p.goto(BASE_URL + url); await p.waitForTimeout(3000)
        if (click) { await p.locator(click).first().click({ timeout: 5000 }); await p.waitForTimeout(1200) }
        const loc = sel.startsWith('section') ? p.locator(sel).last() : p.locator(sel).first(); // innermost matching section await loc.scrollIntoViewIfNeeded(); await p.waitForTimeout(400)
        await loc.screenshot({ path: OUT + '/owner-' + n + '.png' })
      } catch (e) { errs.push(`owner-${n}: ${e.message.slice(0, 120)}`) }
    }
    await crop(1, '/laporan', 'section:has-text("SLA dan uptime")')
    await crop(2, '/alarm', '[role=listbox][aria-label="Daftar alarm"]')
    await crop(3, '/alarm?tab=riwayat', '[role=listbox][aria-label="Daftar alarm"]')
    await crop(4, '/digital-twin', 'section:has-text("Risiko redundansi")', 'role=tab[name="Alat"]')
  }
  report['errors.' + theme] = errs
  await ctx.close()
}
writeFileSync(OUT + '/report.json', JSON.stringify({ dyn, report }, null, 1))
await b.close()
