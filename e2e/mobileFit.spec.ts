// Pemilik (14 Des 2026): label tab dan filter di ponsel tidak boleh terpotong ("Log aktivita", "Semua 1…", "Ditangan…").
import { test, expect } from './fixtures'

// Elemen teks yang terpotong: lebar isi melebihi kotaknya, atau kotaknya keluar dari layar
const clipped = (s: string) => [...document.querySelectorAll(s)].flatMap((root) =>
  [root, ...root.querySelectorAll('*')].filter((el) => {
    const r = el.getBoundingClientRect()
    if (!r.width || !(el as HTMLElement).innerText?.trim()) return false
    // Baris chip filter (>3 segmen) digeser horizontal menurut spesifikasi: chip boleh keluar layar, teks di dalam chip tidak boleh terpotong
    const inChips = el.closest('[data-chiprow]')
    if (inChips) return el !== root && el.scrollWidth > el.clientWidth + 1
    return el.scrollWidth > el.clientWidth + 1 || r.right > innerWidth + 0.5 || r.left < -0.5
  }).map((el) => (el as HTMLElement).innerText.trim()))

for (const [path, sel] of [['/akses', '[role=tablist]'], ['/alarm', '[role=tablist], [role=radiogroup]']] as const) {
  test(`ponsel: tab/filter ${path} tidak terpotong`, async ({ page }) => {
    test.skip(test.info().project.name !== 'mobile', 'khusus ponsel')
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    await expect(page.locator(sel.split(',')[0]).first()).toBeVisible()
    // Server tes nyaris tanpa alarm (hitungan 0); live punya ratusan. Ukur dengan angka tiga digit seperti live.
    await page.evaluate((s) => document.querySelectorAll(s).forEach((root) => {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeValue = n.nodeValue!.replace(/\d+/g, '188')
    }), sel)
    expect(await page.evaluate(clipped, sel)).toEqual([])
  })
}

// Alarm kritis = kapsul di bilah atas (tidak menggeser/menutupi isi); ketuk membuka popover tertambat dengan pesan utuh
// (membungkus, tanpa elipsis) yang tetap di dalam layar dan di atas navbar bawah
test('kapsul alarm kritis: popover utuh, di dalam layar, tidak menutupi navigasi', async ({ page }) => {
  await page.route('**/api/notifications', (r) => r.fulfill({ json: { items: [{
    id: 9001, t: Date.now(), kind: 'alarm', title: 'Router 14 mati', body: null, device: null, alarm_id: 9001, read: false, snoozed: null,
    state: 'open', critical: true, affected: 8, where: 'GKT · Lantai 8',
  }], channels: null } }))
  await page.goto('/perangkat')
  const capsule = page.locator('[data-critical]')
  await expect(capsule).toBeVisible({ timeout: 15_000 })
  const top = await capsule.boundingBox()
  expect(top!.y).toBeLessThan(64) // di bilah atas, bukan di alur halaman
  await capsule.click()
  const card = page.locator('[data-sticky]').first()
  await expect(card).toBeVisible()
  await expect(card.getByRole('button', { name: 'Tunda 1 jam' })).toBeVisible()
  await expect(card).toContainText('8 perangkat ikut terputus · GKT · Lantai 8')
  const box = await page.evaluate(() => {
    const el = document.querySelector('[data-sticky]') as HTMLElement
    const r = el.getBoundingClientRect()
    const clipped = [el, ...el.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').length
    const nav = document.querySelector('nav[aria-label="Navigasi utama ponsel"]')?.getBoundingClientRect()
    return { left: r.left, right: r.right, bottom: r.bottom, vw: innerWidth, clipped, navTop: nav && nav.height ? nav.top : null }
  })
  expect(box.left).toBeGreaterThanOrEqual(0)
  expect(box.right).toBeLessThanOrEqual(box.vw)
  expect(box.clipped).toBe(0)
  if (box.navTop !== null) expect(box.bottom).toBeLessThanOrEqual(box.navTop)
})
