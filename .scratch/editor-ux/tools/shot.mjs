import { open, enterEdit, selectRoom } from './lib.mjs'
const { b, p } = await open(); await enterEdit(p); await p.waitForTimeout(2500)
await p.screenshot({ path: '/out/s1-none.png' })
await p.getByRole('tab', { name: /Periksa/ }).click(); await p.waitForTimeout(600); await p.screenshot({ path: '/out/s2-periksa.png' })
await p.getByRole('tab', { name: /Struktur/ }).click(); await selectRoom(p); await p.waitForTimeout(800); await p.screenshot({ path: '/out/s3-room.png' })
console.log(await p.getByRole('tab').evaluateAll(t => t.map(e => { const r = e.getBoundingClientRect(); return e.getAttribute('aria-label') + '|' + e.textContent.trim() + '|' + Math.round(r.left) + '-' + Math.round(r.right) })))
await b.close()
