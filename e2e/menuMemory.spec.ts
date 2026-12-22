// Ponsel: pindah menu lalu kembali mempertahankan periode, gulir, dan gedung; kartu gedung dan lembar twin muat di layar.
import { test, expect, LTT, openTwin, waitMap, openPanel } from './fixtures'

const tab = (page: import('@playwright/test').Page, name: string) => page.getByRole('navigation', { name: 'Navigasi utama ponsel' }).getByRole('link', { name })
const top = (page: import('@playwright/test').Page) => page.evaluate(() => document.querySelector('[role=main]')!.scrollTop)

test.beforeEach(() => { test.skip(test.info().project.name !== 'mobile', 'khusus ponsel') })

test('Laporan 7 hari dan posisi gulir bertahan setelah pindah menu', async ({ page }) => {
  await page.goto('/laporan?hari=7')
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => { document.querySelector('[role=main]')!.scrollTop = 260 })
  const before = await top(page)
  expect(before).toBeGreaterThan(100)
  await tab(page, 'Perangkat').click()
  await expect(page).toHaveURL(/\/perangkat$/)
  expect(await top(page)).toBe(0)
  // Laporan hanya lewat lembar avatar; Pemantauan tidak memuat pilihan Laporan
  await tab(page, 'Pemantauan').click()
  await expect(page).toHaveURL(/\/pemantauan$/)
  await expect(page.getByRole('main').getByRole('link', { name: 'Laporan', exact: true })).toHaveCount(0)
  await page.getByRole('banner').locator('button[aria-haspopup=dialog]').last().click()
  await page.getByRole('dialog', { name: 'Menu lain' }).getByRole('link', { name: 'Laporan' }).click()
  await expect(page).toHaveURL(/\/laporan\?hari=7$/)
  await expect.poll(() => top(page)).toBe(before)
  await tab(page, 'Digital twin').click()
  await expect(page).toHaveURL(/\/digital-twin/) // Back sebelum halaman ter-commit meninggalkan Laporan, bukan twin
  await page.goBack()
  await expect(page).toHaveURL(/\/laporan\?hari=7$/)
  await expect.poll(() => top(page)).toBe(before)
})

test('Digital twin: gedung bertahan, tanpa strip di atas navbar, lembar bisa ditutup', async ({ page }) => {
  await openTwin(page, { b: LTT.id, floor: 1 })
  const gap = () => page.evaluate(() => document.querySelector('[data-vt-bottomnav]')!.getBoundingClientRect().top - document.querySelector('[data-vt-map]')!.getBoundingClientRect().bottom)
  expect(Math.abs(await gap())).toBeLessThanOrEqual(1)
  await expect(page.locator('.maplibregl-ctrl-attrib').filter({ visible: true })).toHaveCount(0)
  await openPanel(page)
  await page.getByRole('button', { name: 'Tutup panel' }).click()
  await expect.poll(async () => Math.abs(await gap())).toBeLessThanOrEqual(1)
  await tab(page, 'Perangkat').click()
  await expect(page).toHaveURL(/\/perangkat$/)
  await tab(page, 'Digital twin').click()
  await waitMap(page)
  await expect(page.locator('button[aria-label^="Lantai 2:"]').filter({ visible: true }).first()).toHaveAttribute('aria-pressed', 'true')
})
