// Fixture dan helper bersama untuk tes E2E.
// - Login sekali per worker lewat POST /login (bukan UI), cookie disimpan sebagai storageState.
// - Helper peta: ambil instance MapLibre dari pohon React (tanpa mengubah kode produk), lalu
//   map.project() memberi titik layar yang tepat untuk koordinat [lng, lat] (padding panel, pitch, zoom ikut dihitung).
// - snapshot(): isi peta yang tersimpan di server, lewat POST /api/versions + GET /api/versions/:id/data.
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test as base, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'

export { expect }
export type { Page } from '@playwright/test'
export type Pt = [number, number]

export const USER = process.env.E2E_USER ?? 'e2e-admin'
export const PASS = process.env.E2E_PASS ?? ''

export const test = base.extend<object, { workerStorageState: string }>({
  storageState: ({ workerStorageState }, provide) => provide(workerStorageState),
  workerStorageState: [async ({ playwright }, provide, workerInfo) => {
    const baseURL = workerInfo.project.use.baseURL!
    // Di luar test-results/ supaya cookie sesi tidak ikut terunggah sebagai artifact CI
    const file = join(tmpdir(), 'netmap-e2e-auth', `${workerInfo.project.name}-${process.pid}-${workerInfo.parallelIndex}.json`)
    mkdirSync(dirname(file), { recursive: true })
    const ctx = await playwright.request.newContext({ baseURL })
    const res = await ctx.post('/login', { form: { user: USER, pass: PASS }, maxRedirects: 0 })
    expect(res.status(), 'login API harus redirect (303)').toBe(303)
    expect(res.headers()['location']).not.toContain('/login')
    await ctx.storageState({ path: file })
    await ctx.dispose()
    await provide(file)
  }, { scope: 'worker' }],
})

// ---- Data seed (public/data) yang dipakai tes
export const LTT = { id: 'gedung-a', center: [110.43469812282046, -7.053708758088767] as Pt }

export const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1440) < 701

/** Buka digital twin 2D di gedung + lantai tertentu dengan kamera terkunci. */
export async function openTwin(page: Page, opts: { b?: string; floor?: number; center?: Pt; z?: number } = {}) {
  const center = opts.center ?? LTT.center
  const q = new URLSearchParams({
    b: opts.b ?? LTT.id,
    floor: String(opts.floor ?? 0),
    '3d': '0',
    lat: center[1].toFixed(6),
    lng: center[0].toFixed(6),
    z: String(opts.z ?? 20),
    p: '0',
    br: '0',
  })
  await page.goto(`/digital-twin?${q}`)
  await waitMap(page)
}

/** Tunggu kanvas MapLibre tampil, gaya peta termuat, dan kamera diam. */
export async function waitMap(page: Page) {
  await expect(page.locator('.maplibregl-canvas')).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => mapState(page), { timeout: 30_000, message: 'peta MapLibre belum siap (style/kamera)' }).toBe('ready')
}

// Dijalankan di browser: cari instance MapLibre lewat fiber React dari div .maplibregl-map
// (react-map-gl memasang MapContext.Provider tepat di bawah div kontainer, value.map.getMap() = maplibregl.Map).
const FIND_MAP = `(() => {
  const el = document.querySelector('.maplibregl-map');
  if (!el) return null;
  const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
  if (!key) return null;
  const root = el[key];
  const stack = root.child ? [root.child] : [];
  for (let n = 0; stack.length && n < 500; n++) {
    const f = stack.pop();
    const v = f.memoizedProps && f.memoizedProps.value;
    if (v && v.map && typeof v.map.getMap === 'function') return v.map.getMap();
    if (f.sibling) stack.push(f.sibling);
    if (f.child) stack.push(f.child);
  }
  return null;
})()`

// Dijalankan sebagai string di browser (page.evaluate dengan string), tidak memakai eval di halaman.
const MAP_STATE = `(() => { const m = ${FIND_MAP}; if (!m) return 'no-map'; if (!(m.style && m.style._loaded)) return 'style'; if (m.isMoving()) return 'moving'; return 'ready' })()`
const mapState = (page: Page) => page.evaluate<string>(MAP_STATE)

/** Pindahkan kamera (tanpa animasi) supaya titik terlihat, lalu tunggu diam. */
export async function centerOn(page: Page, pt: Pt, zoom = 20) {
  const opts = JSON.stringify({ center: pt, zoom, pitch: 0, bearing: 0 })
  await page.evaluate(`(() => { const m = ${FIND_MAP}; if (!m) throw new Error('instance MapLibre tidak ditemukan'); m.jumpTo(${opts}) })()`)
  await expect.poll(() => mapState(page)).toBe('ready')
  await page.waitForTimeout(250) // satu-dua frame supaya layer sumber data ikut ter-render
}

interface ScreenHit { x: number; y: number; onMap: boolean; hit: string }

