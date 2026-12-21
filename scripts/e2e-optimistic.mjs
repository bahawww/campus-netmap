// Tes optimistic UI (V1): aksi O3-O8 dengan tiga skenario (ditunda 2 s, 500 + rollback + retry sama Idempotency-Key)
// plus satu cek offline (antrean terkirim saat online). Dijalankan di dalam container Playwright oleh
// scripts/e2e-optimistic.sh (bukan dependensi proyek). Env: BASE_URL, GATE_USER, GATE_PASS (admin), TARGET_USER
// (viewer fixture), OUT (opsional, tangkapan gagal).
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const FORBIDDEN_PORTS = new Set(['5173', '5174', '5175', '5176', '5177', '3073', '3074', '3075'])
const { BASE_URL, GATE_USER, GATE_PASS, TARGET_USER, PWD_USER, PWD_PASS, OUT } = process.env
if (!BASE_URL || !GATE_USER || !GATE_PASS || !TARGET_USER || !PWD_USER || !PWD_PASS) throw new Error('BASE_URL, GATE_USER, GATE_PASS, TARGET_USER, PWD_USER, PWD_PASS wajib diisi')
const port = new URL(BASE_URL).port
if (FORBIDDEN_PORTS.has(port)) throw new Error(`Menolak berjalan pada port ${port}`)
if (OUT) mkdirSync(OUT, { recursive: true })

const DELAY = 2000
const BUDGET = 100
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim()
const results = []
const jsErrs = []
const out = (s) => console.log(`[e2e-opt] ${s}`)
const record = (name, ok, msg) => { results.push({ name, ok }); out(`${ok ? 'PASS' : 'FAIL'} ${name}${msg ? ` — ${msg}` : ''}`) }

// Pemasang pengukur di halaman: catat waktu saat aksi dimulai, berhenti saat kondisi UI berubah (MutationObserver)
const armTimer = (body) => {
  window.__ms = undefined
  const cond = new Function(body)
  const t0 = performance.now()
  const mo = new MutationObserver(() => {
    if (window.__ms === undefined && cond()) { window.__ms = performance.now() - t0; mo.disconnect() }
  })
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
}
const PENDING = '[data-pending="pending"]'
const noPending = () => !document.querySelector('[data-pending="pending"]')

const opOf = (req) => {
  const raw = req.postData() ?? ''
  try { return JSON.parse(raw).op ?? null } catch { return new URLSearchParams(raw).get('op') }
}
const getJson = (page, path) => page.evaluate(async (p) => (await fetch(p, { credentials: 'same-origin' })).json(), path)
const rows = (j, key) => (Array.isArray(j) ? j : (j?.[key] ?? []))

// Pilih opsi pertama/berlabel untuk <select> native atau dropdown kustom
async function choose(page, loc, value, optLabel) {
  const tag = await loc.evaluate((e) => e.tagName)
  if (tag === 'SELECT') return loc.selectOption(value)
  await loc.click()
  await page.getByRole('option', { name: optLabel, exact: true }).click()
}

async function openAlarm(page, name) {
  // Daftar virtual tidak bisa diklik per baris; cari id lewat API lalu buka rutenya langsung
  await page.goto(`${BASE_URL}/alarm`)
  const list = rows(await getJson(page, '/api/alarms?state=open,ack&limit=500'), 'alarms')
  const id = list.find((a) => a.name === name)?.id
  if (id == null) throw new Error(`alarm seed "${name}" tidak ditemukan`)
  await page.goto(`${BASE_URL}/alarm/${id}`)
  await page.getByRole('button', { name: 'Tangani', exact: true }).waitFor({ state: 'visible', timeout: 10000 }).catch(() => {})
}
async function openMaintTab(page) {
  await page.goto(`${BASE_URL}/alarm`)
  await page.locator('[role="tab"], button').filter({ hasText: /^Pemeliharaan/ }).first().click()
}
async function openVersions(page) {
  await page.goto(`${BASE_URL}/digital-twin?b=gedung-a&floor=0&3d=0`)
  // Panel data (termasuk Riwayat & versi) hanya ada di mode edit
  await page.getByRole('button', { name: 'Edit peta' }).click()
  await page.getByRole('button', { name: 'Data & riwayat' }).click()
  await page.getByText('Riwayat & versi', { exact: true }).click()
}

// State lintas skenario: sandi akun admin berubah tiap sukses O8
const state = { pwPass: PWD_PASS }

