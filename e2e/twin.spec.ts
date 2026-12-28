// Digital twin: buka dari navigasi, ganti lantai, cari perangkat.
import { test, expect, LTT, openTwin, waitMap, isMobile, visibleButton, openPanel } from './fixtures'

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
  // Ponsel: panel tertutup, dibuka lewat chip status di atas peta
  if (isMobile(page)) await openPanel(page)
  const cari = page.getByRole('searchbox', { name: 'Cari perangkat, IP, MAC, atau ruangan' }).filter({ visible: true }).first()
  await cari.fill('AP 6')
  // Cari lewat nama lalu pilih baris yang memuat nama dan IP yang tepat. Teks baris tergabung tanpa spasi
  // ("AP 610.0.1.20"), jadi cocokkan dua bagian itu terpisah, bukan dengan satu regex.
  const hit = page.locator('[id^="search-hit-"]').filter({ hasText: 'AP 6' }).filter({ hasText: '10.0.1.20' })
  await expect(hit).toHaveCount(1)
  await hit.click()
  // Satu tempat detail, tanpa gelembung kedua: desktop kartu kanan, ponsel inspektor di lembar (popup tertutup kolom kontrol kanan)
  if (isMobile(page)) {
    await expect(page.getByRole('heading', { name: 'AP 6', exact: true }).filter({ visible: true })).toBeVisible()
    await expect(page.locator('.maplibregl-popup')).toHaveCount(0)
  } else await expect(page.getByRole('region', { name: 'Detail perangkat' })).toContainText('AP 6')
})

test('cari tanpa hasil: judul kosong langsung terlihat, figur hanya di layar lebar', async ({ page }) => {
  await openTwin(page, { b: LTT.id, floor: 0 })
  if (isMobile(page)) await openPanel(page)
  await page.getByRole('searchbox', { name: 'Cari perangkat, IP, MAC, atau ruangan' }).filter({ visible: true }).first().fill('zzzqqq')
  // Ponsel: lembar setengah hanya ~126px; figur 128px dulu mendorong judul ke luar pandangan sehingga panel tampak kosong
  await expect(page.getByText('Tidak ada perangkat atau ruangan yang cocok').filter({ visible: true }).first()).toBeInViewport({ ratio: 1 })
  // Slot ikon EmptyState aria-hidden, jadi cari lewat atribut, bukan peran
  const fig = page.locator('[role=img][aria-label="Sieve: filter tanpa hasil"]').filter({ visible: true })
  await expect(fig).toHaveCount(isMobile(page) ? 0 : 1)
})

test('lantai tanpa perangkat: judul kosong langsung terlihat di lembar ponsel', async ({ page }) => {
  await openTwin(page, { b: 'r-mv3gcq4lpdti', floor: 0 }) // MST lantai 1: seed tanpa perangkat
  if (isMobile(page)) await openPanel(page)
  await expect(page.getByText('Tidak ada perangkat di lantai ini').filter({ visible: true }).first()).toBeInViewport({ ratio: 1 })
  // Semua hitungan 0: chip tipe tidak dirender (tidak ada yang bisa disaring)
  await expect(page.getByRole('checkbox', { name: /^Router \d/ }).filter({ visible: true })).toHaveCount(0)
})

test('topologi hanya pohon, simulasi memutus perangkat dan kabel', async ({ page }) => {
  await page.goto('/digital-twin?view=topologi')
  const tree = page.getByLabel('Pohon topologi')
  await expect(tree).toBeVisible()
  await expect(page.getByRole('button', { name: /grafik|kembali ke pohon/i })).toHaveCount(0)

  // Simulasi ada di menu aksi peta (bilah atas desktop, tumpukan kontrol ponsel)
  await visibleButton(page, /^Aksi peta lainnya/).click()
  await page.getByRole('menuitemcheckbox', { name: /^Simulasi/ }).click()
  const panel = page.getByRole('status').filter({ hasText: 'Mode simulasi' })
  await expect(panel).toContainText('Klik perangkat atau kabel')

  // lewat DOM, bukan koordinat: pohon lebih lebar dari layar dan posisinya ikut data seed.
  // Desktop: ruas kabel di kanvas; ponsel (pohon berindentasi): tombol gunting di baris perangkat
  await tree.locator('[data-link]').first().dispatchEvent('click')
  await expect(panel).toContainText('1 kabel putus')
  await tree.getByRole('button', { name: /, Switch, / }).first().dispatchEvent('click')
  await expect(panel).toContainText('1 mati, 1 kabel putus')
  await expect(tree.getByRole('button', { name: /, Switch, Mati$/ }).first()).toBeAttached()

  await panel.getByRole('button', { name: 'Keluar' }).click()
  await expect(panel).toHaveCount(0)
  await expect(tree.locator('[data-link]')).toHaveCount(0)
})

