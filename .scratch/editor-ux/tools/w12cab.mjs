import { open, enterEdit } from './lib.mjs'
const { b, p } = await open({ theme: 'light' }); await enterEdit(p)
const head = () => p.getByRole('region', { name: 'Properti' }).first().innerText().then((t) => t.split('\n').slice(0, 2).join(' / '))
const grp = p.getByRole('treeitem', { name: /^Kabel/ }).first(); await grp.click(); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300)
const all = await p.getByRole('treeitem').allInnerTexts(); const ki = all.findIndex((t) => /^Kabel/.test(t)); console.log('rows', JSON.stringify(all.slice(ki, ki + 3)))
const cab = p.getByRole('treeitem').nth(ki + 1); console.log('baris', await cab.innerText().catch(() => 'none'))
await cab.click(); await p.waitForTimeout(900); console.log('sel', await head())
const ms = await p.locator('.maplibregl-marker-draggable').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }))
console.log('pegangan', JSON.stringify(ms))
const [x, y] = ms[Math.floor(ms.length / 2)]
await p.keyboard.press('Escape'); await p.waitForTimeout(400) // tanpa pilihan: klik kanan harus memilih kabel di bawah kursor
await p.mouse.click(x, y, { button: 'right' }); await p.waitForTimeout(500)
console.log('menu', JSON.stringify(await p.getByRole('menuitem').allTextContents()), 'sel', await head())
await p.screenshot({ path: '/out/cab-menu.png' })
console.log('errs', JSON.stringify(p.errs))
await b.close()
