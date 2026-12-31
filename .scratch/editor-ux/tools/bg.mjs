import { chromium } from 'playwright'
import { readFileSync } from 'fs'
const B = process.env.BASE_URL, PASS = readFileSync('/secret/labpass','utf8').trim()
const b = await chromium.launch()
for (const theme of ['light', 'dark']) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await ctx.addInitScript(t => localStorage.setItem('netmap-theme', t), theme)
  const p = await ctx.newPage()
  await p.goto(B + '/login'); await p.fill('input[name=user]', 'uilab'); await p.fill('input[name=pass]', PASS)
  await Promise.all([p.waitForURL(u => !u.pathname.startsWith('/login')), p.click('form button')])
  await p.goto(B + '/digital-twin'); await p.waitForTimeout(4000)
  await p.getByRole('button', { name: /^Edit/ }).first().click(); await p.waitForTimeout(2500)
  const c = await p.locator('canvas.maplibregl-canvas').boundingBox()
  await p.mouse.click(c.x + c.width/2, c.y + c.height/2); await p.waitForTimeout(1500)
  await p.locator('canvas.maplibregl-canvas').focus(); await p.keyboard.press('Escape'); await p.keyboard.press('f'); await p.waitForTimeout(2000)
  await p.addStyleTag({ content: 'body *{visibility:hidden!important} canvas.maplibregl-canvas{visibility:visible!important}' }); await p.waitForTimeout(300)
  console.log(theme, JSON.stringify(c))
  await p.locator('canvas.maplibregl-canvas').screenshot({ path: `/out/map-${theme}.png` })
  await ctx.close()
}
await b.close()
