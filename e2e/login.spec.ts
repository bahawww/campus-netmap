// Alur masuk lewat halaman /login (HTML dari server/auth.ts), tanpa sesi bawaan fixture.
import { test, expect, USER, PASS } from './fixtures'

test.use({ storageState: { cookies: [], origins: [] } })

test('halaman tanpa sesi dialihkan ke /login', async ({ page }) => {
  await page.goto('/digital-twin')
  await expect(page).toHaveURL(/\/login/)
  await expect(page.locator('input[name=user]')).toBeVisible()
})

test('kata sandi salah ditolak, kata sandi benar masuk', async ({ page }) => {
  await page.goto('/login')
  await page.locator('input[name=user]').fill(USER)
  await page.locator('input[name=pass]').fill('bukan-sandi-yang-benar')
  await page.locator('form button[type=submit]').click()
  await expect(page.locator('#login-err')).toHaveText('Nama pengguna atau kata sandi salah')

  await page.locator('input[name=user]').fill(USER)
  await page.locator('input[name=pass]').fill(PASS)
  await page.locator('form button[type=submit]').click()
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 })

  const me = await page.request.get('/api/me')
  expect(me.ok()).toBeTruthy()
  expect(await me.json()).toMatchObject({ username: USER, role: 'admin' })
})
