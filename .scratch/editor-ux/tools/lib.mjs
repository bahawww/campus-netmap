// Pustaka bersama harness: login, pembungkus mouse/keyboard berpenghitung, mulai mode edit.
import { chromium } from 'playwright'
import { readFileSync } from 'fs'
export const B = process.env.BASE_URL
export const PASS = readFileSync('/secret/labpass', 'utf8').trim()
export async function open({ w = 1440, h = 900, theme = 'light' } = {}) {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' })
  await ctx.addInitScript((t) => localStorage.setItem('netmap-theme', t), theme)
  const p = await ctx.newPage()
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message))
  await p.goto(B + '/login'); await p.fill('input[name=user]', 'uilab'); await p.fill('input[name=pass]', PASS)
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('form button')])
  await p.goto(B + '/digital-twin'); await p.waitForTimeout(4000)
  return { b, ctx, p }
}
export async function enterEdit(p) {
  await p.getByRole('button', { name: /^Edit/ }).first().click(); await p.waitForTimeout(3000)
}
// Penghitung: klik = mouse.click/down; ketukan = tiap karakter keyboard; jarak = piksel jalur kursor.
export function counted(p) {
  const s = { clicks: 0, keys: 0, dist: 0 }; let last = null
  const m = p.mouse, k = p.keyboard
  const mv = (x, y) => { if (last) s.dist += Math.hypot(x - last[0], y - last[1]); last = [x, y] }
  const api = {
    s,
    reset() { s.clicks = 0; s.keys = 0; s.dist = 0; last = null },
    async move(x, y, o) { mv(x, y); return m.move(x, y, o) },
    async click(x, y, o) { mv(x, y); s.clicks++; return m.click(x, y, o) },
    async down() { s.clicks++; return m.down() },
    async up() { return m.up() },
    async press(key) { s.keys++; return k.press(key) },
    async type(t) { s.keys += [...t].length; return k.type(t) },
    // klik elemen lewat pusatnya (jalur kursor tercatat)
    async clickEl(loc, o) {
      await loc.first().scrollIntoViewIfNeeded(); const bb = await loc.first().boundingBox()
      if (!bb) throw new Error('tanpa kotak: ' + loc)
      return api.click(bb.x + bb.width / 2, bb.y + bb.height / 2, o)
    },
    async fill(loc, text) { await api.clickEl(loc); await p.keyboard.press('Control+a'); s.keys++; await api.type(text) },
    snap() { return { ...s, dist: Math.round(s.dist) } },
  }
  return api
}
export const mapBox = (p) => p.locator('canvas.maplibregl-canvas').boundingBox()
// Pilih satu ruangan di gedung aktif: klik titik-titik relatif pil "Mengedit:" sampai inspektor "Ruang/Koridor terpilih" muncul.
export async function selectRoom(p) {
  const pill = await p.getByText(/^Mengedit:/).first().boundingBox()
  for (const [dx, dy] of [[-25, 44], [-60, 70], [10, 70], [40, 40], [-75, 40], [60, 80], [-30, 100]]) {
    await p.keyboard.press('Escape'); await p.mouse.click(pill.x + pill.width / 2 + dx, pill.y + pill.height + dy); await p.waitForTimeout(1200)
    if (await p.getByText(/(Ruang|Koridor) terpilih/).count()) return true
  }
  return false
}
