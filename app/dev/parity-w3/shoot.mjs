// Paritas piksel Astryx vs src/ui. Jalankan di image Playwright, server `next dev` di :3000 (lihat README di docs/migration/primitives-api-forms.md).
//   node app/dev/parity-w3/shoot.mjs [--only=id,id] [--scheme=light|dark] [--pointer=fine|coarse] [--out=dir]
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { mkdirSync, writeFileSync } from 'node:fs'

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const only = arg('only')?.split(',')
const schemes = arg('scheme') ? [arg('scheme')] : ['light', 'dark']
const pointers = arg('pointer') ? [arg('pointer')] : ['fine', 'coarse']
const out = arg('out', '/w/.parity-out')
const base = arg('base', 'http://localhost:3000/dev/parity-w3')
const THRESH = 12 // selisih kanal per piksel (0-255) yang dihitung beda
const TARGET = 0.01

const b = await chromium.launch()
const rows = []
for (const scheme of schemes) for (const pointer of pointers) {
  const mk = async (side) => {
    const ctx = await b.newContext({ viewport: { width: 432, height: 640 }, colorScheme: scheme, hasTouch: pointer === 'coarse', isMobile: pointer === 'coarse', deviceScaleFactor: 1 })
    const p = await ctx.newPage()
    return { ctx, p, side }
  }
  const A = await mk('astryx'), U = await mk('ui')
  if (pointer === 'coarse') for (const s of [A, U]) await s.p.emulateMedia({}).catch(() => {})
  await A.p.goto(`${base}/astryx`, { waitUntil: 'networkidle' })
  await A.p.waitForSelector('[data-case]')
  const ids = await A.p.$$eval('[data-case]', (els) => els.map((e) => e.getAttribute('data-case')))
  const dir = `${out}/${scheme}-${pointer}`
  mkdirSync(dir, { recursive: true })
  for (const id of ids) {
    if (only && !only.includes(id)) continue
    const shot = async (side, S) => {
      const p = S.p
      await p.goto(`${base}/${side}?only=${id}`, { waitUntil: 'networkidle' })
      await p.waitForSelector('[data-case]')
      await p.evaluate(() => document.fonts.ready)
      const loc = p.locator(`[data-case="${id}"]`)
      const isOpen = /^(sel-.*(open|typed|empty)|ta-(open|typed|empty))/.test(id)
      if (isOpen) {
        const trig = loc.locator('button, input').first()
        await trig.click()
        const typed = { 'sel-search-typed': 'ruang 1', 'sel-search-empty': 'zzz', 'ta-typed': 'l', 'ta-empty': 'zzz' }[id]
        if (typed) await p.keyboard.type(typed)
        await p.waitForTimeout(350)
      }
      await p.mouse.move(430, 630)
      const box = await loc.boundingBox()
      const clip = isOpen ? { x: 0, y: 0, width: 432, height: 340 } : { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.ceil(box.width), height: Math.ceil(box.height) }
      const buf = await p.screenshot({ clip })
      if (isOpen) await p.keyboard.press('Escape')
      return { buf, box }
    }
    const a = await shot('astryx', A)
    const u = await shot('ui', U)
    const W = Math.max(a.box.width, u.box.width), H = Math.max(a.box.height, u.box.height)
    const sizeOk = Math.abs(a.box.width - u.box.width) < 0.6 && Math.abs(a.box.height - u.box.height) < 0.6
    const ra = await sharp(a.buf).raw().toBuffer({ resolveWithObject: true })
    const ru = await sharp(u.buf).raw().toBuffer({ resolveWithObject: true })
    const w = Math.min(ra.info.width, ru.info.width), h = Math.min(ra.info.height, ru.info.height), ch = ra.info.channels
    const diff = Buffer.alloc(w * h * 3)
    let n = 0
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ia = (y * ra.info.width + x) * ch, iu = (y * ru.info.width + x) * ru.info.channels
      let d = 0
      for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(ra.data[ia + c] - ru.data[iu + c]))
      const o = (y * w + x) * 3
      if (d > THRESH) { n++; diff[o] = 255; diff[o + 1] = 0; diff[o + 2] = 0 } else { diff[o] = diff[o + 1] = diff[o + 2] = 255 - Math.round(ra.data[ia] * 0.2) }
    }
    writeFileSync(`${dir}/${id}.astryx.png`, a.buf)
    writeFileSync(`${dir}/${id}.ui.png`, u.buf)
    await sharp(diff, { raw: { width: w, height: h, channels: 3 } }).png().toFile(`${dir}/${id}.diff.png`)
    const pct = n / (w * h)
    rows.push({ scheme, pointer, id, a: `${a.box.width}x${a.box.height}`, u: `${u.box.width}x${u.box.height}`, sizeOk, pct })
  }
  await A.ctx.close(); await U.ctx.close()
}
await b.close()
for (const r of rows) console.log(`${r.pct <= TARGET && r.sizeOk ? 'ok  ' : 'FAIL'} ${r.scheme.padEnd(5)} ${r.pointer.padEnd(6)} ${r.id.padEnd(22)} ${(r.pct * 100).toFixed(2).padStart(6)}%  astryx ${r.a}  ui ${r.u}${r.sizeOk ? '' : '  SIZE'}`)
const bad = rows.filter((r) => r.pct > TARGET || !r.sizeOk)
console.log(`\n${rows.length - bad.length}/${rows.length} ok (<=${TARGET * 100}% dan ukuran sama, ambang kanal ${THRESH})`)