const ACTIONS = [
  {
    id: 'O3-ack', method: 'POST', urlRe: /\/api\/alarms\/\d+\/ack$/, reason: () => 'Alarm sudah ditutup (uji)',
    prepare: (page, p) => openAlarm(page, `E2E alarm ${p.n}`),
    changed: () => `return !!document.querySelector('[data-pending="pending"]')`,
    trigger: async (page, p, arm) => { await arm(); await page.getByRole('button', { name: 'Tangani', exact: true }).click() },
    item: (page) => page.getByRole('listbox', { name: 'Daftar alarm' }),
    server: async (page) => rows(await getJson(page, '/api/alarms?state=ack&limit=500'), 'alarms').length,
    expect: (before) => before + 1,
  },
  {
    id: 'O3-note', method: 'POST', urlRe: /\/api\/alarms\/\d+\/note$/, reason: () => 'Catatan ditolak server (uji)',
    prepare: (page, p) => openAlarm(page, `E2E alarm ${p.n}`),
    changed: (p) => `return document.body.innerText.includes(${JSON.stringify(`catatan uji ${p.n}`)})`,
    trigger: async (page, p, arm) => {
      await page.getByRole('button', { name: /^(Tambah|Ubah) catatan$/ }).click()
      await page.getByRole('textbox', { name: /^Catatan alarm/ }).fill(`catatan uji ${p.n}`)
      await arm()
      await page.keyboard.press('Enter')
    },
    item: (page) => page.getByRole('listbox', { name: 'Daftar alarm' }),
    server: async (page, p) => {
      const list = rows(await getJson(page, '/api/alarms?state=open,ack&limit=500'), 'alarms')
      return list.find((a) => a.name === `E2E alarm ${p.n}`)?.note ?? ''
    },
    expect: (_b, p) => `catatan uji ${p.n}`,
  },
  {
    id: 'O4-maint-create', method: 'POST', urlRe: /\/api\/maintenance$/, reason: () => 'Jadwal bentrok dengan window lain (uji)',
    prepare: (page) => openMaintTab(page),
    changed: (p) => `return document.body.innerText.includes(${JSON.stringify(`E2E jadwal ${p.n}`)})`,
    trigger: async (page, p, arm) => {
      await page.getByRole('textbox', { name: /^Judul/ }).fill(`E2E jadwal ${p.n}`)
      await choose(page, page.getByRole('combobox', { name: /^Cakupan/ }), 'all', 'Semua')
      // Mulai/Selesai: pemilih tanggal+jam; bawaan form (sekarang s.d. +2 jam) sudah valid
      await arm()
      await page.getByRole('button', { name: 'Jadwalkan', exact: true }).click()
    },
    item: (page) => page.getByRole('table'), // banner alasan di atas/di form bukan bagian daftar window,
    server: async (page) => rows(await getJson(page, '/api/maintenance'), 'windows').length,
    expect: (before) => before + 1,
  },
  {
    id: 'O4-maint-delete', method: 'DELETE', urlRe: /\/api\/maintenance\/\d+$/, reason: () => 'Window sedang berjalan (uji)',
    prepare: async (page, p) => {
      const title = `E2E hapus ${p.n}`
      await page.goto(`${BASE_URL}/alarm`)
      const ok = await page.evaluate(async (t) => (await fetch('/api/maintenance', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: t, scope: 'all', target: '', start: Date.now() + 864e5, end: Date.now() + 2 * 864e5 }),
      })).ok, title)
      if (!ok) throw new Error('fixture window gagal dibuat')
      await openMaintTab(page)
    },
    removes: true,
    changed: (p) => `return !document.querySelector('[role=tabpanel]')?.innerText.includes(${JSON.stringify(`E2E hapus ${p.n}`)})`,
    trigger: async (page, p, arm) => {
      const row = page.getByText(`E2E hapus ${p.n}`, { exact: true }).locator('xpath=ancestor::*[.//button[normalize-space()="Hapus"]][1]')
      await arm()
      await row.getByRole('button', { name: 'Hapus', exact: true }).click() // tanpa dialog: Urungkan ada di toast
    },
    item: (page, p) => page.getByRole('row').filter({ hasText: `E2E hapus ${p.n}` }), // baris kembali; banner alasan di atas tabel bukan bagian baris
    server: async (page) => rows(await getJson(page, '/api/maintenance'), 'windows').length,
    expect: (before) => before - 1,
  },
  {
    id: 'O7-user-add', method: 'POST', urlRe: /\/api\/users$/, op: 'add', keepsFailed: true, reason: () => 'Username sudah dipakai (uji)',
    prepare: (page) => page.goto(`${BASE_URL}/akses?tab=pengguna`),
    changed: () => `return !!document.querySelector('[data-pending="pending"]')`,
    trigger: async (page, p, arm) => {
      await page.getByRole('button', { name: 'Tambah pengguna', exact: true }).first().click()
      await page.getByLabel('Nama tampil', { exact: true }).fill(`E2E ${p.n}`)
      await page.getByLabel('Username', { exact: true }).fill(`e2eadd${p.n}`)
      await page.getByLabel('Sandi awal', { exact: true }).fill('Sandi-uji-123')
      await arm()
      await page.locator('form').filter({ hasText: 'Sandi awal' }).getByRole('button', { name: 'Tambah pengguna', exact: true }).click()
    },
    item: (page) => page.getByRole('listbox', { name: 'Daftar pengguna' }),
    server: async (page) => rows(await getJson(page, '/api/users'), 'users').length,
    expect: (before) => before + 1,
  },
  {
    id: 'O7-user-role', method: 'POST', urlRe: /\/api\/users$/, op: 'role', status: 403, reason: () => 'Hanya admin boleh mengubah peran (uji)',
    prepare: (page) => page.goto(`${BASE_URL}/akses/${encodeURIComponent(TARGET_USER)}`),
    changed: () => `return !!document.querySelector('[data-pending="pending"]')`,
    trigger: async (page, p, arm) => {
      await page.locator('form').filter({ hasText: 'Simpan peran' }).getByText(p.roleLabel, { exact: true }).click()
      await arm()
      await page.getByRole('button', { name: 'Simpan peran', exact: true }).click()
    },
    item: null,
    rollback: async (page, p) => {
      const label = { editor: 'Editor', viewer: 'Viewer', admin: 'Admin' }[p.before]
      const radio = page.locator('form').filter({ hasText: 'Simpan peran' }).getByRole('radio', { name: new RegExp(`^${label}`) }).first()
      await page.waitForFunction((el) => el?.checked, await radio.elementHandle(), { timeout: 3000 }).catch(() => { throw new Error(`pilihan peran tidak kembali ke ${label}`) })
    },
    server: async (page) => rows(await getJson(page, '/api/users'), 'users').find((u) => u.username === TARGET_USER)?.role ?? '',
    expect: (_b, p) => p.role,
  },
  {
    id: 'O8-password', pw: true, noIdem: true, method: 'POST', urlRe: /\/api\/account\/password$/, reason: () => 'Gagal menyimpan kata sandi (uji)',
    prepare: (page) => page.goto(`${BASE_URL}/akun`),
    changed: () => `return !document.querySelector('input[name="old"]') || /Password diganti/.test(document.body.innerText)`,
    trigger: async (page, p, arm) => {
      p.old = state.pwPass
      p.newPass = `Baru-uji-${p.n}-x9`
      const open = page.getByRole('button', { name: 'Ganti kata sandi', exact: true })
      if (await open.count()) await open.first().click()
      await page.getByLabel('Sandi sekarang', { exact: true }).fill(p.old)
      await page.getByLabel('Sandi baru', { exact: true }).fill(p.newPass)
      await page.getByLabel('Ulangi sandi baru', { exact: true }).fill(p.newPass)
      await arm()
      await page.locator('form').getByRole('button', { name: 'Ganti kata sandi', exact: true }).click()
    },
    item: null,
    rollback: async (page, p) => {
      const old = page.locator('input[name="old"]')
      await old.waitFor({ state: 'visible', timeout: 5000 })
      if ((await old.inputValue()) !== p.old) throw new Error('isian sandi lama tidak dipertahankan')
      if (!(await old.evaluate((e) => e === document.activeElement))) throw new Error('fokus tidak di field sandi lama')
    },
    success: (p) => { state.pwPass = p.newPass },
    server: null,
  },
  {
    id: 'O5-version-save', method: 'POST', urlRe: /\/api\/versions$/, keepsFailed: true, reason: () => 'Gagal menyimpan versi (uji)',
    prepare: (page) => openVersions(page),
    changed: () => `return !!document.querySelector('[data-pending="pending"]')`,
    trigger: async (page, p, arm) => {
      await page.getByRole('textbox', { name: 'Nama versi' }).fill(`E2E versi ${p.n}`)
      await arm()
      await page.getByRole('button', { name: 'Simpan versi', exact: true }).first().click()
    },
    item: (page) => page.locator('details').filter({ hasText: 'Riwayat & versi' }),
    server: async (page) => rows(await getJson(page, '/api/versions'), 'versions').length,
    expect: (before) => before + 1,
  },
  {
    id: 'O5-version-restore', method: 'POST', urlRe: /\/api\/versions\/restore$/, reason: () => 'Versi tidak ditemukan (uji)',
    prepare: async (page, p) => {
      await page.goto(`${BASE_URL}/alarm`)
      const ok = await page.evaluate(async (label) => (await fetch('/api/versions', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ label }),
      })).ok, `E2E pulih ${p.n}`)
      if (!ok) throw new Error('fixture versi gagal dibuat')
      await openVersions(page)
    },
    changed: () => `return !!document.querySelector('[data-pending="pending"]')`,
    trigger: async (page, p, arm) => {
      await page.locator('li').filter({ hasText: `E2E pulih ${p.n}` }).getByRole('button', { name: 'Kembalikan', exact: true }).click()
      await page.evaluate(() => { window.__canary = 1 })
      await arm()
      await page.locator('li').filter({ hasText: `E2E pulih ${p.n}` }).getByRole('button', { name: 'Kembalikan', exact: true }).last().click()
    },
    item: null,
    // Gagal: pratinjau ditutup dan editor dibuka lagi (panel data dirender ulang tertutup, jadi isi riwayat tidak dibandingkan)
    rollback: async (page) => {
      await page.getByRole('button', { name: 'Selesai' }).waitFor({ state: 'visible', timeout: 5000 }).catch(() => { throw new Error('mode edit tidak kembali setelah gagal') })
      if (await page.getByText(/^Memulihkan/).count()) throw new Error('bar pemulihan masih tampil')
    },
    server: async (page) => rows(await getJson(page, '/api/versions'), 'versions').length,
    expect: (before) => before + 1,
    extra: async (page) => { if ((await page.evaluate(() => window.__canary)) !== 1) throw new Error('halaman dimuat ulang saat rollback') },
  },
]

