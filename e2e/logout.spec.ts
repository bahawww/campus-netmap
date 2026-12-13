// Keluar: memakai sesi baru (login lewat form), supaya sesi bersama milik worker tidak ikut terhapus.
import { test, expect, USER, PASS } from './fixtures'

test.use({ storageState: { cookies: [], origins: [] } })

test('keluar dari halaman Akun menghapus sesi', async ({ page, context }) => {
  await page.goto('/login')
  await page.locator('input[name=user]').fill(USER)
  await page.locator('input[name=pass]').fill(PASS)
  await page.locator('form button[type=submit]').click()
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 })
  expect((await context.cookies()).some((c) => c.name === 'netmap_sid')).toBe(true)

  await page.goto('/akun')
  await page.locator('a[href="/logout"]').filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/login/)
  expect((await context.cookies()).some((c) => c.name === 'netmap_sid' && c.value)).toBe(false)

  // Sesi lama tidak berlaku lagi
  await page.goto('/digital-twin')
  await expect(page).toHaveURL(/\/login/)
  expect((await page.request.get('/api/me', { maxRedirects: 0 })).status()).not.toBe(200)
})
