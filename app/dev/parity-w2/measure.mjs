// Ukur paritas Astryx vs src/ui di /dev/parity-w2 (lihat docs/migration/primitives-api.md, "Paritas").
// Jalankan di image Playwright terhadap server `next start` dengan NETMAP_DEV_PAGES=1:
//   node app/dev/parity-w2/measure.mjs http://127.0.0.1:5201 [prefix...]
// Per kasus dan keadaan (rest/hover/focus), terang+gelap, penunjuk halus+kasar: bandingkan kotak pembatas
// (harus persis sama) dan piksel (potret elemen pembungkus; selisih piksel > ambang saluran dihitung).
import { chromium } from '@playwright/test'

const [, , base = 'http://127.0.0.1:5201', ...pre] = process.argv
const CH_TOL = 24 // jumlah selisih |R|+|G|+|B| di bawah ini dianggap sama (antialias teks)
const LIMIT = 1 // persen piksel beda yang lolos
const verbose = process.env.VERBOSE === '1'

const b = await chromium.launch({ args: ['--disable-lcd-text'] }) // LCD vs gris antialias bergantung lapisan komposit, bukan gaya
const cmp = await (await b.newContext()).newPage()
const diffPct = (a, c) => cmp.evaluate(async ({ a, c, tol }) => {
  const load = (s) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + s })
  const [x, y] = await Promise.all([load(a), load(c)])
  if (x.width !== y.width || x.height !== y.height) return { size: [x.width, x.height, y.width, y.height] }
  const px = (i) => { const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; const g = k.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data }
  const d1 = px(x), d2 = px(y); let n = 0; let bb = [1e9, 1e9, -1, -1]
  for (let i = 0; i < d1.length; i += 4) if (Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2]) + Math.abs(d1[i + 3] - d2[i + 3]) > tol) { n++; const q = i / 4, X = q % x.width, Y = Math.floor(q / x.width); bb = [Math.min(bb[0], X), Math.min(bb[1], Y), Math.max(bb[2], X), Math.max(bb[3], Y)] }
  return { pct: (100 * n) / (d1.length / 4), n, total: d1.length / 4, bb }
}, { a, c, tol: CH_TOL })

const rows = []
// Astryx menaikkan tipe satu tangga hanya saat (lebar < 1024 dan pointer coarse), jadi coarse diukur di dua lebar.
const CONFIGS = [['fine', 1400], ['coarse', 1000], ['coarse', 1400]]
for (const mode of ['light', 'dark']) for (const [pointer, vw] of CONFIGS) {
  const ctx = await b.newContext({ viewport: { width: vw, height: 900 }, ...(pointer === 'coarse' ? { hasTouch: true, isMobile: true } : {}), reducedMotion: 'reduce' })
  const p = await ctx.newPage()
  await p.goto(`${base}/dev/parity-w2?mode=${mode}`)
  await p.waitForSelector('[data-ready]')
  await p.waitForTimeout(400)
  const ids = await p.$$eval('[data-case][data-side="astryx"]', (els) => els.map((e) => [e.dataset.case, e.dataset.states || '']))
  for (const [id, st] of ids) {
    if (pre.length && !pre.some((x) => id.startsWith(x))) continue
    for (const state of ['rest', ...st.split(' ').filter(Boolean)]) {
      if (pointer === 'coarse' && state === 'hover') continue
      const shot = {}, box = {}
      for (const side of ['astryx', 'ui']) {
        const root = await p.$(`[data-case="${id}"][data-side="${side}"]`)
        const el = await root.$(':scope > *')
        await p.mouse.move(0, 0); await p.keyboard.press('Shift')
        if (state === 'hover') await el.hover()
        if (state === 'focus') { await p.keyboard.press('Tab'); await el.evaluate((e) => (e.querySelector('[aria-checked=true]') ?? (e.matches('button,a') ? e : e.querySelector('button,a')))?.focus()) }
        await p.waitForTimeout(state === 'rest' ? 30 : 230)
        box[side] = await el.boundingBox()
        shot[side] = (await root.screenshot()).toString('base64')
        await p.evaluate(() => document.activeElement?.blur())
      }
      const sameBox = Math.abs(box.astryx.width - box.ui.width) < 0.5 && Math.abs(box.astryx.height - box.ui.height) < 0.5
      const d = await diffPct(shot.astryx, shot.ui)
      rows.push({ id, state, mode, pointer: `${pointer}${vw}`, box: `${box.astryx.width.toFixed(1)}x${box.astryx.height.toFixed(1)} / ${box.ui.width.toFixed(1)}x${box.ui.height.toFixed(1)}`, sameBox, pct: d.pct ?? 100, sizeMismatch: !!d.size, bb: d.bb })
    }
  }
  await ctx.close()
}
await b.close()
const fail = rows.filter((r) => !r.sameBox || r.pct > LIMIT)
const worst = (k) => rows.filter((r) => r.id.startsWith(k)).reduce((m, r) => Math.max(m, r.pct), 0).toFixed(2)
const groups = [...new Set(rows.map((r) => r.id.split('/')[0]))]
console.log(`pairs=${rows.length} fail=${fail.length}`)
for (const g of groups) { const rs = rows.filter((r) => r.id.startsWith(g + '/')); console.log(`${g.padEnd(12)} pairs=${String(rs.length).padStart(3)} boxOK=${rs.filter((r) => r.sameBox).length} maxDiff%=${worst(g + '/')} fail=${rs.filter((r) => !r.sameBox || r.pct > LIMIT).length}`) }
for (const r of verbose ? rows : fail) console.log(`${r.sameBox ? ' ' : 'B'} ${r.pct.toFixed(2).padStart(6)}%  ${r.mode}/${r.pointer}/${r.state}  ${r.id}  ${r.box}${verbose ? ' bb=' + r.bb : ''}`)
