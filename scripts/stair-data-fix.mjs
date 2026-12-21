#!/usr/bin/env node
// Rancang ulang data tangga live lewat MCP (plan_changes lalu apply_changes; server menyimpan versi "Sebelum edit AI" sebelum menulis,
// bisa dikembalikan di menu Versi). Bahar (11 Des 2026): jangan ikut gambar tangga lama, banyak ukuran dan posisinya salah.
//
// Untuk tiap gedung: semua ruangan tangga dikelompokkan per inti (jejak yang saling menempel ≤ 30 cm, semua lantai digabung).
// Inti dirancang ulang bila: terpotong-potong (> 1 tangga), ada bordes yang digambar sebagai landai, atau jauh lebih besar dari
// tangga yang nyaman (> 1,8 × luas ideal). Penggantinya satu tangga U dari lantai terbawah sampai teratas inti itu:
// - tanjakan ±17 cm, injakan 30 cm, lebar lajur 1,5 m, celah tengah 20 cm, bordes setengah lantai sedalam lebar lajur;
// - lari timur–barat bila muat (naik dari lajur selatan, bordes di ujung timur, lanjut lajur utara, seperti yang Bahar jelaskan untuk GKT),
//   selain itu lari utara–selatan (naik dari lajur barat, bordes di ujung utara);
// - diletakkan di dalam jejak tangga lama (tidak menimpa ruangan atau koridor lain), menempel ke sisi bordes bila bisa.
// Inti yang tidak bisa dirancang rapi dibiarkan dan dilaporkan. Idempoten: run kedua tidak mengubah apa pun.
//
// Pakai (di dalam kontainer):  NETMAP_MCP_TOKEN=nmt_… node scripts/stair-data-fix.mjs --dry-run   (tidak menulis)
//                              NETMAP_MCP_TOKEN=nmt_… node scripts/stair-data-fix.mjs             (tulis)
// NETMAP_URL bawaan http://127.0.0.1:3073. Token juga dari NETMAP_TOKEN atau file NETMAP_MCP_TOKEN_FILE. Token tidak dicetak.
// FLOOR_H (m, bawaan 3,5) dipakai untuk ukuran tangga. Exit 0 = beres, 1 = ada yang gagal, 2 = konfigurasi salah.
import { readFileSync } from 'node:fs'
const URL_ = (process.env.NETMAP_URL || 'http://127.0.0.1:3073').replace(/\/+$/, '')
const tokenFile = process.env.NETMAP_MCP_TOKEN_FILE
const TOKEN = (process.env.NETMAP_MCP_TOKEN || process.env.NETMAP_TOKEN || (tokenFile ? readFileSync(tokenFile, 'utf8') : '')).trim()
const APPLY = !process.argv.includes('--dry-run')
const FLOOR_H = Number(process.env.FLOOR_H) || 3.5
if (!TOKEN) { console.error('Token MCP wajib: NETMAP_MCP_TOKEN, NETMAP_TOKEN, atau NETMAP_MCP_TOKEN_FILE (env)'); process.exit(2) }
const hide = (s) => String(s).split(TOKEN).join('[token]')
const log = (...a) => console.log(...a.map(hide))
log(`mode: ${APPLY ? 'TULIS' : 'dry run (tidak menulis)'}, server ${URL_}`)
const die = (msg) => { console.error(hide(`GAGAL: ${msg}`)); process.exit(1) }

// ---- Klien MCP minimal (sama dengan scripts/mcp-live-check.mjs)
let rpcId = 0
async function rpc(method, params, notify = false) {
  const body = notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: ++rpcId, method, params }
  let res
  try {
    res = await fetch(`${URL_}/mcp`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(60_000),
    })
  } catch (e) { throw new Error(`gagal menghubungi ${URL_}/mcp: ${e.message}`) }
  if (notify) return null
  const text = await res.text()
  let msg
  if ((res.headers.get('content-type') ?? '').includes('text/event-stream')) {
    const line = text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).find((l) => l.includes('"id"'))
    msg = line ? JSON.parse(line) : null
  } else { try { msg = JSON.parse(text) } catch { msg = null } }
  if (!res.ok && !msg?.error) throw new Error(`HTTP ${res.status} dari /mcp: ${text.slice(0, 300)}`)
  if (msg?.error) throw new Error(`MCP ${method}: ${msg.error.message ?? JSON.stringify(msg.error)} (HTTP ${res.status})`)
  return msg.result
}
async function tool(name, args = {}) {
  const r = await rpc('tools/call', { name, arguments: args })
  const text = r?.content?.[0]?.text ?? '{}'
  let data
  try { data = JSON.parse(text) } catch { data = { error: text } }
  return { isError: !!r?.isError, data }
}

