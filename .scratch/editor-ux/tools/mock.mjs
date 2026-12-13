import { chromium } from 'playwright'
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1500, height: 900 } })
await p.goto('file:///m/editor-mockup.html'); await p.waitForTimeout(1500)
const fr = p.locator('.frame-wrap'); await fr.nth(0).screenshot({ path: '/m/v1.png' }); await fr.nth(1).screenshot({ path: '/m/v2.png' }); await p.locator('.phone').screenshot({ path: '/m/v3.png' })
await b.close()
