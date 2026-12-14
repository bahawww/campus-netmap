// Pemilik (14 Des 2026): label tab dan filter di ponsel tidak boleh terpotong ("Log aktivita", "Semua 1…", "Ditangan…").
import { test, expect } from './fixtures'

// Elemen teks yang terpotong: lebar isi melebihi kotaknya, atau kotaknya keluar dari layar
const clipped = (s: string) => [...document.querySelectorAll(s)].flatMap((root) =>
  [root, ...root.querySelectorAll('*')].filter((el) => {
    const r = el.getBoundingClientRect()
    if (!r.width || !(el as HTMLElement).innerText?.trim()) return false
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

// Toast alarm kritis menetap sampai ditangani: harus pendek (pesan satu baris) dan tetap di dalam layar
test('toast alarm kritis ringkas dan di dalam layar', async ({ page }) => {
  await page.route('**/api/notifications', (r) => r.fulfill({ json: { items: [{
    id: 9001, t: Date.now(), kind: 'alarm', title: 'Router 14 mati', body: null, device: null, alarm_id: 9001, read: false, snoozed: null,
    state: 'open', critical: true, affected: 8, where: 'GKT · Lantai 8',
  }], channels: null } }))
  await page.goto('/perangkat')
  const toast = page.locator('[data-sticky]').first()
  await expect(toast).toBeVisible({ timeout: 15_000 })
  await expect(toast.getByRole('button', { name: 'Tunda' })).toBeVisible()
  const box = await page.evaluate(() => {
    const el = document.querySelector('[data-sticky]')!
    let card = el as HTMLElement
    while (card.parentElement && card.parentElement.getBoundingClientRect().height < 200 && card.parentElement !== document.body) card = card.parentElement
    const r = card.getBoundingClientRect(), msg = el.firstElementChild as HTMLElement
    return { h: r.height, left: r.left, right: r.right, vw: innerWidth, msgH: msg.getBoundingClientRect().height, title: msg.title }
  })
  expect(box.left).toBeGreaterThanOrEqual(0)
  expect(box.right).toBeLessThanOrEqual(box.vw)
  expect(box.msgH).toBeLessThan(30) // satu baris
  expect(box.title).toContain('8 perangkat ikut terputus')
  expect(box.h).toBeLessThan(96)
})