// ---- Baca semua tangga satu gedung di semua lantai
async function readStairs(bid) {
  const { data: lb } = await tool('list_buildings')
  const b = lb.buildings?.find((x) => x.id === bid)
  if (!b) die(`gedung ${bid} tidak ada`)
  const groups = new Map() // id tangga → { rooms: [{id, level, polygon}], ramp }
  for (const f of b.floors) {
    const { isError, data } = await tool('get_floor', { buildingId: bid, level: f.level })
    if (isError) die(`get_floor ${f.level}: ${JSON.stringify(data).slice(0, 300)}`)
    for (const r of data.rooms ?? []) {
      if (r.kind !== 'stair') continue
      if (!r.stair) die('server belum memberi id tangga di get_floor: deploy alpha terbaru dulu')
      const g = groups.get(r.stair) ?? { rooms: [], ramp: false }
      g.rooms.push({ id: r.id, level: f.level, polygon: r.polygon, polygonM: r.polygonM, name: r.name, shape: r.shape })
      g.ramp ||= !!r.ramp
      groups.set(r.stair, g)
    }
  }
  return { b, groups }
}

// ---- Rumus ukuran (sama dengan server/stairCalc.ts: tanjakan ideal 17 cm, maks. 18 cm, injakan 30 cm)
const LANE = 1.5, WELL = 0.2, TREAD = 0.3, GAP = 0.3
function riserCount(rise) { let n = Math.max(1, Math.round(rise / 0.17)); while (rise / n > 0.18 + 1e-9) n++; return n }
function ideal(rise) { const n = riserCount(rise), n1 = Math.ceil(n / 2); return { L: (n1 - 1) * TREAD + LANE, W: 2 * LANE + WELL } }
const r2 = (x) => Math.round(x * 100) / 100
const bboxOf = (q) => ({ x0: Math.min(...q.map((p) => p[0])), x1: Math.max(...q.map((p) => p[0])), y0: Math.min(...q.map((p) => p[1])), y1: Math.max(...q.map((p) => p[1])) })
const areaOf = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0)) / 2
const touch = (a, b) => a.x0 <= b.x1 + GAP && b.x0 <= a.x1 + GAP && a.y0 <= b.y1 + GAP && b.y0 <= a.y1 + GAP
const inPoly = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c } return c }

// Inti = tangga yang jejaknya saling menempel (semua lantai digabung)
function coresOf(groups) {
  const list = [...groups].map(([sid, g]) => ({ sid, g, rings: [...new Map(g.rooms.map((r) => [JSON.stringify(r.polygonM), r.polygonM])).values()] }))
  for (const x of list) x.bb = bboxOf(x.rings.flat())
  const par = list.map((_, i) => i), find = (i) => (par[i] === i ? i : (par[i] = find(par[i])))
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (touch(list[i].bb, list[j].bb)) par[find(i)] = find(j)
  const out = new Map()
  list.forEach((x, i) => out.set(find(i), [...(out.get(find(i)) ?? []), x]))
  return [...out.values()].map((xs) => ({
    stairs: xs, bb: bboxOf(xs.flatMap((x) => x.rings.flat())), rings: xs.flatMap((x) => x.rings),
    levels: [...new Set(xs.flatMap((x) => x.g.rooms.map((r) => r.level)))].sort((a, b) => a - b),
    ramp: xs.some((x) => x.g.ramp),
  }))
}

// Bagian kotak inti yang tertutup potongan lama (grid 25 cm). ≥ 70%: celah di antara potongan (celah tengah U, sela 2 cm) = ruang tangga
function coverage(bb, rings) {
  const nx = Math.max(2, Math.ceil((bb.x1 - bb.x0) / 0.25)), ny = Math.max(2, Math.ceil((bb.y1 - bb.y0) / 0.25))
  let hit = 0
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (rings.some((r) => inPoly([bb.x0 + ((i + 0.5) * (bb.x1 - bb.x0)) / nx, bb.y0 + ((j + 0.5) * (bb.y1 - bb.y0)) / ny], r))) hit++
  return hit / (nx * ny)
}
// Jejak baru di dalam jejak lama (semua titik grid 25 cm di dalam salah satu potongan lama)
function insideOld(rect, rings) {
  const b = bboxOf(rect), nx = Math.max(2, Math.ceil((b.x1 - b.x0) / 0.25)), ny = Math.max(2, Math.ceil((b.y1 - b.y0) / 0.25))
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
    const p = [b.x0 + 0.02 + ((b.x1 - b.x0 - 0.04) * i) / nx, b.y0 + 0.02 + ((b.y1 - b.y0 - 0.04) * j) / ny]
    if (!rings.some((r) => inPoly(p, r))) return false
  }
  return true
}
// Calon jejak: ring [awal·lajur1, akhir·lajur1, akhir·lajur2, awal·lajur2] (sisi pertama = arah lari, lebih panjang dari lebar)
function design(core, rise) {
  const { L: Li, W: Wi } = ideal(rise), bb = core.bb
  const out = []
  for (const ew of [true, false]) {
    const runBox = ew ? bb.x1 - bb.x0 : bb.y1 - bb.y0, crossBox = ew ? bb.y1 - bb.y0 : bb.x1 - bb.x0
    const L = Math.min(Li, runBox), W = Math.min(Wi, crossBox)
    if (L < 3 || W < 2.3 || L <= W + 0.05) continue
    const short = (Li - L) + (Wi - W)
    // sepanjang lari: menempel ke ujung bordes (timur/utara), lalu tengah, lalu ujung awal; melintang: tengah, lalu kedua tepi
    const runLo = ew ? bb.x0 : bb.y0, runHi = ew ? bb.x1 : bb.y1, crLo = ew ? bb.y0 : bb.x0, crHi = ew ? bb.y1 : bb.x1
    const alongs = [runHi - L, (runLo + runHi - L) / 2, runLo], crosses = [(crLo + crHi - W) / 2, crLo, crHi - W]
    for (const a of alongs) for (const c of crosses) {
      const P = (t, w) => (ew ? [r2(a + t), r2(c + w)] : [r2(c + w), r2(a + t)])
      const ring = [P(0, 0), P(L, 0), P(L, W), P(0, W)]
      out.push({ ring, ew, L, W, short })
    }
  }
  out.sort((p, q) => p.short - q.short || Number(q.ew) - Number(p.ew))
  const full = coverage(bb, core.rings) >= 0.7
  return out.find((c) => full || insideOld(c.ring, core.rings))
}

