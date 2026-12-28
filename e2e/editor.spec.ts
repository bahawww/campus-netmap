// Editor peta: tambah, pindah, hapus perangkat, tambah kabel, urungkan, simpan versi + kembalikan.
// Setiap perubahan dicek di dua tempat: tampilan editor dan data yang tersimpan di server (snapshot()).
// Tes dalam file ini berjalan berurutan dan mengubah database tes sekali pakai milik project ini.
import { test, expect, LTT, openTwin, enterEditor, focusMap, centerOn, clickMap, dragMap, snapshot, meters, isMobile, visibleButton, type MapData, type Page, type Pt } from './fixtures'

test.describe.configure({ mode: 'serial' })

// Titik di lantai 1 LTT (data seed): A di ruang LTT.I.02, B di ruang LTT.I.01, keduanya jauh dari perangkat lain (> 5 m)
const A: Pt = [110.434755, -7.053685]
const B: Pt = [110.4347, -7.053735]
const SW2: Pt = [110.43473174497689, -7.053792290976176] // Switch 2 (SW-2)
const UNDO_GAP = 700 // Y.UndoManager menggabungkan perubahan < 500 ms jadi satu langkah urungkan

const poll = { intervals: [500, 1000, 2000], timeout: 20_000 }
const devCount = async (page: Page) => (await snapshot(page.request)).devices.length
const linkCount = async (page: Page) => (await snapshot(page.request)).links.length
const newDevice = (d: MapData, before: Set<string>) => d.devices.find((f) => !before.has(f.properties.id))

/** Ponsel: tutup lembar bawah editor (mis. Properti yang terbuka otomatis) supaya peta bisa diklik. */
async function clearSheet(page: Page) {
  if (!isMobile(page)) return
  // Lembar ditutup lewat tab Alat (lembar tanpa tombol tutup, seperti desain)
  const alat = page.getByRole('navigation', { name: 'Navigasi editor' }).getByRole('button', { name: 'Alat' })
  if ((await alat.getAttribute('aria-current')) !== 'page') await alat.click()
}

async function press(page: Page, key: string) {
  await focusMap(page)
  await page.keyboard.press(key)
}

async function undoOnce(page: Page) {
  await page.waitForTimeout(UNDO_GAP)
  const btn = visibleButton(page, 'Urungkan')
  await expect(btn).toBeEnabled()
  await btn.click()
}

test('tambah, pindah, kabel, urungkan, hapus perangkat', async ({ page }) => {
  await openTwin(page, { b: LTT.id, floor: 0 })
  // Patokan = isi server saat tes mulai (bukan angka seed), supaya percobaan ulang di CI tetap benar
  const start = await snapshot(page.request)
  const N = { devices: start.devices.length, links: start.links.length }
  const before = new Set(start.devices.map((f) => f.properties.id))

  await enterEditor(page)
  let id = ''

  await test.step('tambah access point di ruang LTT.I.02', async () => {
    await clearSheet(page)
    await centerOn(page, A, 20.5)
    await press(page, '3')
    await clickMap(page, A)
    await press(page, 'Escape')
    await expect.poll(() => devCount(page), poll).toBe(N.devices + 1)
    const dev = newDevice(await snapshot(page.request), before)!
    expect(dev.properties.type).toBe('ap')
    expect(dev.properties.building).toBe(LTT.id)
    expect(dev.properties.level).toBe(0)
    expect(meters(dev.geometry.coordinates, A)).toBeLessThan(2.5)
    id = dev.properties.id
  })

  const posOf = async () => (await snapshot(page.request)).devices.find((f) => f.properties.id === id)?.geometry.coordinates ?? A

  await test.step('pindah perangkat ke ruang LTT.I.01', async () => {
    await press(page, 'v')
    await clearSheet(page)
    await clickMap(page, A)
    await clearSheet(page)
    await page.waitForTimeout(UNDO_GAP)
    await dragMap(page, A, B)
    await expect.poll(async () => meters(await posOf(), B), poll).toBeLessThan(2.5)
  })

  await test.step('urungkan pindah', async () => {
    await undoOnce(page)
    await expect.poll(async () => meters(await posOf(), A), poll).toBeLessThan(2.5)
  })

  await test.step('tambah kabel dari AP baru ke Switch 2', async () => {
    await press(page, 'Escape')
    await clearSheet(page)
    await page.waitForTimeout(UNDO_GAP)
    await press(page, 'k')
    await clickMap(page, A)
    await clickMap(page, SW2)
    await expect.poll(() => linkCount(page), poll).toBe(N.links + 1)
    const link = (await snapshot(page.request)).links.find((l) => [l.a, l.b].includes(id))
    expect(link, 'kabel baru harus terhubung ke AP baru').toBeTruthy()
    expect([link!.a, link!.b]).toContain('SW-2')
    await press(page, 'Escape')
  })

  await test.step('urungkan kabel', async () => {
    await undoOnce(page)
    await expect.poll(() => linkCount(page), poll).toBe(N.links)
  })

  await test.step('hapus perangkat', async () => {
    await press(page, 'Escape')
    await press(page, 'v')
    await clearSheet(page)
    await page.waitForTimeout(UNDO_GAP)
    await clickMap(page, A)
    await press(page, 'Delete')
    await expect.poll(() => devCount(page), poll).toBe(N.devices)
    const end = await snapshot(page.request)
    expect(end.devices.some((f) => f.properties.id === id)).toBe(false)
  })

  await visibleButton(page, /^Selesai( edit)?$/).click()
  await expect(visibleButton(page, isMobile(page) ? /^Aksi peta lainnya/ : 'Edit peta')).toBeVisible()
})