test('topologi desktop: buka tutup panel tidak menggeser diagram', async ({ page }) => {
  test.skip(isMobile(page), 'panel samping khusus desktop')
  await page.goto('/digital-twin?view=topologi')
  const tree = page.getByLabel('Pohon topologi')
  await expect(tree).toBeVisible()
  const firstDev = tree.locator('[data-dev]').first()
  await expect(firstDev).toBeVisible()
  // Tunggu kamera selesai memposisikan pohon setelah data live masuk
  const readPos = () => tree.evaluate((el) => {
    const devs = [...el.querySelectorAll('[data-dev]')].map((n) => n.getBoundingClientRect())
    const vp = el.querySelector('.react-flow__viewport')
    return { firstLeft: devs[0]?.left ?? 0, minLeft: Math.min(...devs.map((r) => r.left)), transform: vp ? getComputedStyle(vp).transform : '' }
  })
  await expect.poll(async () => (await readPos()).transform).not.toBe('')
  await page.waitForTimeout(300)
  const before = await readPos()

  await page.getByRole('button', { name: 'Sembunyikan panel' }).click()
  await expect(page.getByRole('button', { name: 'Panel', exact: true })).toBeVisible()
  await page.waitForTimeout(350)
  const closed = await readPos()
  expect(Math.abs(closed.firstLeft - before.firstLeft), `tutup panel menggeser node dari ${before.firstLeft} ke ${closed.firstLeft}`).toBeLessThanOrEqual(1)

  await page.getByRole('button', { name: 'Panel', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Sembunyikan panel' })).toBeVisible()
  await page.waitForTimeout(350)
  const reopened = await readPos()
  expect(Math.abs(reopened.firstLeft - before.firstLeft), `buka panel menggeser node dari ${before.firstLeft} ke ${reopened.firstLeft}`).toBeLessThanOrEqual(1)
})

// Regresi port gaya: .nm-map-float (layer utilities) pernah mengalahkan ':hover' kontrol, jadi pil tidak berubah saat disorot.
// Token B (redesign): pil padat berlatar permukaan; hover kontrol netral = latar muted (aturan desain "netral hover muted").
test('pil "Kontrol 3D" berubah latar saat disorot', async ({ page }) => {
  test.skip(isMobile(page), 'hover hanya untuk penunjuk halus')
  await page.goto(`/digital-twin?b=${LTT.id}&floor=0&3d=1`)
  await waitMap(page)
  const close = page.getByRole('button', { name: 'Tutup kontrol 3D' })
  if (await close.count()) await close.first().click()
  const pill = page.getByRole('button', { name: 'Kontrol 3D' }).filter({ visible: true }).first()
  await expect(pill).toHaveAttribute('aria-expanded', 'false')
  await page.mouse.move(0, 0)
  const bg = () => pill.evaluate((e) => getComputedStyle(e).backgroundColor)
  const idle = await bg()
  // Token @theme saat ini: pil diam berlatar surface, saat disorot berlatar surface-subtle
  const token = (v: string) => pill.evaluate((e, v) => { const p = document.createElement('i'); p.style.backgroundColor = `var(${v})`; e.parentElement!.append(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c }, v)
  const surface = await token('--color-surface')
  const subtle = await token('--color-surface-subtle')
  expect(idle).toBe(surface)
  // Pil bisa bergeser setelah peta dimuat (posisi kontrol dari padding): sorot ulang di tiap poll supaya penunjuk tetap di atasnya
  await expect.poll(async () => { await pill.hover(); return bg() }).toBe(subtle)
  expect(subtle).not.toBe(idle)
})
