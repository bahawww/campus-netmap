// Perf: nudge 20x panah + seret pegangan 60 gerakan pada SATU ruangan (LB.02 di gedung aktif, dipilih lewat klik pil-relatif).
// Bukti valid = posisi layar pegangan geser (.cursor-move) relatif pil "Mengedit:" (acuan kamera) sebelum/sesudah; "moved" dilaporkan per fase.
// Catatan: Ctrl+A + panah TIDAK bergeser (ruangan menempel tepi denah -> ditolak), dan fokus canvas membuat maplibre ikut menggeser kamera.
import { open, enterEdit } from './lib.mjs'
const { b, p } = await open({ w: +(process.env.W || 1440), h: +(process.env.H || 900) }); await enterEdit(p); await p.waitForTimeout(3000)
const rec = () => p.evaluate(() => { window.__lt = []; window.__fr = []; let last = performance.now(); const f = (t) => { window.__fr.push(t - last); last = t; window.__raf = requestAnimationFrame(f) }; window.__raf = requestAnimationFrame(f); new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(e.duration))).observe({ type: 'longtask', buffered: false }) })
const stop = () => p.evaluate(() => { cancelAnimationFrame(window.__raf); const fr = window.__fr.slice(2).sort((a, b) => a - b); const q = (x) => fr[Math.floor(fr.length * x)]?.toFixed(1); return { frames: fr.length, p50: q(.5), p95: q(.95), max: fr.at(-1)?.toFixed(1), longtasks: window.__lt.length, longMs: Math.round(window.__lt.reduce((a, b) => a + b, 0)) } })
const pos = () => p.evaluate(() => {
  const ms = [...document.querySelectorAll('.maplibregl-marker')]
  const ref = ms.find((e) => /^Mengedit/.test(e.textContent || ''))?.getBoundingClientRect()
  const h = ms.map((e) => e.querySelector('.cursor-move')).filter(Boolean)[0]?.getBoundingClientRect()
  if (!ref || !h) return null
  return { x: +(h.x + h.width / 2 - ref.x).toFixed(1), y: +(h.y + h.height / 2 - ref.y).toFixed(1) }
})
const dist = (a, b) => (a && b ? +Math.hypot(b.x - a.x, b.y - a.y).toFixed(1) : null)
const pill = await p.getByText(/^Mengedit:/).first().boundingBox()
const dirs = [['ArrowRight', 'ArrowLeft'], ['ArrowDown', 'ArrowUp'], ['ArrowLeft', 'ArrowRight'], ['ArrowUp', 'ArrowDown']]
// cari ruangan yang bisa bergeser: klik titik-titik di dalam gedung aktif (relatif pil) sampai satu arah benar-benar menggeser pegangan
const cands = [[-25, 44], [-60, 70], [10, 70], [40, 40], [-75, 40], [60, 80], [-30, 100]]
let p0 = null, go = null
for (const [dx, dy] of cands) {
  await p.keyboard.press('Escape'); await p.mouse.click(pill.x + pill.width / 2 + dx, pill.y + pill.height + dy); await p.waitForTimeout(1200)
  await p.evaluate(() => document.activeElement?.blur()); p0 = await pos(); if (!p0) continue
  for (const d of dirs) { await p.keyboard.press(d[0]); await p.waitForTimeout(300); if (dist(p0, await pos()) > 1) { await p.keyboard.press(d[1]); await p.waitForTimeout(300); go = d; break } }
  if (go) break
}
let nudge = { selected: !!p0, movable: !!go }
if (go) {
  const s0 = await pos()
  await rec(); const t0 = Date.now()
  for (let i = 0; i < 10; i++) await p.keyboard.press(go[0])
  await p.waitForTimeout(400); const p1 = await pos()
  for (let i = 0; i < 10; i++) await p.keyboard.press(go[1])
  await p.waitForTimeout(600); const p2 = await pos()
  nudge = { selected: true, ...(await stop()), presses: 20, dir: go[0], wallMs: Date.now() - t0, pos0: s0, posAfter10: p1, posAfterBack10: p2, moved10Px: dist(s0, p1), returned: dist(s0, p2) < 1, valid: dist(s0, p1) > 5 }
}
let drag = { handle: false }
const p3 = await pos()
if (p3) {
  const h = p.locator('.maplibregl-marker .cursor-move').first(); const bb = await h.boundingBox(); const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2
  await rec(); await p.mouse.move(x, y); await p.mouse.down()
  const [ux, uy] = go ? ({ ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] })[go[0]] : [0, 1] // arah yang terbukti bebas
  for (let i = 1; i <= 60; i++) await p.mouse.move(x + ux * i * 0.6, y + uy * i * 0.6, { steps: 1 })
  await p.mouse.up(); await p.waitForTimeout(800)
  const p4 = await pos()
  drag = { handle: true, ...(await stop()), moves: 60, pos0: p3, posAfter: p4, expectedPx: 36, movedPx: dist(p3, p4), valid: dist(p3, p4) > 5 }
}
console.log(JSON.stringify({ nudge, drag, pageErrors: p.errs }))
await b.close()
