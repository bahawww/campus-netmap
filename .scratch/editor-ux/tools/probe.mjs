import { open, enterEdit } from './lib.mjs'
for (const w of [1920, 1440]) {
const { b, p } = await open({ w, h: 1000 }); await enterEdit(p); await p.waitForTimeout(2500)
console.log(w, await p.evaluate(() => { const t = document.querySelector('[role=toolbar][aria-label="Alat gambar"]'); const r = t.getBoundingClientRect(); const par = t.parentElement.parentElement.getBoundingClientRect(); const hh = t.querySelector('.min-\\[1200px\\]\\:flex'); return { toolbar: r.width, parent: par.width, helpers: hh && getComputedStyle(hh).display, helpW: hh?.getBoundingClientRect().width, sw: t.scrollWidth } }))
await b.close() }
