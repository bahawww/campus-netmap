// Toast alarm kritis (mockup notif-toast-light-1440 / -390). Desktop: melayang di kanan bawah, tapi tidak boleh membuat
// kontrol tak tercapai: kontrol yang tertutup harus bisa digulir keluar dari bawahnya, atau naik di atasnya (kontrol peta).
// Ponsel: ikut alur di bawah header, jadi tidak menutupi apa pun. Tunda dan Tutup menghilangkan toast.
import { test, expect, type Page } from './fixtures'

// Tiruan server notifikasi yang ingat tundaan: snooze() memanggil POST lalu langsung GET ulang. Tiruan statis lama
// mengembalikan snoozed null, jadi toast muncul lagi dan tes Tunda gagal (QA f952c09), padahal server asli menyimpan tundaan.
const critical = async (page: Page, n = 1) => {
  const snoozed = new Map<number, number>()
  await page.route(/\/api\/notifications\/\d+\/snooze$/, (r) => {
    snoozed.set(Number(r.request().url().match(/(\d+)\/snooze$/)![1]), Date.now() + 3_600_000)
    return r.fulfill({ json: { ok: true } })
  })
  await page.route(/\/api\/notifications$/, (r) => r.fulfill({ json: { items: Array.from({ length: n }, (_, i) => ({
    id: 9001 + i, t: Date.now() - i * 60_000, kind: 'alarm', title: `Router ${14 + i} mati`, body: null, device: null, alarm_id: 9001 + i, read: false,
    snoozed: snoozed.get(9001 + i) ?? null, state: 'open', critical: true, affected: 8, where: 'GKT · Lantai 8',
  })), channels: null } }))
}

// Ukur seperti QA: gulir SEMUA wadah bergulir sampai habis (posisi tertinggi tiap kontrol), lalu cari kontrol yang masih
// beririsan dengan kotak toast. Kontrol yang di posisi tertingginya masih di bawah toast tidak bisa dicapai. Kontrol di bawah
// lipatan ikut dihitung (dulu dilewati karena kotaknya belum beririsan sebelum digulir).
const unreachable = () => {
  const toast = document.querySelector('[data-critical]')!.getBoundingClientRect()
  const scrollers = [document.scrollingElement as HTMLElement, ...document.querySelectorAll<HTMLElement>('*')].filter((p, i) => {
    if (i === 0) return true
    const o = getComputedStyle(p).overflowY
    return (o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight
  })
  const saved = scrollers.map((p) => p.scrollTop)
  scrollers.forEach((p) => { p.scrollTop = p.scrollHeight })
  const out: string[] = []
  for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [role="button"], [role="option"], [role="radio"]')) {
    if (el.closest('[data-critical], [aria-hidden="true"], [inert], .maplibregl-marker, .react-flow__node, .react-flow__edge')) continue
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue
    if (r.right <= toast.left || r.left >= toast.right) continue
    if (r.bottom > toast.top + 1 && r.top < toast.bottom) out.push(`${el.getAttribute('aria-label') ?? el.innerText.trim().slice(0, 40)} @ ${Math.round(r.x)},${Math.round(r.y)}`)
  }
  scrollers.forEach((p, i) => { p.scrollTop = saved[i] })
  return out
}

for (const path of ['/', '/alarm', '/alarm?tab=riwayat', '/akses', '/akses?tab=log', '/perangkat', '/perangkat/SW-1', '/perangkat/SW-1?tab=port', '/perangkat/SW-1?tab=konsol', '/perangkat/SW-1?lihat=halaman', '/laporan', '/pemantauan', '/digital-twin', '/digital-twin?view=topologi']) {
  test(`toast kritis tidak membuat kontrol tak tercapai: ${path}`, async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop', 'ponsel: toast ikut alur, tidak melayang (mobileFit)')
    await critical(page)
    await page.goto(path)
    const card = page.locator('[data-critical]')
    await expect(card).toBeVisible({ timeout: 15_000 })
    // Tahan toast selama prefetch latar selesai supaya timer auto-hide 5 detik tidak menutupnya sebelum networkidle
    await card.hover()
    await page.waitForLoadState('networkidle')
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

test('Tunda 1 jam: alarm yang ditunda hilang dari toast', async ({ page }) => {
  await critical(page)
  await page.goto('/perangkat')
  const card = page.locator('[data-critical]')
  await expect(card).toBeVisible({ timeout: 15_000 })
  await expect(card).toContainText('Router 14')
  await card.getByRole('button', { name: 'Deny, tunda 1 jam' }).click()
  await expect(card).toHaveCount(0)
})

// Keputusan: Tunda hanya menunda alarm itu. Alarm kritis lain yang masih terbuka tetap muncul (berikutnya), bukan ikut tersembunyi.
test('Tunda 1 jam dengan dua alarm kritis: toast pindah ke alarm berikutnya', async ({ page }) => {
  await critical(page, 2)
  await page.goto('/perangkat')
  const card = page.locator('[data-critical]')
  await expect(card).toBeVisible({ timeout: 15_000 })
  await expect(card).toContainText('Router 14')
  await card.getByRole('button', { name: 'Deny, tunda 1 jam' }).click()
  await expect(card).toContainText('Router 15')
  await expect(card).not.toContainText('Router 14')
})

test('Tutup menghilangkan toast', async ({ page }) => {
  await critical(page)
  await page.goto('/perangkat')
  const card = page.locator('[data-critical]')
  await expect(card).toBeVisible({ timeout: 15_000 })
  await card.getByRole('button', { name: 'Tutup' }).click()
  await expect(card).toHaveCount(0)
})
