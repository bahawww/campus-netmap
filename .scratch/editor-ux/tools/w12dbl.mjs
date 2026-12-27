import { open, enterEdit } from './lib.mjs'
const { b, p } = await open({ theme: 'light' }); await enterEdit(p)
await p.evaluate(() => { window.__d = []; document.addEventListener('dblclick', (e) => window.__d.push((e.target.className?.baseVal ?? e.target.className) + ' <' + e.target.tagName + '> ' + (e.target.closest('.maplibregl-marker')?.className || '')), true) })
const ae = () => p.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName)
const dev = p.getByRole('treeitem', { name: /^AP 7/ }).first()
await dev.click(); await p.waitForTimeout(900)
const hb = await p.locator('.maplibregl-marker-draggable').first().boundingBox(); const mb = { x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 }
await p.locator('canvas.maplibregl-canvas').focus()
await p.screenshot({ path: '/out/dbl-sel.png' }); await p.keyboard.press('Escape'); await p.waitForTimeout(500)
for (const dy of [0]) {
  await p.mouse.dblclick(mb.x, mb.y + dy); await p.waitForTimeout(600)
  console.log(dy, await ae(), JSON.stringify(await p.evaluate(() => window.__d.splice(0))), (await p.getByRole('region', { name: 'Properti' }).first().innerText()).split('\n')[0])
  await p.keyboard.press('Escape'); await p.locator('canvas.maplibregl-canvas').focus(); await p.keyboard.press('Escape'); await p.waitForTimeout(400)
}
await p.screenshot({ path: '/out/dbl.png' })
await b.close()