// Parameter per aksi: n unik per grup; delayed/500 memakai nilai berbeda supaya tidak saling menimpa
const PARAMS = {
  'O3-ack': [{ n: 1 }, { n: 2 }],
  'O3-note': [{ n: 4 }, { n: 5 }],
  'O4-maint-create': [{ n: 1 }, { n: 2 }],
  'O4-maint-delete': [{ n: 1 }, { n: 2 }],
  'O7-user-add': [{ n: 1 }, { n: 2 }],
  'O7-user-role': [{ n: 1, role: 'editor', roleLabel: 'Editor' }, { n: 2, role: 'viewer', roleLabel: 'Viewer' }],
  'O8-password': [{ n: 1 }, { n: 2 }],
  'O5-version-save': [{ n: 1 }, { n: 2 }],
  'O5-version-restore': [{ n: 1 }, { n: 2 }],
}

const browser = await chromium.launch()
const ctxOpts = { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }
const ctx = await browser.newContext(ctxOpts)
ctx.on('page', (pg) => pg.on('pageerror', (e) => jsErrs.push(e.message.slice(0, 200))))
// Konteks terpisah untuk O8: ganti sandi mencabut sesi, jadi sesi admin tidak boleh dipakai di sana
const pwCtx = await browser.newContext(ctxOpts)
pwCtx.on('page', (pg) => pg.on('pageerror', (e) => jsErrs.push(e.message.slice(0, 200))))

