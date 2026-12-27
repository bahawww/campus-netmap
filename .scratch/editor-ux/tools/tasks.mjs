// 6 tugas inti editor. Tiap tugas = daftar langkah {n, run(c, p, st)}; ubah selector di STEPS bila UI berubah.
// Penghitung: klik, ketukan tombol, jarak kursor (px). Keluaran JSON ke stdout dan /out/tasks.json.
import { open, enterEdit, counted } from './lib.mjs'
import { writeFileSync } from 'fs'
const { b, p } = await open({ w: +(process.env.W || 1440), h: +(process.env.H || 900) }); await enterEdit(p)
await p.waitForTimeout(3000)
const c = counted(p)
const btn = (n) => p.getByRole('button', { name: n, exact: typeof n === 'string' })
// Posisi relatif pil "Mengedit:" (DOM) karena kamera bergeser tiap kali panel properti muncul
const pillBox = async () => { const r = await p.getByText(/^Mengedit:/).first().boundingBox(); return { cx: r.x + r.width / 2, top: r.y + r.height } }
// jumlah perangkat lantai aktif dari grup "Perangkat" di pohon Lapisan
const devCount = async () => +(((await p.getByRole('treeitem', { name: /^Perangkat/ }).first().innerText()).match(/(\d+)\s*$/) || [0, -99])[1])
const pill = pillBox
const props = () => p.getByRole('region', { name: 'Properti' }).first()
const nameInput = () => p.getByRole('textbox', { name: /^Nama ruangan$/ })
// titik di dalam ruangan UJI-1 (digambar di tugas a), relatif pil.
const inRoom = async () => { const { cx, top } = await pill(); return [cx - 2, top + 94] }
const T = {}
T.a_gambar_ruangan = [
  { n: 'alat ruangan (dok, bawaan kotak)', run: () => c.clickEl(btn('Ruangan')) },
  { n: 'sudut 1', run: async () => { const { cx, top } = await pill(); await c.click(cx - 45, top + 60) } },
  { n: 'sudut 2', run: async () => { const { cx, top } = await pill(); await c.click(cx + 45, top + 105); await p.waitForTimeout(900) } },
  { n: 'isi nama UJI-1', run: async () => { await c.fill(nameInput(), 'UJI-1'); await p.waitForTimeout(500) } },
  { n: 'cek', run: async (_c, _p, st) => { st.ok = (await nameInput().inputValue()) === 'UJI-1' } },
]
// Jalur baru: pilih ruangan lalu chip "Tambah di ruangan ini" (AP) di Properti; perangkat masuk ruangan + terpilih
T.b_taruh_ap = [
  { n: 'klik baris UJI-1 di Lapisan', run: async (_c, _p, st) => { st.d0 = await devCount(); await c.clickEl(p.getByRole('treeitem', { name: /^UJI-1/ })); await p.waitForTimeout(1200) } },
  { n: 'chip AP di Properti', run: async () => { await c.clickEl(props().getByRole('button', { name: 'AP', exact: true })); await p.waitForTimeout(900) } },
  { n: 'cek', run: async (_c, _p, st) => { const t = await props().innerText(); st.ok = (await devCount()) === st.d0 + 1 && /^AP /m.test(t) && /UJI-1/.test(t)
    // baris Lapisan memperbesar kamera: muat ulang agar titik relatif pil tugas c sama dengan baseline (tidak dihitung)
    await p.reload(); await p.waitForTimeout(4000); await enterEdit(p); await p.waitForTimeout(3000) } },
]
T.c_kabel_ap_ke_switch = [
  { n: 'alat kabel (dok)', run: () => c.clickEl(btn('Kabel')) },
  { n: 'klik AP', run: async () => { const [x, y] = await inRoom(); await c.click(x, y) } },
  { n: 'klik switch terdekat', run: async () => { const { cx, top } = await pill(); await c.click(cx + 25, top + 138); await p.waitForTimeout(900) } },
  { n: 'cek', run: async (_c, _p, st) => { st.ok = (await props().getByText(/↔/).count()) > 0 } },
]
// Baru (tanpa baseline): klik dua kali ruangan = ganti nama; Esc kembali ke peta dengan pilihan tetap
T.g_ganti_nama_dblklik = [
  // persiapan kamera (tidak dihitung): peta lantai padat, jadi perbesar ke UJI-1 lewat baris Lapisan lalu lepas pilihan; titik dari pegangan sudut ruangan
  { n: 'cek persiapan', run: async (_c, _p, st) => {
    await p.getByRole('treeitem', { name: /^UJI-1/ }).click(); await p.waitForTimeout(1500)
    const bs = (await Promise.all((await p.locator('[title^="Seret: ubah bentuk"]').all()).map((l) => l.boundingBox()))).filter(Boolean)
    const xs = bs.map((b) => b.x), ys = bs.map((b) => b.y)
    st.at = [Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * 0.25, Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * 0.25]
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(500)
  } },
  { n: 'klik dua kali ruangan UJI-1', run: async (_c, _p, st) => { const [x, y] = st.at; c.s.clicks += 2; await c.move(x, y); await p.mouse.dblclick(x, y); await p.waitForTimeout(700) } },
  { n: 'ketik UJI-2', run: async (_c, _p, st) => { st.focused = await p.evaluate(() => document.activeElement?.hasAttribute('data-rename')); await c.type('UJI-2'); await p.waitForTimeout(400) } },
  { n: 'Esc ke peta', run: async () => { await c.press('Escape'); await p.waitForTimeout(400) } },
  { n: 'cek', run: async (_c, _p, st) => {
    st.onMap = await p.evaluate(() => document.activeElement === document.body || document.activeElement?.classList.contains('maplibregl-canvas'))
    st.kept = (await btn('Lepas pilihan').count()) > 0
    st.ok = st.focused && st.onMap && st.kept && (await nameInput().inputValue()) === 'UJI-2' && (await p.getByRole('treeitem', { name: /^UJI-2/ }).count()) === 1 && (await p.getByRole('treeitem', { name: /^UJI-1/ }).count()) === 0
  } },
]
// "+" di pemilih lantai langsung memfokus "Nama lantai baru"; Enter menambah
T.d_tambah_lantai = [
  { n: '+ tambah lantai (atas)', run: async (_c, _p, st) => { st.l0 = await p.getByRole('radio', { name: /^L\d/ }).count(); await c.clickEl(btn('Tambah lantai')); await p.waitForTimeout(500) } },
  { n: 'ketik UJI-L3 + Enter', run: async () => { await c.type('UJI-L3'); await c.press('Enter'); await p.waitForTimeout(900) } },
  { n: 'cek', run: async (_c, _p, st) => { st.ok = (await p.getByRole('radio', { name: /^L\d/ }).count()) === st.l0 + 1 } },
]
T.e_periksa_perbaiki = [
  { n: 'buka Periksa (kaki Lapisan)', run: () => c.clickEl(btn(/^Periksa denah/)) },
  { n: 'klik Perbaiki pertama', run: async (_c, _p, st) => { const f = btn(/^Perbaiki/); st.n = await f.count(); if (st.n) { await c.clickEl(f); await p.waitForTimeout(800) } } },
  { n: 'cek', run: async (_c, _p, st) => { st.ok = st.n > 0 } },
]
T.f_mode_gedung_kembali = [
  { n: 'Ubah bentuk gedung (Properti tanpa pilihan)', run: async () => { await c.clickEl(btn('Ubah bentuk gedung')); await p.waitForTimeout(700) } },
  { n: 'Kembali ke ruangan', run: async () => { await c.clickEl(btn('Kembali ke ruangan')); await p.waitForTimeout(700) } },
  { n: 'cek', run: async (_c, _p, st) => { st.ok = (await btn('Ruangan').count()) > 0 && (await btn('Ubah bentuk gedung').count()) > 0 } },
]
const only = (process.env.ONLY || '').split(',').filter(Boolean)
const out = { viewport: { w: +(process.env.W || 1440), h: +(process.env.H || 900) }, tasks: {} }
let i = 0
for (const [k, steps] of Object.entries(T)) {
  if (only.length && !only.includes(k)) continue
  // Esc pertama dari isian Properti hanya kembali ke peta; kedua melepas pilihan
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(500)
    c.reset(); const st = {}; const per = []; let err = null
  for (const s of steps) {
    const before = c.snap()
    try { if (s.n === 'cek' || s.n.startsWith('cek')) { const sn = c.snap(); await s.run(c, p, st); Object.assign(c.s, sn); } else await s.run(c, p, st) } catch (e) { err = `${s.n}: ${e.message.split('\n')[0]}`; break }
    const a = c.snap(); per.push({ n: s.n, clicks: a.clicks - before.clicks, keys: a.keys - before.keys, dist: a.dist - before.dist })
  }
  const tot = c.snap()
  out.tasks[k] = { ...tot, ok: !!st.ok && !err, err, st, steps: per.filter((s) => !s.n.startsWith('cek')) }
  await p.screenshot({ path: `/out/task-${String(++i)}-${k}.png` })
}
out.pageErrors = p.errs
writeFileSync('/out/tasks.json', JSON.stringify(out, null, 1)); console.log(JSON.stringify(out))
await b.close()
