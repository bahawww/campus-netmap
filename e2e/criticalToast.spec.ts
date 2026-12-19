// Toast alarm kritis (mockup notif-toast-light-1440 / -390). Desktop: melayang di kanan bawah, tapi tidak boleh membuat
// kontrol tak tercapai: kontrol yang tertutup harus bisa digulir keluar dari bawahnya, atau naik di atasnya (kontrol peta).
// Ponsel: ikut alur di bawah header, jadi tidak menutupi apa pun. Tunda dan Tutup menghilangkan toast.
import { test, expect, type Page } from './fixtures'

const critical = (page: Page) => page.route('**/api/notifications', (r) => r.fulfill({ json: { items: [{
  id: 9001, t: Date.now(), kind: 'alarm', title: 'Router 14 mati', body: null, device: null, alarm_id: 9001, read: false, snoozed: null,
  state: 'open', critical: true, affected: 8, where: 'GKT · Lantai 8',
}], channels: null } }))

// Kontrol yang beririsan dengan kotak toast dan tidak bisa digulir keluar dari bawahnya (sisa gulir semua leluhur kurang).
const unreachable = () => {
  const toast = document.querySelector('[data-critical]')!.getBoundingClientRect()
  const hit = (r: DOMRect) => r.right > toast.left && r.left < toast.right && r.bottom > toast.top && r.top < toast.bottom
  const out: string[] = []
  for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [role="button"], [role="option"], [role="radio"]')) {
    if (el.closest('[data-critical], [aria-hidden="true"], [inert]')) continue
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || cs.visibility === 'hidden') continue
    if (!hit(r)) continue
    // Sisa gulir ke bawah dari semua leluhur yang bergulir (termasuk dokumen)
    let room = 0
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) room += p.scrollHeight - p.clientHeight - p.scrollTop
    }
    const se = document.scrollingElement!
    room += se.scrollHeight - se.clientHeight - se.scrollTop
    if (r.bottom - room > toast.top - 1) out.push(`${el.getAttribute('aria-label') ?? el.innerText.trim().slice(0, 40)} @ ${Math.round(r.x)},${Math.round(r.y)}`)
  }
  return out
}

for (const path of ['/', '/alarm', '/akses', '/perangkat', '/laporan', '/digital-twin', '/digital-twin?view=topologi']) {
  test(`toast kritis tidak membuat kontrol tak tercapai: ${path}`, async ({ page }) => {
    await critical(page)
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    const card = page.locator('[data-critical]')
    await expect(card).toBeVisible({ timeout: 15_000 })
    // ResizeObserver mengisi tinggi toast; tunggu dua frame supaya ruang gulir dan kontrol peta sudah bergeser
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    expect(await page.evaluate(unreachable)).toEqual([])
  })
}

test('panel notifikasi desktop: toast disembunyikan selama panel terbuka', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'ponsel memakai halaman notifikasi')
  await critical(page)
  await page.goto('/perangkat')
  const card = page.locator('[data-critical]')
  await expect(card).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: /^Notifikasi/ }).click()
  await expect(page.getByRole('dialog', { name: 'Notifikasi' })).toBeVisible()
  await expect(card).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(card).toBeVisible()
})

test('Tunda 1 jam menghilangkan toast', async ({ page }) => {
  await critical(page)
  await page.route('**/api/notifications/9001/snooze', (r) => r.fulfill({ json: { ok: true } }))
  await page.goto('/perangkat')
  const card = page.locator('[data-critical]')
  await expect(card).toBeVisible({ timeout: 15_000 })
  await card.getByRole('button', { name: 'Tunda 1 jam' }).click()
  await expect(card).toHaveCount(0)
})

test('Tutup menghilangkan toast', async ({ page }) => {
  await critical(page)
  await page.goto('/perangkat')
  const card = page.locator('[data-critical]')
  await expect(card).toBeVisible({ timeout: 15_000 })
  await card.getByRole('button', { name: 'Tutup' }).click()
  await expect(card).toHaveCount(0)
})