test('Batal lalu Urungkan semua: satu klik membatalkan sesi ini saja, editan sesi sebelumnya tetap', async ({ page }) => {
  await openTwin(page, { b: LTT.id, floor: 0 })
  const n = await devCount(page)
  const add = async (at: Pt) => {
    await clearSheet(page)
    await centerOn(page, at, 20.5)
    await press(page, '3')
    await clickMap(page, at)
    await press(page, 'Escape')
  }
  await enterEditor(page)
  await add(A)
  await expect.poll(() => devCount(page), poll).toBe(n + 1)
  await visibleButton(page, /^Selesai( edit)?$/).click()

  await enterEditor(page)
  await add(B)
  await expect.poll(() => devCount(page), poll).toBe(n + 2)
  await visibleButton(page, 'Batal').click()
  await page.getByRole('group', { name: 'Urungkan semua perubahanmu?' }).getByRole('button', { name: 'Urungkan semua' }).click()
  await expect(visibleButton(page, isMobile(page) ? /^Aksi peta lainnya/ : 'Edit peta')).toBeVisible()
  await expect.poll(() => devCount(page), poll).toBe(n + 1)
})

test('simpan versi lalu kembalikan', async ({ page }) => {
  const label = `e2e-versi-${test.info().project.name}-${Date.now()}`
  await openTwin(page, { b: LTT.id, floor: 0 })
  const start = await snapshot(page.request)
  await enterEditor(page)

  const openRiwayat = async () => {
    if (isMobile(page)) {
      await page.getByRole('navigation', { name: 'Navigasi editor' }).getByRole('button', { name: 'Lainnya' }).click()
      await visibleButton(page, 'Data & riwayat').click()
    } else {
      await visibleButton(page, 'Riwayat').click()
    }
    const summary = page.locator('summary', { hasText: 'Riwayat & versi' }).filter({ visible: true }).first()
    await summary.click()
    await expect(page.getByLabel('Nama versi').filter({ visible: true }).first()).toBeVisible()
  }

  await test.step('simpan versi bernama', async () => {
    await openRiwayat()
    await page.getByLabel('Nama versi').filter({ visible: true }).first().fill(label)
    await visibleButton(page, 'Simpan versi').click()
    await expect(page.locator('li', { hasText: label }).filter({ visible: true }).first()).toBeVisible()
    await expect(page.locator('li', { hasText: label }).filter({ visible: true }).first()).not.toContainText('menunggu server', { timeout: 20_000 })
  })

  await test.step('ubah data: tambah satu perangkat', async () => {
    // Tutup panel data supaya peta bisa diklik
    await clearSheet(page)
    await centerOn(page, A, 20.5)
    await press(page, '3')
    await clickMap(page, A)
    await press(page, 'Escape')
    await expect.poll(() => devCount(page), poll).toBe(start.devices.length + 1)
  })

  await test.step('kembalikan ke versi tadi', async () => {
    const panelOpen = await page.locator('li', { hasText: label }).filter({ visible: true }).count()
    if (!panelOpen) await openRiwayat()
    const row = page.locator('li', { hasText: label }).filter({ visible: true }).first()
    await row.getByRole('button', { name: 'Kembalikan', exact: true }).click()
    await expect(row).toContainText(`Kembalikan data ke versi "${label}"?`)
    await row.getByRole('button', { name: 'Kembalikan', exact: true }).click({ delay: 900 })
    await expect.poll(() => devCount(page), poll).toBe(start.devices.length)
    const end = await snapshot(page.request)
    expect(end.links.length).toBe(start.links.length)
  })
})

// Regresi (desktop): kontrol bilah atas editor dulu tertutup panel Properti. Bilah sekarang penuh lebar di atas;
// tombol Riwayat dan menu Otomatis harus bisa diklik (trial = hanya uji keterjangkauan).
test('bilah atas editor bisa diklik di desktop', async ({ page }) => {
  test.skip(isMobile(page), 'hanya desktop')
  await openTwin(page, { b: LTT.id, floor: 0 })
  await enterEditor(page)
  await visibleButton(page, 'Riwayat').click({ trial: true, timeout: 3_000 })
  await visibleButton(page, 'Otomatis').click()
  await page.getByRole('menuitem', { name: /Periksa denah/ }).click({ trial: true, timeout: 3_000 })
})

test('panel Properti kanan bisa diminimalkan dan dipulihkan tanpa melepas pilihan di desktop', async ({ page }) => {
  test.skip(isMobile(page), 'hanya desktop')
  await openTwin(page, { b: LTT.id, floor: 0 })
  await enterEditor(page)
  await centerOn(page, SW2, 20.5)
  await clickMap(page, SW2)

  const panel = page.getByRole('region', { name: 'Properti' }).first()
  await expect(panel).toBeVisible()
  const nameBefore = await panel.getByLabel('Nama perangkat').inputValue()
  await visibleButton(page, 'Sembunyikan Properti').click()

  await expect(page.locator('[role="region"][aria-label="Properti"]')).toHaveCount(0)
  await visibleButton(page, 'Tampilkan Properti').click()

  await expect(panel).toBeVisible()
  await expect(panel.getByLabel('Nama perangkat')).toHaveValue(nameBefore)
})
