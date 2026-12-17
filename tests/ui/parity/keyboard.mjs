// Uji papan ketik di Chromium sungguhan untuk primitif src/ui (lib=ui): Esc, jebakan fokus, panah menu/palet. Gagal = exit 1.
import { chromium, request } from '@playwright/test'
import assert from 'node:assert/strict'

const BASE = process.env.BASE ?? 'http://127.0.0.1:5194'
const api = await request.newContext({ baseURL: BASE })
await api.post('/login', { form: { user: process.env.E2E_USER, pass: process.env.E2E_PASS }, maxRedirects: 0 })
const storageState = await api.storageState()
const b = await chromium.launch()
const go = async (s, vp = { width: 1440, height: 900 }) => {
  const ctx = await b.newContext({ viewport: vp, storageState, reducedMotion: 'reduce' })
  const p = await ctx.newPage()
  await p.goto(`${BASE}/dev/parity-w4?s=${s}&lib=ui`)
  await p.waitForTimeout(600)
  return p
}
const active = (p) => p.evaluate(() => document.activeElement?.textContent?.trim() ?? document.activeElement?.tagName)
const isActive = (p, t) => p.waitForFunction((t) => document.activeElement?.textContent?.trim() === t, t, { timeout: 3000 })
let n = 0
const ok = (m) => console.log(`ok ${++n} ${m}`)

// Popover: buka, fokus masuk, Esc menutup dan fokus kembali
let p = await go('popover-end')
const trig = p.getByRole('button', { name: 'Buka popover' })
await trig.click()
await p.getByRole('dialog', { name: 'Periksa denah' }).waitFor()
assert.equal(await p.evaluate(() => !!document.activeElement?.closest('[role=dialog]')), true); ok('popover: fokus masuk')
await p.keyboard.press('Escape')
await p.getByRole('dialog').waitFor({ state: 'detached' })
await isActive(p, 'Buka popover'); ok('popover: Esc menutup, fokus kembali ke pemicu')
await p.getByRole('button', { name: 'Buka popover' }).click()
await p.getByRole('dialog').waitFor()
await p.waitForTimeout(300)
await p.mouse.click(200, 600)
await p.getByRole('dialog').waitFor({ state: 'detached' }); ok('popover: klik di luar menutup')

// Menu: panah, Enter memilih (centang pindah), Esc
p = await go('menu-end')
await p.getByRole('button', { name: /Urut/ }).focus()
await p.keyboard.press('ArrowDown')
await p.getByRole('menu').waitFor()
await isActive(p, 'Nama✓'); ok('menu: ArrowDown membuka dan menyorot item pertama')
await p.keyboard.press('ArrowDown')
await isActive(p, 'Status'); ok('menu: ArrowDown pindah')
await p.keyboard.press('ArrowDown')
await isActive(p, 'Naik'); ok('menu: item mati dilewati')
await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter')
await p.getByRole('menu').waitFor({ state: 'detached' })
await p.getByRole('button', { name: /Urut/ }).press('Enter')
await p.getByRole('menu').waitFor()
await isActive(p, 'Nama✓'); ok('menu: Enter memilih dan menutup')
await p.keyboard.press('Escape')
await p.getByRole('menu').waitFor({ state: 'detached' })
await isActive(p, 'Urut: Nama'); ok('menu: Esc menutup, fokus kembali')

// Lembar bawah (ponsel): jebakan fokus + Esc
p = await go('sheet-62', { width: 390, height: 844 })
await p.getByRole('button', { name: 'Buka lembar' }).click()
const sheet = p.getByRole('dialog', { name: 'Notifikasi' })
await sheet.waitFor()
for (let i = 0; i < 4; i++) { await p.keyboard.press('Tab'); assert.equal(await p.evaluate(() => !!document.activeElement?.closest('[role=dialog]') || document.activeElement === document.body), true) }
ok('lembar: Tab tidak keluar dari dialog')
await p.keyboard.press('Escape')
await sheet.waitFor({ state: 'detached' }); ok('lembar: Esc menutup')

// Palet: ketik, panah, Enter, Esc
p = await go('palette')
const input = p.getByRole('combobox')
await input.waitFor()
assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('role')), 'combobox'); ok('palet: fokus awal di isian')
await input.fill('s')
assert.equal(await p.getByRole('option').count(), 2)
await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown')
assert.equal(await p.getByRole('option').nth(1).getAttribute('aria-selected'), 'true'); ok('palet: panah bawah menyorot')
assert.equal(await input.getAttribute('aria-activedescendant'), await p.getByRole('option').nth(1).getAttribute('id'))
await p.keyboard.press('Enter')
assert.equal(await p.getByTestId('picked').textContent(), 'c'); ok('palet: Enter memilih item tersorot')
p = await go('palette')
await p.keyboard.press('Escape')
await p.getByRole('dialog').waitFor({ state: 'detached' }); ok('palet: Esc menutup')
await b.close()