async function login(c, user, pass) {
  const page = await c.newPage()
  await page.goto(`${BASE_URL}/login`)
  await page.fill('input[name=user]', user)
  await page.fill('input[name=pass]', pass)
  await Promise.all([
    page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }),
    page.click('form button'),
  ])
  await page.close()
}

const failShots = []
async function snapFail(page, name) {
  if (!OUT) return
  const f = resolve(OUT, `fail-${name.replace(/[^\w-]+/g, '_')}.png`)
  await page.screenshot({ path: f }).catch(() => {})
  failShots.push(f)
}

// Handler route: abaikan request yang tidak cocok, dan jangan biarkan error route (halaman sudah tutup) jadi unhandled
const routeFor = (a, mode, seen, p) => {
  const match = (req) => req.method() === a.method && (!a.op || opOf(req) === a.op)
  return async (route, req) => {
    try {
      if (!match(req)) return await route.fallback()
      seen.push(req.headers()['idempotency-key'] ?? '(none)')
      if (mode === 'delay') { await sleep(DELAY); return await route.continue() }
      if (mode === 'fail') return await route.fulfill({ status: a.status ?? 500, contentType: 'application/json', body: JSON.stringify({ ok: false, message: a.reason(p) }) })
      return await route.continue()
    } catch { /* halaman sudah ditutup */ }
  }
}

