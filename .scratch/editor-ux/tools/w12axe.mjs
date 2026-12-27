// W12: axe-core di editor (tanpa pilihan, 1 ruangan, perangkat, multi, menu klik kanan), terang & gelap.
import { open, enterEdit, selectRoom } from './lib.mjs'
import { readFileSync } from 'fs'
const AXE = readFileSync('/axe/axe.min.js', 'utf8')
const out = {}
const run = async (p, name, theme) => {
  await p.waitForTimeout(600)
  await p.evaluate(AXE)
  const r = await p.evaluate(async () => { const res = await window.axe.run(document, { resultTypes: ['violations'] }); return res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, nodes: v.nodes.slice(0, 6).map((n) => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\n').slice(1, 2).join('').slice(0, 160)) })) })
  out[theme + '/' + name] = r
  await p.screenshot({ path: `/out/axe-${theme}-${name}.png` })
}
for (const theme of ['light', 'dark']) {
  const { b, p } = await open({ theme }); await enterEdit(p)
  await run(p, 'kosong', theme)
  const ok = await selectRoom(p); out[theme + '/roomSelected'] = ok
  await run(p, 'ruangan', theme)
  // menu klik kanan di ruangan terpilih
  const pill = await p.getByText(/^Mengedit:/).first().boundingBox()
  const c = await p.locator('canvas.maplibregl-canvas').boundingBox()
  await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2, { button: 'right' }); await p.waitForTimeout(500)
  out[theme + '/menuOpen'] = await p.getByRole('menu').count()
  await run(p, 'menu', theme)
  await p.keyboard.press('Escape')
  // perangkat: pilih lewat pohon Lapisan (baris pertama berjenis perangkat)
  const dev = p.locator('[role=treeitem]').filter({ hasText: /^(AP|SW|RTR|SRV|ap|sw)/i }).first()
  if (await dev.count()) { await dev.click(); out[theme + '/device'] = await dev.textContent() } else out[theme + '/device'] = null
  await run(p, 'perangkat', theme)
  await p.keyboard.press('Escape'); await p.locator('canvas.maplibregl-canvas').focus()
  await p.keyboard.press('Control+a'); await run(p, 'multi', theme)
  out[theme + '/errs'] = p.errs
  void pill
  await b.close()
}
console.log(JSON.stringify(out, null, 1))
