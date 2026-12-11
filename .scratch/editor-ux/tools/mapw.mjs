// Lebar peta terlihat di 1440: jarak tepi kanan Lapisan ke tepi kiri Properti, tanpa dan dengan pilihan.
import { open, enterEdit } from './lib.mjs'
const { b, p } = await open(); await enterEdit(p); await p.waitForTimeout(2500)
const w = () => p.evaluate(() => {
  const L = document.querySelector('section[aria-label="Lapisan"]')?.closest('.map-float')?.getBoundingClientRect()
  const R = [...document.querySelectorAll('.map-float')].map((e) => e.getBoundingClientRect()).filter((r) => r.left > innerWidth / 2 && r.height > 300).sort((a, b) => a.left - b.left)[0]
  return { left: L ? Math.round(L.right) : 0, right: R ? Math.round(R.left) : innerWidth, w: Math.round((R ? R.left : innerWidth) - (L ? L.right : 0)) }
})
const none = await w()
await p.locator('[role=treeitem][aria-level="2"]').first().click(); await p.waitForTimeout(1200)
console.log(JSON.stringify({ none, sel: await w() })); await b.close()
