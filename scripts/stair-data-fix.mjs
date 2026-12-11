#!/usr/bin/env node
// Perbaikan data tangga live lewat MCP (plan_changes lalu apply_changes; server menyimpan versi sebelum menulis, bisa dikembalikan di menu Versi).
// 1) GKT: bordes tangga U inti barat dan inti tengah dipindah dari ujung barat ke ujung timur, sama dengan inti timur:
//    naik dari lajur selatan, bordes setengah lantai di timur, lanjut lajur utara. Potongan tangga inti itu dicerminkan
//    terhadap garis utara-selatan di tengah inti (kotak inti tidak berubah). Hanya ID tangga yang tertulis di bawah yang disentuh.
// 2) Gedung lain: laporan tangga (lantai, ukuran, landai, peringatan validator). Tidak ditulis.
// Idempoten: run kedua tidak mengubah apa pun.
//
// Pakai (di dalam kontainer):  NETMAP_MCP_TOKEN=nmt_… node scripts/stair-data-fix.mjs --dry-run   (tidak menulis)
//                              NETMAP_MCP_TOKEN=nmt_… node scripts/stair-data-fix.mjs             (tulis)
// NETMAP_URL bawaan http://127.0.0.1:5173. Token juga dari NETMAP_TOKEN atau file NETMAP_MCP_TOKEN_FILE. Token tidak dicetak.
// Exit 0 = beres, 1 = cek gagal (tidak ada yang ditulis bila gagal sebelum apply), 2 = konfigurasi salah.
import { readFileSync } from 'node:fs'
const URL_ = (process.env.NETMAP_URL || 'http://127.0.0.1:5173').replace(/\/+$/, '')
const tokenFile = process.env.NETMAP_MCP_TOKEN_FILE
const TOKEN = (process.env.NETMAP_MCP_TOKEN || process.env.NETMAP_TOKEN || (tokenFile ? readFileSync(tokenFile, 'utf8') : '')).trim()
const BUILDING = process.env.GKT_ID ?? 'r-mx71kpiq7szn'
const APPLY = !process.argv.includes('--dry-run')
if (!TOKEN) { console.error('Token MCP wajib: NETMAP_MCP_TOKEN, NETMAP_TOKEN, atau NETMAP_MCP_TOKEN_FILE (env)'); process.exit(2) }
const hide = (s) => String(s).split(TOKEN).join('[token]')
const log = (...a) => console.log(...a.map(hide))
log(`mode: ${APPLY ? 'TULIS' : 'dry run (tidak menulis)'}, server ${URL_}`)
const die = (msg) => { console.error(hide(`GAGAL: ${msg}`)); process.exit(1) }

// Tangga GKT per inti (ID dari data live 11 Des 2026). Inti barat lebar 5,84 m, inti tengah 6,41 m.
const CORES = {
  barat: { widthM: 5.84, ids: ['s-mx72v3qn2gyv', 's-mx72vb1loubk', 's-mx72vf1hwgx4', 's-mx74pk1rzpxo', 's-mx74pmp6aqqa', 's-mx74pqfwe9s6', 's-mx74qvcd8gxs', 's-mx74qz21439m', 's-mx74r5vbo3uk', 's-mx74ri0b5xol', 's-mx74rkti4v0f', 's-mx74ro98mi1r', 's-mx74rxunxyat', 's-mx74s1b5f3fs', 's-mx74s3l9r4q3', 's-mx74sjinpdtb', 's-mx74smkjw3kk', 's-mx74sqc4uadj', 's-mx74t1ilvy31', 's-mx74t5mlv7xe', 's-mx74t7xtdkgg'] },
  tengah: { widthM: 6.41, ids: ['s-mx743elg3uar', 's-mx744im2gcbu', 's-mx744q06s7so', 's-mx744vbyfqsu', 's-mx74511g76r0', 's-mx7490zodtsb', 's-mx7493t9eqic', 's-mx7496q0yimk', 's-mx7499x3aps1', 's-mx749dgc8bc6', 's-mx75pha5zuk5', 's-mx75pjxgb10v', 's-mx75pmyk8uqh', 's-mx75pq65xsym', 's-mx75pswdn1rx', 's-mx75qozy1k9k', 's-mx75qsoa2ntt', 's-mx75qv75n01f', 's-mx75qynv5vcj', 's-mx75r24a7j2o', 's-mx75re4tncgg', 's-mx75rfy8dw8d', 's-mx75rhs9dpo7', 's-mx75rjvteoin', 's-mx75rn88rj7f', 's-mx75rqmqhz55', 's-mx75rsg3s2l2', 's-mx75ruz0fozd', 's-mx75rwji30xw', 's-mx75ryl2hvgh', 's-mx75syeikr6s', 's-mx75tn9bx0ju', 's-mx75tq6ipjjg', 's-mx75tt0h5beq', 's-mx75tuwro144'] },
}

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

