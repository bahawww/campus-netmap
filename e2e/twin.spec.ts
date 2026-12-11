// Digital twin: buka dari navigasi, ganti lantai, cari perangkat.
import { test, expect, LTT, openTwin, waitMap, isMobile, visibleButton } from './fixtures'

test('buka digital twin dari navigasi', async ({ page }) => {
  await page.goto('/')
  await page.locator('a[href="/digital-twin"]').filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/digital-twin/)
  await waitMap(page)
})

test('ganti lantai gedung LTT', async ({ page }) => {
  await openTwin(page, { b: LTT.id, floor: 0 })
  const lantai1 = page.locator('button[aria-label^="Lantai 1:"]').filter({ visible: true }).first()
  const lantai2 = page.locator('button[aria-label^="Lantai 2:"]').filter({ visible: true }).first()
  await expect(lantai1).toHaveAttribute('aria-pressed', 'true')
  await lantai2.click()
  await expect(lantai2).toHaveAttribute('aria-pressed', 'true')
  await expect(lantai1).toHaveAttribute('aria-pressed', 'false')
  await waitMap(page)
})

test('cari perangkat lalu tampil di peta', async ({ page }) => {
  await openTwin(page, { b: LTT.id, floor: 0 })
  // Ponsel: panel bawah mulai di posisi intip, kolom cari baru terlihat setelah panel diperluas
  if (isMobile(page)) await visibleButton(page, 'Perluas panel').click()
  const cari = page.getByRole('searchbox', { name: 'Cari perangkat, IP, MAC, atau ruangan' }).filter({ visible: true }).first()
  await cari.fill('AP 6')
  // Data seed punya beberapa perangkat dengan IP sama, jadi cari lewat nama lalu pilih baris
  // yang memuat nama dan IP yang tepat. Teks baris tergabung tanpa spasi ("AP 610.0.1.13"),
  // jadi cocokkan dua bagian itu terpisah, bukan dengan satu regex.
  const hit = page.locator('[id^="search-hit-"]').filter({ hasText: 'AP 6' }).filter({ hasText: '10.0.1.13' })
  await expect(hit).toHaveCount(1)
  await hit.click()
  // Popup peta menampilkan nama perangkat terpilih (desktop dan ponsel)
  await expect(page.locator('.maplibregl-popup')).toContainText('AP 6')
  if (!isMobile(page)) await expect(page.getByRole('region', { name: 'Detail perangkat' })).toBeVisible()
})
