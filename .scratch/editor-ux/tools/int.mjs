// Cek visual integrasi: kosong, ruangan terpilih, perangkat terpilih; tema & lebar dari env.
import { open, enterEdit } from './lib.mjs'
const W = +(process.env.W || 1440), H = +(process.env.H || 900), T = process.env.T || 'light', tag = `${W}-${T}`
const { b, p } = await open({ w: W, h: H, theme: T }); await enterEdit(p); await p.waitForTimeout(2500)
await p.screenshot({ path: `/out/i-${tag}-none.png` })
const items = await p.getByRole('treeitem').evaluateAll((els) => els.map((e) => e.getAttribute('aria-level') + '|' + e.textContent.trim().slice(0, 40)))
console.log('tree', items.length, JSON.stringify(items.slice(0, 25)))
const room = p.locator('[role=treeitem][aria-level="2"], [role=treeitem][aria-level="3"]').first()
if (await room.count()) { await room.click(); await p.waitForTimeout(1500); await p.screenshot({ path: `/out/i-${tag}-sel.png` }) }
console.log('buttons', await p.locator('button:visible').count(), 'errs', JSON.stringify(p.errs))
await b.close()