// ---- Baca tangga GKT di semua lantai
async function readStairs(bid = BUILDING) {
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
const mx = (lat) => 111320 * Math.cos((lat * Math.PI) / 180)
const same = (a, b) => a.length === b.length && a.every((p, i) => Math.abs(p[0] - b[i][0]) < 1e-9 && Math.abs(p[1] - b[i][1]) < 1e-9)
const bboxOf = (rings) => { const q = rings.flat(); return { x0: Math.min(...q.map((p) => p[0])), x1: Math.max(...q.map((p) => p[0])), y0: Math.min(...q.map((p) => p[1])), y1: Math.max(...q.map((p) => p[1])) } }
const areaOf = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0)) / 2

// Inti: cek ID lengkap, salinan sama, lebar cocok, tidak ada tangga lain di dalam kotak inti; lalu letak bordes
function inspect(name, core, groups) {
  const miss = core.ids.filter((id) => !groups.has(id))
  if (miss.length) die(`inti ${name}: ${miss.length} tangga tidak ditemukan (${miss.slice(0, 3).join(', ')})`)
  const rings = new Map()
  for (const id of core.ids) {
    const g = groups.get(id), r0 = g.rooms[0].polygon
    if (!g.rooms.every((r) => same(r.polygon, r0))) die(`inti ${name}: salinan tangga ${id} tidak sama di semua lantai`)
    rings.set(id, r0)
  }
  const bb = bboxOf([...rings.values()]), lat = (bb.y0 + bb.y1) / 2, wM = (bb.x1 - bb.x0) * mx(lat)
  if (Math.abs(wM - core.widthM) > 0.1) die(`inti ${name}: lebar ${wM.toFixed(2)} m, harusnya ${core.widthM} m`)
  for (const [id, g] of groups) {
    if (core.ids.includes(id)) continue
    const inside = g.rooms[0].polygon.filter((p) => p[0] > bb.x0 + 1e-7 && p[0] < bb.x1 - 1e-7 && p[1] > bb.y0 + 1e-7 && p[1] < bb.y1 - 1e-7).length
    if (inside >= 2) die(`inti ${name}: tangga lain ${id} ada di dalam kotak inti`)
  }
  const lands = core.ids.filter((id) => groups.get(id).ramp)
  if (!lands.length) die(`inti ${name}: tidak ada potongan bordes (landai)`)
  const la = lands.reduce((s, id) => s + areaOf(rings.get(id)), 0)
  const cx = lands.reduce((s, id) => { const r = rings.get(id); return s + (r.reduce((t, p) => t + p[0], 0) / r.length) * areaOf(r) }, 0) / la
  const mid = (bb.x0 + bb.x1) / 2
  return { rings, bb, wM, landsAt: cx < mid ? 'barat' : 'timur', landM: ((cx - bb.x0) * mx(lat)).toFixed(2), lands: lands.length }
}