// Skenario 1: ditunda 2 s. UI berubah < 100 ms, marker terlihat selama menunggu, hilang setelah sukses, server +1
async function runDelayed(a, p) {
  const page = await (a.pw ? pwCtx : ctx).newPage()
  const seen = []
  const h = routeFor(a, 'delay', seen, p)
  try {
    await a.prepare(page, p)
    const before = a.server ? await a.server(page, p) : undefined
    await page.route(a.urlRe, h)
    await a.trigger(page, p, () => page.evaluate(armTimer, a.changed(p)))
    const marker = await page.locator(PENDING).first().waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)
    await page.waitForFunction(() => window.__ms !== undefined, null, { timeout: 4000 }).catch(() => {})
    const ms = await page.evaluate(() => window.__ms)
    await page.waitForFunction(noPending, null, { timeout: 8000 }).catch(() => {})
    await page.unroute(a.urlRe, h).catch(() => {})
    const after = a.server ? await a.server(page, p) : undefined
    const probs = []
    if (ms === undefined) probs.push('UI tidak berubah')
    else if (ms >= BUDGET) probs.push(`UI ${Math.round(ms)} ms >= ${BUDGET} ms`)
    if (!marker && !a.removes) probs.push('marker [data-pending="pending"] tidak terlihat saat menunggu')
    if (await page.locator(PENDING).count()) probs.push('marker masih ada setelah sukses')
    if (a.server && after !== a.expect(before, p)) probs.push(`server ${JSON.stringify(after)}, diharapkan ${JSON.stringify(a.expect(before, p))}`)
    if (a.extra) await a.extra(page).catch((e) => probs.push(e.message))
    // Sandi sudah dikirim ke server (route dilanjutkan); anggap berganti agar skenario 500 memakai sandi yang benar
    if (a.pw) a.success?.(p)
    if (probs.length) { await snapFail(page, `${a.id}-delayed`); record(`${a.id} delayed`, false, probs.join('; ')) }
    else { a.success?.(p); record(`${a.id} delayed`, true, `ui=${Math.round(ms)} ms, marker terlihat, server ok`) }
  } catch (err) {
    await snapFail(page, `${a.id}-delayed-error`)
    record(`${a.id} delayed`, false, `setup: ${jsErrs.at(-1) ? `js: ${jsErrs.at(-1)} | ` : ''}${(err.message.split('\n').find((l) => l.includes('waiting for') || l.includes('- ')) ?? err.message.split('\n')[0]).trim().slice(0, 300)}`)
  } finally {
    await page.close().catch(() => {})
  }
}

