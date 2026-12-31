// Logged-in page for ad-hoc checks. Env: BASE_URL PASSFILE SCRIPT [MOTION THEME]
// SCRIPT is a module whose default export is async (page, base, ctx) => any; the result is printed as JSON.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
const { BASE_URL, PASSFILE, SCRIPT } = process.env
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: process.env.MOTION ? 'no-preference' : 'reduce' })
await ctx.addInitScript(t => localStorage.setItem('netmap-theme', t), process.env.THEME || 'dark')
const page = await ctx.newPage()
page.on('pageerror', e => console.log('PAGEERROR', e.message.slice(0, 200)))
await page.goto(BASE_URL + '/login'); await page.fill('input[name=user]', 'uilab'); await page.fill('input[name=pass]', readFileSync(PASSFILE, 'utf8').trim())
await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/login')), page.click('form button')])
const mod = await import(SCRIPT)
const out = await mod.default(page, BASE_URL, ctx)
if (out !== undefined) console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 1))
await b.close()