// ---- Laporan tangga gedung lain (baca saja)
async function report() {
  const { data: lb } = await tool('list_buildings')
  for (const b of lb.buildings ?? []) {
    if (b.id === BUILDING) continue
    const { groups } = await readStairs(b.id)
    if (!groups.size) continue
    const v = await tool('validate_map', { building: b.id })
    const warn = (v.data.warnings ?? []).filter((x) => x.type === 'stair_size')
    log(`laporan ${b.name}: ${groups.size} tangga, ${warn.length} peringatan ukuran tangga`)
    for (const [id, g] of groups) {
      const q = g.rooms[0].polygonM ?? [], xs = q.map((p) => p[0]), ys = q.map((p) => p[1])
      const size = q.length ? `${(Math.max(...xs) - Math.min(...xs)).toFixed(2)} × ${(Math.max(...ys) - Math.min(...ys)).toFixed(2)} m` : '?'
      const lv = [...new Set(g.rooms.map((r) => r.level))].sort((a, c) => a - c).join(',')
      const w = warn.filter((x) => g.rooms.some((r) => r.id === x.id)).map((x) => x.warning)
      log(`  ${id} "${g.rooms[0].name}" lantai [${lv}] ${size} ${g.rooms[0].shape ?? ''}${g.ramp ? ' landai' : ''}${w.length ? ` | ${w[0]}` : ''}`)
    }
  }
}

// ---- GKT: pindah bordes inti barat dan tengah ke ujung timur
async function gkt() {
  const { groups } = await readStairs()
  const ops = [], cores = {}
  for (const [name, core] of Object.entries(CORES)) {
    const c = inspect(name, core, groups)
    cores[name] = c
    log(`inti ${name}: ${core.ids.length} tangga, ${c.lands} potongan bordes, lebar ${c.wM.toFixed(2)} m, bordes sekarang di ujung ${c.landsAt} (titik berat ${c.landM} m dari tepi barat)`)
    if (c.landsAt === 'timur') continue
    for (const [id, ring] of c.rings) {
      const roomId = groups.get(id).rooms[0].id
      ops.push({ op: 'move_stair', stair: roomId, polygon: ring.map((p) => [c.bb.x0 + c.bb.x1 - p[0], p[1]]) })
    }
  }
  if (!ops.length) { log('Semua bordes sudah di ujung timur. Tidak ada yang diubah.'); return 0 }

  const p = await tool('plan_changes', { ops })
  if (p.isError || !p.data.planToken) die(`plan_changes: ${JSON.stringify(p.data.errors ?? p.data).slice(0, 1500)}`)
  const moved = (p.data.diff ?? []).filter((d) => d.kind === 'rooms' && d.action === 'ubah').length
  log(`dry run: ${ops.length} op move_stair, ${moved} salinan ruangan tangga berubah. Ringkasan: ${p.data.summary}`)
  for (const w of p.data.warnings ?? []) log(`  peringatan: ${w}`)
  if ((p.data.diff ?? []).some((d) => d.kind !== 'rooms' || d.action !== 'ubah')) die('dry run menyentuh selain ruangan tangga; dibatalkan')
  if (!APPLY) { log('Dry run saja. Jalankan lagi tanpa --dry-run untuk menulis.'); return 0 }

  const a = await tool('apply_changes', { planToken: p.data.planToken })
  if (a.isError) die(`apply_changes: ${JSON.stringify(a.data).slice(0, 1500)}`)
  log(`diterapkan: ${a.data.applied} perubahan. Versi sebelum edit: ${a.data.versionId} (bisa dikembalikan di menu Versi).`)

  // Baca balik: bordes kedua inti sekarang di ujung timur, kotak inti tidak berubah
  const after = (await readStairs()).groups
  let bad = 0
  for (const [name, core] of Object.entries(CORES)) {
    const c = inspect(name, core, after)
    const sameBox = ['x0', 'x1', 'y0', 'y1'].every((k) => Math.abs(c.bb[k] - cores[name].bb[k]) < 1e-8)
    log(`sesudah: inti ${name}: bordes di ujung ${c.landsAt}, kotak inti ${sameBox ? 'sama' : 'BERUBAH'}`)
    if (c.landsAt !== 'timur' || !sameBox) bad++
  }
  const v = await tool('validate_map', { building: BUILDING })
  log(`validate_map GKT: ${JSON.stringify(v.data.summary ?? {})}`)
  return bad ? 1 : 0
}

const code = await gkt()
await report()
process.exit(code)