// Skenario 2 (500: rollback + alasan + toast) dan 3 (retry: Idempotency-Key sama, satu record). Halaman sendiri.
async function runFail(a, p) {
  // Ganti sandi mencabut sesi: skenario 500 login ulang dengan sandi terkini
  const fresh = a.pw ? await browser.newContext(ctxOpts) : null
  if (fresh) await login(fresh, PWD_USER, state.pwPass)
  const page = await (fresh ?? ctx).newPage()
  const seen = []
  const failH = routeFor(a, 'fail', seen, p)
  const passH = routeFor(a, 'pass', seen, p)
  try {
    await a.prepare(page, p)
    const before = a.server ? await a.server(page, p) : undefined
    p.before = before
    const item = a.item ? a.item(page, p) : null
    const snap = item ? norm(await item.innerText()) : null
    await page.route(a.urlRe, failH)
    await page.evaluate(() => { window.__canary = 1 })
    await a.trigger(page, p, async () => {})
    const toastRetry = page.getByRole('button', { name: 'Coba lagi', exact: true }).last()
    const probs = []
    await toastRetry.waitFor({ state: 'visible', timeout: 6000 }).catch(() => probs.push('toast "Coba lagi" tidak tampil'))
    await page.getByText(a.reason(p), { exact: false }).first().waitFor({ state: 'visible', timeout: 3000 }).catch(() => probs.push(`alasan "${a.reason(p)}" tidak tampil`))
    await page.waitForFunction(noPending, null, { timeout: 8000 }).catch(() => {})
    // keepsFailed: item baru yang ditolak tetap tampil bertanda gagal (keputusan "inline + toast retry"), sisanya harus sama dengan server
    if (a.keepsFailed) { if (!(await page.locator('[data-pending="failed"]').filter({ hasText: a.reason(p) }).count())) probs.push('baris gagal tidak bertanda data-pending=failed') }
    else if (item && norm((await item.innerText()).replace(a.reason(p), '')) !== snap) probs.push('tidak kembali ke keadaan server')
    if (a.rollback) await a.rollback(page, p).catch((e) => probs.push(e.message))
    if (a.server && (await a.server(page, p)) !== before) probs.push('server berubah padahal 500')
    if (a.extra) await a.extra(page).catch((e) => probs.push(e.message))
    if (probs.length) { await snapFail(page, `${a.id}-500`); record(`${a.id} 500`, false, probs.join('; ')) }
    else record(`${a.id} 500`, true, 'rollback, alasan inline, toast Coba lagi')

    // retry
    await page.unroute(a.urlRe, failH)
    await page.route(a.urlRe, passH)
    const probsR = []
    await toastRetry.click({ timeout: 5000 }).catch(() => probsR.push('tombol Coba lagi tidak bisa diklik'))
    await page.waitForFunction(noPending, null, { timeout: 10000 }).catch(() => probsR.push('marker masih ada setelah retry'))
    if (seen.length !== 2) probsR.push(`jumlah request ${seen.length}, diharapkan 2`)
    else if (!a.noIdem && (seen[1] !== seen[0] || seen[0] === '(none)')) probsR.push(`Idempotency-Key berbeda: ${seen[0]} vs ${seen[1]}`)
    if (a.server) {
      const after = await a.server(page, p)
      const want = a.expect(before, p)
      if (after !== want) probsR.push(`server ${JSON.stringify(after)}, diharapkan ${JSON.stringify(want)} (duplikat?)`)
    }
    if (probsR.length) { await snapFail(page, `${a.id}-retry`); record(`${a.id} retry`, false, probsR.join('; ')) }
    else { a.success?.(p); record(`${a.id} retry`, true, `Idempotency-Key sama (${(seen[0] ?? '').slice(0, 8)}…), 1 record`) }
  } catch (err) {
    await snapFail(page, `${a.id}-fail-error`)
    record(`${a.id} 500/retry`, false, `setup: ${jsErrs.at(-1) ? `js: ${jsErrs.at(-1)} | ` : ''}${(err.message.split('\n').find((l) => l.includes('waiting for') || l.includes('- ')) ?? err.message.split('\n')[0]).trim().slice(0, 300)}`)
  } finally {
    await page.close().catch(() => {})
  }
  await fresh?.close().catch(() => {})
}

async function runOffline() {
  // Sesi dibawa dari konteks utama (bukan login ulang): sandi admin mungkin sudah diganti tes O8
  const c = await browser.newContext({ ...ctxOpts, storageState: await ctx.storageState() })
  const page = await c.newPage()
  const name = 'offline O3-ack'
  try {
    await openAlarm(page, 'E2E alarm 3')
    await c.setOffline(true)
    await page.getByRole('button', { name: 'Tangani', exact: true }).click()
    const pendingOff = await page.locator(PENDING).first().waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)
    await c.setOffline(false)
    await page.waitForFunction(noPending, null, { timeout: 15000 }).catch(() => {})
    const acked = rows(await getJson(page, '/api/alarms?state=ack&limit=500'), 'alarms').some((a) => a.name === 'E2E alarm 3')
    const failed = await page.locator('[data-pending="failed"]').count()
    if (pendingOff && acked && failed === 0) record(name, true, 'pending saat offline, terkirim setelah online')
    else record(name, false, `pending=${pendingOff} terkirim=${acked} failed=${failed}`)
  } catch (err) {
    await snapFail(page, 'offline')
    record(name, false, err.message.split('\n')[0])
  } finally {
    await c.close().catch(() => {})
  }
}

try {
  await login(ctx, GATE_USER, GATE_PASS)
  await login(pwCtx, PWD_USER, PWD_PASS)
  for (const a of ACTIONS) {
    const [pd, pf] = PARAMS[a.id]
    await runDelayed(a, pd)
    await runFail(a, pf)
  }
  await runOffline()
} catch (err) {
  console.error('[e2e-opt] setup gagal:', err?.message || err)
  results.push({ name: 'setup', ok: false })
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
out(`RINGKASAN ${results.length - failed.length}/${results.length} lulus`)
if (failShots.length) out(`screenshot kegagalan: ${failShots.join(' ')}`)
process.exitCode = failed.length ? 1 : 0
