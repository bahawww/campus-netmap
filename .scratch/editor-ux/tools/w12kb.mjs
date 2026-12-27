// W12: alur keyboard saja + verifikasi perilaku (menu kabel/pintu, Enter->Properti, klik dua kali label, 3D).
import { open } from './lib.mjs'
const theme = process.env.THEME || 'dark'
const { b, p } = await open({ theme })
const log = []
const ae = () => p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return 'BODY'; return `${e.tagName.toLowerCase()}[${e.getAttribute('role') || ''}] ${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 40)}` })
const lvl = () => p.evaluate(() => document.body.innerText.match(/Lapisan · ([^\n]*)/)?.[1])
const step = async (n) => { log.push(`${n} -> ${await ae()} @${await lvl()}`) }
const shot = (n) => p.screenshot({ path: `/out/kb-${theme}-${n}.png` })
// 1 masuk edit via keyboard
await p.getByRole('button', { name: /^Edit/ }).first().focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(3000); await step('enter-edit'); await p.keyboard.press('Escape')
// 2 Tab sampai masuk dok (role=toolbar)
let inDock = false
for (let i = 0; i < 80 && !inDock; i++) { await p.keyboard.press('Tab'); inDock = await p.evaluate(() => !!document.activeElement?.closest('[role=toolbar]')) }
await step('dock'); await shot('dock-focus')
for (let i = 0; i < 12; i++) { const t = await ae(); if (/Ruangan|Kotak|rect/i.test(t)) break; await p.keyboard.press('ArrowRight') }
await step('dock-ruangan'); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await step('tool-chosen')
log.push('tool=' + await p.evaluate(() => document.querySelector('[role=toolbar] [aria-pressed=true]')?.getAttribute('aria-label')))
// 3 sudut pertama: belum ada cara keyboard -> satu klik mouse (dicatat sebagai celah)
const c = await p.locator('canvas.maplibregl-canvas').boundingBox()
{ const r = await p.getByText(/^Mengedit:/).first().boundingBox(); await p.mouse.move(r.x + r.width / 2 - 45, r.y + r.height + 60); await p.mouse.down(); await p.mouse.up(); await p.mouse.move(r.x + r.width / 2 + 10, r.y + r.height + 90); await p.waitForTimeout(300) }
await p.keyboard.type('5x3'); await p.keyboard.press('Enter'); await p.waitForTimeout(1200); await step('after-draw')
await shot('drawn')
// 4 Enter -> isian pertama Properti
log.push('hud: ' + await p.evaluate(() => [...document.querySelectorAll('[role=status]')].map((e) => e.textContent).join(' | ').slice(0, 120)))
await p.keyboard.press('Enter'); await p.waitForTimeout(400); await step('enter-props'); await shot('enter-props')
await p.keyboard.press('Control+a'); await p.keyboard.type('KBTEST'); await p.keyboard.press('Tab'); await p.waitForTimeout(300); await step('typed-name')
await p.keyboard.press('Escape'); await p.waitForTimeout(300); await step('esc-to-map')
log.push('tree has KBTEST: ' + await p.locator('[role=treeitem]', { hasText: 'KBTEST' }).count())
// 5 menu konteks keyboard -> Hapus
await step('pre-f10'); await p.keyboard.down('Shift'); await p.keyboard.down('F10'); await step('f10-down'); await p.keyboard.up('F10'); await p.keyboard.up('Shift'); await p.waitForTimeout(400); await step('shift-f10'); await shot('menu-kb')
await p.keyboard.press('End'); await step('menu-end'); await p.keyboard.press('Enter'); await p.waitForTimeout(600); await step('after-delete')
log.push('tree has KBTEST after delete: ' + await p.locator('[role=treeitem]', { hasText: 'KBTEST' }).count())
// 6 menu klik kanan di kabel (klik kiri pilih, kanan buka)
const pill = await p.getByText(/^Mengedit:/).first().boundingBox()
const kx = pill.x + pill.width / 2 - 25, ky = pill.y + pill.height + 44
await p.keyboard.press('Escape'); await p.mouse.click(kx, ky); await p.waitForTimeout(800)
await p.mouse.click(kx, ky, { button: 'right' }); await p.waitForTimeout(500)
log.push('menu kabel: ' + JSON.stringify(await p.getByRole('menuitem').allTextContents())); await shot('menu-kabel'); await p.keyboard.press('Escape')
// 7 pintu via pohon + klik kanan di posisinya (posisi dari Shift+F10 tidak dipakai: pintu tidak dihitung) -> Shift+F10
const grp = p.locator('[role=treeitem]', { hasText: /^Pintu/ }).first(); await grp.click(); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300)
const door = p.locator('[role=treeitem][aria-level="2"]').filter({ hasText: /pintu|tangga/i }).first()
log.push('door row: ' + (await door.count() ? await door.textContent() : 'none'))
if (await door.count()) { await door.click(); await p.waitForTimeout(500); await p.locator('canvas.maplibregl-canvas').focus(); await p.keyboard.press('Shift+F10'); await p.waitForTimeout(400); log.push('menu pintu: ' + JSON.stringify(await p.getByRole('menuitem').allTextContents())); await shot('menu-pintu'); await p.keyboard.press('Escape') }
// 8 klik dua kali label perangkat -> ganti nama
const dev = p.locator('[role=treeitem]').filter({ hasText: /^AP\s?7/ }).first()
if (await dev.count()) {
  await dev.click(); await p.waitForTimeout(500); await p.locator('canvas.maplibregl-canvas').focus(); await p.keyboard.press('Shift+F10'); await p.waitForTimeout(300)
  const mb = await p.getByRole('menu').boundingBox(); await p.keyboard.press('Escape')
  await p.mouse.dblclick(mb.x - 1, mb.y - 1); await p.waitForTimeout(600); await step('dblclick-device'); await shot('dbl-device')
  await p.keyboard.press('Escape')
}
// 9 3D: klik dua kali tidak error
const e0 = p.errs.length
const b3 = p.getByRole('button', { name: /^3D$/ }); if (await b3.count()) { await b3.first().click(); await p.waitForTimeout(3000); await p.mouse.dblclick(c.x + c.width / 2, c.y + c.height / 2); await p.waitForTimeout(800); await step('dblclick-3d'); await shot('dbl-3d') }
log.push('errs 3D: ' + (p.errs.length - e0)); log.push('errs: ' + JSON.stringify(p.errs))
console.log(log.join('\n'))
await b.close()
