// Hitung kontrol interaktif terlihat di area editor (tanpa nav aplikasi/banner) untuk 3 keadaan + jalankan detektor tata letak di 4 viewport.
import { open, enterEdit, selectRoom } from './lib.mjs'
import { readFileSync, writeFileSync } from 'fs'
const detectSrc = readFileSync('/lp/detect.js', 'utf8')
const SEL = { button: 'button', input: 'input:not([type=hidden])', select: 'select', tab: '[role=tab], [data-tab-value]', switch: '[role=switch]', radio: '[role=radio]' }
const count = (p) => p.evaluate((SEL) => {
  const vis = (e) => { if (e.closest('nav, [role=banner], [role=navigation]')) return false; for (let n = e; n && n !== document.body; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden') return false } const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 }
  const out = {}; let all = new Set()
  for (const [k, q] of Object.entries(SEL)) { const els = [...document.querySelectorAll(q)].filter(vis); out[k] = els.length; if (k !== 'radio') els.forEach((e) => all.add(e)) }
  // button/input/select/tab/switch bisa tumpang tindih (tab = button): total unik tanpa radio
  out.totalUnik = all.size; return out
}, SEL)
const navTexts = (p) => p.evaluate(() => { const s = new Set(); document.querySelectorAll('nav, [role=banner], [role=navigation]').forEach((n) => { n.querySelectorAll('*').forEach((e) => { const t = (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 45); if (t) s.add(t) }) }); return [...s] })
const detect = async (p) => {
  const raw = await p.evaluate(`(${detectSrc})()`)
  const nav = await navTexts(p)
  const editor = raw.filter((f) => { const m = f.match(/"([^"]*)"/); return !(m && m[1] && nav.includes(m[1])) })
  const cat = (a) => a.reduce((o, f) => { const k = f.split(' ')[0]; o[k] = (o[k] || 0) + 1; return o }, {})
  return { raw: raw.length, editorFindings: editor, byCategory: cat(editor) }
}
const out = { method: 'kontrol: button, input, select, [role=tab], [role=switch] terlihat (display/visibility/ukuran>1) di luar nav/banner; totalUnik tanpa radio; 1 sampel per keadaan', controls: {}, detector: {} }
{
  const { b, p } = await open({ w: 1440, h: 900 }); await enterEdit(p); await p.waitForTimeout(3000)
  out.controls.tanpaPilihan = await count(p)
  await selectRoom(p)
  out.controls.satuRuangan = { ...(await count(p)), terpilih: await p.evaluate(() => (document.body.innerText.match(/(Ruang|Koridor|Void|Tangga)[^\n]*terpilih[^\n]*/) || [''])[0]) }
  await p.keyboard.press('Escape'); await p.keyboard.press('Control+a'); await p.waitForTimeout(1000)
  out.controls.ctrlA = { ...(await count(p)), terpilih: await p.evaluate(() => (document.body.innerText.match(/\d+ item terpilih/) || [''])[0]) }
  await b.close()
}
for (const [w, h] of [[1280, 800], [1440, 900], [1920, 1080], [390, 844]]) {
  const { b, p } = await open({ w, h }); await enterEdit(p).catch((e) => { out.detector[`${w}x${h}`] = { error: e.message.split('\n')[0] } })
  if (out.detector[`${w}x${h}`]?.error) { await b.close(); continue }
  await p.waitForTimeout(3000)
  const r = { tanpaPilihan: await detect(p) }
  if (w >= 1280) {
    await selectRoom(p); r.satuRuangan = await detect(p)
    await p.keyboard.press('Escape'); await p.keyboard.press('Control+a'); await p.waitForTimeout(1000); r.ctrlA = await detect(p)
  }
  await p.screenshot({ path: `/out/det-${w}x${h}.png` })
  out.detector[`${w}x${h}`] = r
  await b.close()
}
writeFileSync('/out/controls.json', JSON.stringify(out, null, 1))
console.log(JSON.stringify({ controls: out.controls, detector: Object.fromEntries(Object.entries(out.detector).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([s, d]) => [s, d.byCategory ?? d]))])) }))
