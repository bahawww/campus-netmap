// cmp.mjs <id> [coarse]: daftar teks dan kotak berwarna tiap sisi (posisi relatif ke kasus), untuk mencari beda geometri/warna.
import { chromium } from '@playwright/test'
const [, , id, coarse] = process.argv
const b = await chromium.launch()
const grab = async (side) => {
  const ctx = await b.newContext({ viewport: { width: 432, height: 700 }, hasTouch: !!coarse, isMobile: !!coarse, colorScheme: process.env.DARK ? 'dark' : 'light' })
  const p = await ctx.newPage()
  await p.goto('http://localhost:3000/dev/parity-w3/' + side, { waitUntil: 'networkidle' })
  await p.waitForSelector(`[data-case="${id}"]`)
  return p.evaluate((id) => {
    const root = document.querySelector(`[data-case="${id}"]`), o = root.getBoundingClientRect(), out = []
    const r = (x) => Math.round(x * 10) / 10
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n; (n = walker.nextNode());) {
      if (!n.textContent.trim()) continue
      const rg = document.createRange(); rg.selectNodeContents(n); const q = rg.getBoundingClientRect(); const cs = getComputedStyle(n.parentElement)
      if (q.width === 0) continue
      out.push({ k: 'text', t: n.textContent.trim().slice(0, 24), x: r(q.x - o.x), y: r(q.y - o.y), w: r(q.width), h: r(q.height), c: cs.color, f: cs.fontSize + '/' + cs.fontWeight })
    }
    for (const el of root.querySelectorAll('*')) {
      const cs = getComputedStyle(el), q = el.getBoundingClientRect()
      if (q.width === 0 || q.height === 0 || cs.position === 'fixed') continue
      const bw = parseFloat(cs.borderTopWidth)
      if (cs.backgroundColor === 'rgba(0, 0, 0, 0)' && !bw && cs.boxShadow === 'none') continue
      out.push({ k: 'box', t: el.tagName.toLowerCase(), x: r(q.x - o.x), y: r(q.y - o.y), w: r(q.width), h: r(q.height), c: (bw ? 'b:' + cs.borderTopColor + ' ' : '') + cs.backgroundColor + (cs.boxShadow !== 'none' ? ' sh' : ''), f: cs.borderRadius })
    }
    return out.sort((a, b) => a.y - b.y || a.x - b.x || (a.k < b.k ? -1 : 1))
  }, id)
}
const A = await grab('astryx'), U = await grab('ui')
const fmt = (e) => e ? `${e.k} ${e.t.padEnd(14)} ${e.x},${e.y} ${e.w}x${e.h} ${e.c} ${e.f}` : '-'
for (let i = 0; i < Math.max(A.length, U.length); i++) console.log((fmt(A[i]) === fmt(U[i]) ? '= ' : '≠ ') + fmt(A[i]) + '\n     ' + fmt(U[i]))
await b.close()