/** Titik layar (koordinat halaman) untuk [lng, lat]. Gagal bila titik tertutup panel / di luar kanvas. */
export async function screenOf(page: Page, pt: Pt): Promise<{ x: number; y: number }> {
  const r = await page.evaluate<ScreenHit>(`(() => {
    const m = ${FIND_MAP};
    if (!m) throw new Error('instance MapLibre tidak ditemukan');
    const box = m.getCanvas().getBoundingClientRect();
    const p = m.project(${JSON.stringify(pt)});
    const x = box.left + p.x, y = box.top + p.y;
    const hit = document.elementFromPoint(x, y);
    const onMap = !!hit && !!hit.closest('.maplibregl-map') && !hit.closest('.maplibregl-ctrl, .maplibregl-popup');
    return { x, y, onMap, hit: hit ? hit.tagName.toLowerCase() + '.' + String(hit.className).slice(0, 60) : 'kosong' };
  })()`)
  if (!r.onMap) throw new Error(`titik ${pt.join(',')} di layar (${Math.round(r.x)}, ${Math.round(r.y)}) tertutup elemen ${r.hit}`)
  return { x: r.x, y: r.y }
}

const mapZoom = (page: Page) => page.evaluate<number>(`(() => { const m = ${FIND_MAP}; return m ? m.getZoom() : 20 })()`)

/** Seperti screenOf, tapi bila titik tertutup panel (mis. dok alat di ponsel), kamera dipusatkan ke titik itu dulu. */
export async function visiblePoint(page: Page, pt: Pt) {
  try {
    return await screenOf(page, pt)
  } catch {
    await centerOn(page, pt, await mapZoom(page))
    return screenOf(page, pt)
  }
}

export async function clickMap(page: Page, pt: Pt) {
  const s = await visiblePoint(page, pt)
  await page.mouse.click(s.x, s.y)
}

/** Seret dari a ke b dalam dua langkah cepat (pola scripts/e2e-interact.mjs: satu transaksi undo). */
export async function dragMap(page: Page, a: Pt, b: Pt) {
  // Kedua titik harus terlihat bersamaan: pusatkan kamera di tengah-tengahnya
  await centerOn(page, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], await mapZoom(page))
  const s = await screenOf(page, a)
  const t = await screenOf(page, b)
  await page.mouse.move(s.x, s.y)
  await page.mouse.down()
  await page.mouse.move(s.x + 12, s.y, { steps: 2 })
  await page.mouse.move(t.x, t.y, { steps: 8 })
  await page.waitForTimeout(80)
  await page.mouse.up()
}

/** Tombol pertama yang terlihat dengan nama persis ini (desktop dan ponsel sering punya dua salinan). */
export const visibleButton = (scope: Page | Locator, name: string | RegExp) =>
  scope.getByRole('button', { name, exact: true }).filter({ visible: true }).first()

// ---- Data di server
export interface Device { type: 'Feature'; properties: { id: string; name: string; type: string; building: string; level: number; room?: string }; geometry: { coordinates: Pt } }
export interface Link { id: string; a: string; b: string }
export interface MapData { devices: Device[]; links: Link[]; rooms: unknown[]; buildings: unknown[] }

/** Isi peta di server saat ini. Membuat versi berlabel "e2e-probe" (database tes sekali pakai). */
export async function snapshot(api: APIRequestContext): Promise<MapData> {
  const res = await api.post('/api/versions', { data: { label: 'e2e-probe' } })
  expect(res.ok(), `POST /api/versions gagal: ${res.status()}`).toBeTruthy()
  const { id } = await res.json() as { id: string }
  const data = await api.get(`/api/versions/${id}/data`)
  expect(data.ok(), `GET /api/versions/${id}/data gagal: ${data.status()}`).toBeTruthy()
  return (await data.json() as { data: MapData }).data
}

/** Jarak kira-kira dalam meter antara dua titik dekat (cukup untuk cek "pindah atau tidak"). */
export function meters(a: Pt, b: Pt) {
  const kx = 111_320 * Math.cos((a[1] * Math.PI) / 180), ky = 110_574
  return Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * ky)
}

/** Ponsel: buka lembar panel lewat chip status di atas peta. */
export const openPanel = (page: Page) => page.locator('[data-twin="panel-status"] button').click()

/** Masuk mode edit peta dan tunggu sinkron ke server. */
export async function enterEditor(page: Page) {
  if (isMobile(page)) {
    await visibleButton(page, /^Aksi peta lainnya/).click()
    await page.getByRole('menuitem', { name: 'Edit peta' }).click()
  } else await visibleButton(page, 'Edit peta').click()
  await expect(visibleButton(page, /^Selesai( edit)?$/)).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('status', { name: 'Tersimpan' }).first()).toBeAttached({ timeout: 30_000 })
  await waitMap(page)
}

/** Fokus ke kanvas peta supaya pintasan keyboard editor diterima (bukan oleh tombol/isian). */
export async function focusMap(page: Page) {
  await page.evaluate(() => {
    const a = document.activeElement
    if (a instanceof HTMLElement && a !== document.body) a.blur()
  })
}
