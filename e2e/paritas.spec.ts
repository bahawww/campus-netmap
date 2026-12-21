// Paritas tampilan dengan alpha (sistem gaya lama, 0abc98a) untuk isu paritas terbuka migrasi Tailwind:
// - ukuran konsol perangkat, ikon cari/urut, dan facet Perangkat (bukan bug ukuran; penjaga regresi)
// - Selector "Sambung ke" bergrup per lantai, panelnya tidak keluar layar; "Preset model" menampilkan placeholder
// - token B (redesign): chrome peta padat tanpa kaca. Pil lokasi dan kartu detail berlatar permukaan penuh (alfa 1), tanpa backdrop-filter
//   (lihat tests/palette.test.ts "token B: chrome padat")
// Tidak mengubah data peta (editor dibuka tanpa menyimpan perubahan).
import { test, expect, LTT, openTwin, enterEditor, isMobile, visibleButton, type Page, type Pt } from './fixtures'

const SW2: Pt = [110.43473174497689, -7.053792290976176] // Switch 2 (SW-2), lantai 1 LTT

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).filter({ visible: true }).first().boundingBox()
  expect(b, `${selector} tidak terlihat`).not.toBeNull()
  return b!
}

test('Perangkat: konsol, ikon, dan facet berukuran wajar', async ({ page }) => {
  const vp = page.viewportSize()!
  await page.goto('/perangkat')
  // Kolom cari daftar: placeholder "Cari hostname" (desktop); nama aksesibel sama di desktop dan ponsel
  const search = page.getByRole('searchbox', { name: 'Cari hostname, IP, atau ruang' }).filter({ visible: true }).first()
  await expect(search).toBeVisible()
  // ikon kaca pembesar di kolom cari dan panah di tombol urut: 16 px (desktop) / 20 px (sentuh), bukan ratusan piksel
  const icon = (await search.locator('xpath=..').locator('svg').first().boundingBox())!
  expect(icon.width).toBeLessThanOrEqual(20)
  expect(icon.height).toBeLessThanOrEqual(20)
  const sort = page.getByRole('button', { name: /^Urut:/ }).filter({ visible: true })
  if (await sort.count()) {
    const s = (await sort.first().locator('svg').first().boundingBox())!
    expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(20)
  }

  if (!isMobile(page)) {
    await page.getByRole('button', { name: /^Jenis/ }).filter({ visible: true }).first().click()
    const facet = page.getByRole('dialog', { name: 'Saring jenis' })
    await expect(facet).toBeVisible()
    const f = (await facet.boundingBox())!
    expect(f.height).toBeLessThan(400)
    expect(f.width).toBeLessThan(400)
    await page.keyboard.press('Escape')
  }

  await page.goto('/perangkat/SW-1?tab=konsol')
  const log = page.getByRole('log')
  await expect(log).toBeVisible({ timeout: 20_000 })
  const l = (await log.boundingBox())!
  const term = await box(page, '[aria-label^="Keluaran konsol"]')
  if (isMobile(page)) expect(l.height).toBeLessThanOrEqual(Math.ceil(vp.height / 2) + 1)
  else expect(Math.round(l.height)).toBe(420)
  expect(term.height).toBeLessThan(l.height + 120) // kepala + kaki
  expect(term.width).toBeLessThanOrEqual(vp.width)
  // Ikon perintah 16 px hanya di desktop; di HP perintah tampil sebagai chip teks tanpa ikon
  if (!isMobile(page)) expect((await box(page, '[aria-label="Diagnosis cepat"] svg')).width).toBe(16)
})

test.describe('peta (desktop)', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 1440) < 701, 'panel inspektur dan pil judul hanya di desktop')

  test('chrome peta padat (token B): pil lokasi dan kartu detail tanpa kaca', async ({ page }) => {
    await openTwin(page, { b: LTT.id, floor: 0, center: SW2, z: 21 })
    const paint = (sel: string) => page.locator(sel).filter({ visible: true }).first().evaluate((e) => {
      const cs = getComputedStyle(e)
      const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/)
      return { alpha: m ? Number(m[1].split(',')[3] ?? 1) : 0, filter: cs.backdropFilter || 'none' }
    })
    // pil lokasi gedung > lantai
    await expect.poll(() => paint('nav[aria-label="Lokasi peta"]')).toEqual({ alpha: 1, filter: 'none' })
    await page.getByText('Switch 2', { exact: true }).filter({ visible: true }).first().click()
    await expect(page.locator('section[aria-label="Detail perangkat"]')).toBeVisible()
    expect(await paint('section[aria-label="Detail perangkat"]')).toEqual({ alpha: 1, filter: 'none' })
  })

  test('inspektur: Preset model ber-placeholder, "Sambung ke" bergrup per lantai dan tetap di layar', async ({ page }) => {
    await openTwin(page, { b: LTT.id, floor: 0, center: SW2, z: 21 })
    await enterEditor(page)
    await page.getByText('Switch 2', { exact: true }).filter({ visible: true }).first().click()
    await page.locator('summary', { hasText: 'Model & catatan' }).filter({ visible: true }).first().click()
    await expect(page.getByRole('combobox', { name: 'Preset model' })).toContainText('pilih untuk mengisi otomatis')

    await page.locator('summary', { hasText: /^Kabel/ }).filter({ visible: true }).first().click()
    const trigger = page.getByRole('combobox', { name: /Sambung ke/ })
    await expect(trigger).toContainText('pilih tujuan')
    await trigger.click()
    const list = page.getByRole('listbox', { name: /Sambung ke/ })
    await expect(list).toBeVisible()
    const groups = list.getByRole('group')
    expect(await groups.count()).toBeGreaterThan(1)
    await expect(groups.first()).toHaveAccessibleName(/,/) // "Gedung, Lantai"
    // nama perangkat tanpa awalan lantai (lantai ada di tajuk grup)
    await expect(groups.first().getByRole('option').first()).not.toContainText('Lantai')
    // panel tidak keluar dari layar
    const vw = page.viewportSize()!.width
    const panel = (await list.locator('xpath=../..').boundingBox())!
    expect(panel.x).toBeGreaterThanOrEqual(0)
    expect(panel.x + panel.width).toBeLessThanOrEqual(vw)
    // papan ketik melintasi batas grup
    const q = page.getByRole('combobox', { name: 'Cari opsi' })
    const firstGroupSize = await groups.first().getByRole('option').count()
    for (let i = 0; i <= firstGroupSize; i++) await q.press('ArrowDown')
    const active = await q.getAttribute('aria-activedescendant')
    await expect(page.locator(`[id="${active}"]`)).toHaveText((await groups.nth(1).getByRole('option').first().textContent())!)
    await q.press('Escape')
    await expect(list).toBeHidden()
    await expect(trigger).toBeFocused()
    await visibleButton(page, /^Selesai( edit)?$/).click()
  })
})
