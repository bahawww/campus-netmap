import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
const PASS = readFileSync('/tools/labpass', 'utf8').trim()
const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage()
await p.goto('http://127.0.0.1:5199/login'); await p.fill('input[name=user]', 'uilab'); await p.fill('input[name=pass]', PASS)
await Promise.all([p.waitForURL(u => !u.pathname.startsWith('/login')), p.click('form button')])
await p.goto('http://127.0.0.1:5199/laporan'); await p.waitForTimeout(3000)
console.log(await p.evaluate(() => { const el = [...document.querySelectorAll('td span')].find(e => /16,6/.test(e.textContent)); if (!el) return 'nf'; const r = []; for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); const b = e.getBoundingClientRect(); r.push([e.tagName, s.display, s.visibility, s.opacity, s.clip, s.clipPath, s.position, Math.round(b.width), Math.round(b.height)].join(',')) } return r.join('\n') }))
await b.close()