const ops = [], notes = []
let failed = 0
const { data: lb } = await tool('list_buildings')
for (const b of lb.buildings ?? []) {
  const { groups } = await readStairs(b.id)
  if (!groups.size) continue
  const plan = []
  for (const core of coresOf(groups)) {
    const levels = core.levels, rise = FLOOR_H
    if (levels.length < 2) continue
    const id = ideal(rise), area = areaOf(core.stairs[0].rings[0])
    const where = `${b.name} inti x ${r2(core.bb.x0)}..${r2(core.bb.x1)} y ${r2(core.bb.y0)}..${r2(core.bb.y1)} (${r2(core.bb.x1 - core.bb.x0)} × ${r2(core.bb.y1 - core.bb.y0)} m), lantai ${levels[0]}–${levels[levels.length - 1]}`
    const why = core.stairs.length > 1 ? `terpotong jadi ${core.stairs.length} tangga` : core.ramp ? 'bordes digambar sebagai landai' : area > 1.8 * id.L * id.W ? `terlalu besar (${r2(area)} m², ideal ${r2(id.L * id.W)} m²)` : ''
    if (!why) { log(`  rapi: ${where}`); continue }
    const d = design(core, rise)
    if (!d) { notes.push(`DIBIARKAN: ${where}: ${why}; tidak ada jejak U yang muat di dalam jejak lama`); continue }
    log(`  rancang ulang: ${where}: ${why} → U ${r2(d.L)} × ${r2(d.W)} m, ${d.ew ? 'lari timur–barat, naik dari lajur selatan, bordes di timur' : 'lari utara–selatan, naik dari lajur barat, bordes di utara'}, jejak ${JSON.stringify(d.ring)}`)
    for (const s of core.stairs) plan.push({ op: 'delete_room', room: s.g.rooms[0].id })
    plan.push({ op: 'add_stair', building: b.id, fromLevel: levels[0], toLevel: levels[levels.length - 1], shape: 'u', polygonM: d.ring })
  }
  if (!plan.length) { log(`${b.name}: ${groups.size} tangga, semua rapi`); continue }
  ops.push({ b, plan })
}
for (const n of notes) log(n)
if (!ops.length) { log('Tidak ada tangga yang perlu dirancang ulang. Tidak ada yang diubah.'); process.exit(0) }

for (const { b, plan } of ops) {
  if (plan.length > 200) { log(`${b.name}: ${plan.length} op > 200, dilewati`); failed++; continue }
  const p = await tool('plan_changes', { ops: plan })
  if (p.isError || !p.data.planToken) { log(`${b.name}: plan_changes gagal: ${JSON.stringify(p.data.errors ?? p.data).slice(0, 1500)}`); failed++; continue }
  const diff = p.data.diff ?? []
  log(`${b.name}: dry run ${plan.length} op. Ringkasan: ${p.data.summary}`)
  for (const w of p.data.warnings ?? []) log(`  peringatan: ${w}`)
  const bad = diff.filter((x) => !(x.kind === 'rooms' || (x.kind === 'doors' && x.action === 'hapus')))
  if (bad.length) { log(`${b.name}: dry run menyentuh selain ruangan tangga/pintunya (${bad.length}); dilewati`); failed++; continue }
  if (!APPLY) continue
  const a = await tool('apply_changes', { planToken: p.data.planToken })
  if (a.isError) { log(`${b.name}: apply_changes gagal: ${JSON.stringify(a.data).slice(0, 1500)}`); failed++; continue }
  log(`${b.name}: diterapkan ${a.data.applied} perubahan. Versi sebelum edit: ${a.data.versionId} (bisa dikembalikan di menu Versi).`)
  const v = await tool('validate_map', { building: b.id })
  const sw = (v.data.warnings ?? []).filter((x) => x.type === 'stair_size')
  log(`${b.name}: validate_map ${JSON.stringify(v.data.summary ?? {})}, peringatan ukuran tangga ${sw.length}`)
}
if (!APPLY) log('Dry run saja. Jalankan lagi tanpa --dry-run untuk menulis.')
process.exit(failed ? 1 : 0)
