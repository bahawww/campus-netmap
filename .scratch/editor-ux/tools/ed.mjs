import { chromium } from 'playwright'
import { readFileSync } from 'fs'
const B = process.env.BASE_URL, O = '/out', PASS = readFileSync('/secret/labpass','utf8').trim()
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
await ctx.addInitScript(() => localStorage.setItem('netmap-theme', 'light'))
const p = await ctx.newPage()
const log = []; p.on('pageerror', e => log.push('ERR ' + e.message))
await p.goto(B + '/login'); await p.fill('input[name=user]', 'uilab'); await p.fill('input[name=pass]', PASS)
await Promise.all([p.waitForURL(u => !u.pathname.startsWith('/login')), p.click('form button')])
await p.goto(B + '/digital-twin'); await p.waitForTimeout(4000)
const shot = async (n) => { await p.waitForTimeout(700); await p.screenshot({ path: `${O}/${n}.png` }); log.push('shot ' + n) }
await shot('00-view')
const btns = await p.getByRole('button').evaluateAll(els => els.map(e => (e.getAttribute('aria-label') || e.textContent || '').trim()).filter(Boolean))
log.push('BUTTONS view: ' + JSON.stringify(btns.slice(0, 80)))
const edit = p.getByRole('button', { name: /^Edit/ }).first()
await edit.click(); await p.waitForTimeout(3000)
await shot('01-editor-struktur')
const btns2 = await p.getByRole('button').evaluateAll(els => els.map(e => (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0,50)).filter(Boolean))
log.push('BUTTONS edit: ' + btns2.length + ' ' + JSON.stringify(btns2))
for (const t of ['Alat', 'Cari', 'Periksa']) { try { await p.getByRole('tab', { name: new RegExp('^' + t) }).click(); await shot('02-tab-' + t) } catch (e) { log.push('tab fail ' + t) } }
// full scroll of alat tab
try { await p.getByRole('tab', { name: /^Alat/ }).click(); const pan = p.locator('aside[aria-label="Panel editor peta"] .overflow-y-auto').first(); await pan.evaluate(e => e.scrollTop = 99999); await shot('03-alat-bottom') } catch (e) { log.push('alat scroll fail') }
await p.getByRole('tab', { name: /^Struktur/ }).click()
// click center of map to select a room
const c = await p.locator('canvas.maplibregl-canvas').boundingBox()
await p.mouse.click(c.x + c.width/2, c.y + c.height/2); await shot('04-click-center')
await p.mouse.click(c.x + c.width/2, c.y + c.height/2, { button: 'right' }); await shot('05-context')
await p.keyboard.press('Escape')
await p.keyboard.press('Control+a'); await shot('06-select-all')
await p.keyboard.press('Escape')
await p.keyboard.press('t'); await shot('07-stair-tool')
await p.keyboard.press('Escape')
await p.keyboard.press('?'); await shot('08-help')
await p.keyboard.press('Escape')
try { await p.getByRole('radio', { name: /gedung/i }).first().click(); await shot('09-mode-gedung') } catch (e) { log.push('mode gedung fail') }
await ctx.close()
const m = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', storageState: undefined })
await b.close()
console.log(log.join('\n'))
