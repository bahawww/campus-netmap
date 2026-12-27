// W12: menu klik kanan di kabel & pintu, klik dua kali label perangkat, Enter->Properti, klik dua kali 3D.
import { open, enterEdit } from './lib.mjs'
const { b, p } = await open({ theme: 'light' }); await enterEdit(p)
const log = []
const ae = () => p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return 'BODY'; return `${e.tagName.toLowerCase()}[${e.getAttribute('role') || ''}] ${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 40)}` })
const head = () => p.getByRole('region', { name: 'Properti' }).first().innerText().then((t) => t.split('\n').slice(0, 2).join(' / '))
const items = () => p.getByRole('menuitem').allTextContents().then((a) => a.map((x) => x.replace(/(Ctrl|Shift|Alt|DEL|F2|PGUP|[A-Z]$).*/, '').trim()))
const pill = await p.getByText(/^Mengedit:/).first().boundingBox()
const kx = pill.x + pill.width / 2 - 25, ky = pill.y + pill.height + 44
await p.keyboard.press('Escape'); await p.mouse.click(kx, ky); await p.waitForTimeout(900)
log.push('kiri di titik kabel: ' + await head())
await p.mouse.click(kx, ky, { button: 'right' }); await p.waitForTimeout(500)
log.push('menu kabel: ' + JSON.stringify(await items())); await p.screenshot({ path: '/out/feat-menu-kabel.png' }); await p.keyboard.press('Escape')
// pintu: buka grup Pintu & tangga di Lapisan, pilih pintu pertama, klik kanan di pusat kanvas tidak dipakai -> Shift+F10 di kanvas
const grp = p.getByRole('treeitem', { name: /^Pintu/ }).first(); await grp.click(); await p.waitForTimeout(200)
if ((await grp.getAttribute('aria-expanded')) === 'false') await p.keyboard.press('ArrowRight')
await p.waitForTimeout(300)
const door = p.getByRole('treeitem', { name: /^Pintu \d/ }).first()
log.push('baris pintu: ' + (await door.count()))
if (await door.count()) {
  await door.click(); await p.waitForTimeout(900); log.push('pintu terpilih: ' + await head())
  await p.locator('canvas.maplibregl-canvas').focus(); await p.keyboard.press('Shift+F10'); await p.waitForTimeout(400)
  log.push('menu pintu (Shift+F10): ' + JSON.stringify(await items()))
  const mb = await p.getByRole('menu').boundingBox(); await p.keyboard.press('Escape')
  // klik kanan di posisi menu = pusat pilihan bila pintu dihitung; bila tidak, pusat kanvas
  await p.mouse.click(mb.x + 1, mb.y + 1, { button: 'right' }); await p.waitForTimeout(400)
  log.push('menu pintu (klik kanan): ' + JSON.stringify(await items()) + ' sel=' + await head()); await p.screenshot({ path: '/out/feat-menu-pintu.png' }); await p.keyboard.press('Escape')
}
// Enter di peta -> isian pertama Properti
await p.locator('canvas.maplibregl-canvas').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(300); log.push('Enter di peta -> ' + await ae()); await p.keyboard.press('Escape'); log.push('Esc -> ' + await ae())
// klik dua kali label perangkat: posisi perangkat dari Shift+F10 (menu dibuka di pusat pilihan)
const dev = p.getByRole('treeitem', { name: /^AP 7/ }).first()
if (await dev.count()) {
  await dev.click(); await p.waitForTimeout(900)
  await p.locator('canvas.maplibregl-canvas').focus(); await p.keyboard.press('Shift+F10'); await p.waitForTimeout(300)
  const mb = await p.getByRole('menu').boundingBox(); await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  for (const dy of [0, 12, 18]) { // ikon di titik, label di bawahnya
    await p.mouse.dblclick(mb.x, mb.y + dy); await p.waitForTimeout(600)
    const a = await ae(); log.push(`dblclick dy=${dy} -> ${a} sel=${await head()}`)
    if (/input/.test(a)) { await p.screenshot({ path: '/out/feat-dbl-device.png' }); await p.keyboard.press('Escape'); break }
    await p.keyboard.press('Escape')
  }
}
const e0 = p.errs.length
const b3 = p.getByRole('button', { name: /^3D$/ })
if (await b3.count()) { await b3.first().click(); await p.waitForTimeout(3500); const c = await p.locator('canvas.maplibregl-canvas').boundingBox(); await p.mouse.dblclick(c.x + c.width / 2, c.y + c.height / 2); await p.waitForTimeout(900); log.push('3D dblclick -> ' + await ae() + ' errs=' + (p.errs.length - e0)); await p.screenshot({ path: '/out/feat-3d.png' }) }
log.push('errs: ' + JSON.stringify(p.errs))
console.log(log.join('\n'))
await b.close()
