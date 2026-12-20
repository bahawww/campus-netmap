import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import type { ServerPlugin } from './host.ts'
import { audit } from './audit.ts'
import { clientIp } from './auth.ts'
import { agentOrigin } from './collab.ts'
import { doc } from './doc.ts'
import { idemRun } from './idem.ts'
import { describe, findDevices, getFloor, getLinks, listBuildings, MAX_OPS, OpSchema, plan, recheck, RefError, summarize, validateMap, type Change } from './mcpMap.ts'
import { analyzeImpact, getCampusOverview, getDeviceDetails, getLiveStatus, getTopology, listVersions, suggestFixes, tracePath } from './mcpTopo.ts'
import { MCP_COOKBOOK_MD, MCP_GUIDE_MD, MCP_INSTRUCTIONS, promptAuditAndFix, promptDesignFloor, promptNetworkDeployment, promptTroubleshootOutage } from './mcpGuide.ts'
import { bearerOf, canWrite, tokens, type TokenUser } from './tokens.ts'
import { saveVersion } from './versions.ts'

// MCP (Model Context Protocol) di /mcp: agen AI membaca dan menyunting peta lewat Streamable HTTP, stateless (respons JSON, tanpa sesi).
// Dipasang SEBELUM gerbang auth (server/plugins.ts): /mcp tidak memakai cookie sesi, tapi token akses pribadi (Authorization: Bearer nmt_…).
// Hak token = peran pemiliknya saat ini: viewer atau token "baca saja" hanya boleh tool baca.
// Suntingan selalu dua tahap: plan_changes (dry run, tidak menyentuh dokumen) lalu apply_changes(planToken).

const MAX_BODY = 1024 * 1024
const PLAN_TTL = 10 * 60_000
const MAX_PLANS = 20 // rencana tersimpan per pengguna
const FAIL_WINDOW = 10 * 60_000, MAX_FAILS = 20 // token salah per IP

interface Plan { userId: number; t: number; changes: Change[]; summary: string; ops: number }
const plans = new Map<string, Plan>()
const prune = (now = Date.now()) => { for (const [k, p] of plans) if (now - p.t > PLAN_TTL) plans.delete(k) }
const fails = new Map<string, { n: number; t: number }>()

const ok = (v: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(v) }] })
const fail = (message: string, extra: Record<string, unknown> = {}): CallToolResult => ({ isError: true, content: [{ type: 'text', text: JSON.stringify({ error: message, ...extra }) }] })
// Galat rujukan (nama ambigu / tidak ditemukan) dijawab sebagai hasil tool dengan kandidat dan hint pemulihan, bukan galat protokol
const guard = (fn: () => unknown): CallToolResult => {
  try { return ok(fn()) } catch (e) {
    if (e instanceof RefError) return fail(e.message, { ...(e.hint ? { hint: e.hint } : {}), ...(e.candidates.length ? { candidates: e.candidates } : {}) })
    throw e
  }
}

const levelRef = z.union([z.number().int(), z.string().min(1).max(100)])
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }

function server(user: TokenUser) {
  const writable = canWrite(user)
  const s = new McpServer({ name: 'campus-netmap', version: '2.0.0' }, {
    instructions: MCP_INSTRUCTIONS,
  })

  // ---- Resources: panduan sistem, cookbook JSON, dan snapshot kampus live
  s.registerResource('campus-netmap-guide', 'netmap://guide', {
    title: 'Panduan Sistem Campus NetMap',
    description: 'Penjelasan model data (gedung, lantai, ruangan, pintu, tangga, perangkat, kabel), sistem koordinat localM, peta tool, dan aturan keselamatan edit.',
    mimeType: 'text/markdown',
  }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: MCP_GUIDE_MD }] }))

  s.registerResource('campus-netmap-cookbook', 'netmap://cookbook', {
    title: 'Cookbook Resep JSON MCP',
    description: 'Contoh JSON siap pakai untuk memasang perangkat & kabel, menggambar lantai lengkap dengan rectM + add_door + add_stair, diagnosis gangguan, dan perbaikan otomatis.',
    mimeType: 'text/markdown',
  }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: MCP_COOKBOOK_MD }] }))

  s.registerResource('campus-summary', 'netmap://campus/summary', {
    title: 'Ringkasan Kampus Live',
    description: 'Snapshot JSON langsung kondisi seluruh kampus: gedung, perangkat, kabel, status live, alarm akar, dan kesehatan peta.',
    mimeType: 'application/json',
  }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(getCampusOverview(doc, { role: user.role, canWrite: writable }), null, 2) }] }))

  // ---- Prompts: playbook terpandu agar model ringan tetap akurat di Digital Twin, Topologi, dan Edit Peta
  s.registerPrompt('design_floor_layout', {
    title: 'Rancang tata letak lantai',
    description: 'Alur terpandu menggambar ruangan, koridor, pintu, tangga, dan perangkat jaringan di satu lantai memakai rectM dan at.room.',
    argsSchema: {
      building: z.string().min(1).describe('ID atau nama gedung'),
      level: z.string().min(1).describe('level (0, 1, ...) atau nama lantai'),
      goal: z.string().min(1).describe('kebutuhan tata letak ruangan & jaringan'),
    },
  }, ({ building, level, goal }) => ({ messages: [{ role: 'user', content: { type: 'text', text: promptDesignFloor(building, level, goal) } }] }))

  s.registerPrompt('troubleshoot_outage', {
    title: 'Diagnosis gangguan jaringan',
    description: 'Alur terpandu mencari akar masalah (root cause), dampak (blast radius), jalur kabel putus, dan lokasi fisik perangkat.',
    argsSchema: {
      building: z.string().optional().describe('ID atau nama gedung (opsional, kosong = seluruh kampus)'),
      device: z.string().optional().describe('ID, nama, atau IP perangkat yang dikeluhkan (opsional)'),
    },
  }, ({ building, device }) => ({ messages: [{ role: 'user', content: { type: 'text', text: promptTroubleshootOutage(building, device) } }] }))

  s.registerPrompt('audit_and_fix_map', {
    title: 'Audit dan perbaiki peta',
    description: 'Alur terpandu memeriksa kualitas peta (suggest_fixes) dan menerapkan perbaikan aman lewat plan_changes -> apply_changes.',
    argsSchema: {
      building: z.string().optional().describe('ID atau nama gedung (opsional, kosong = seluruh peta)'),
    },
  }, ({ building }) => ({ messages: [{ role: 'user', content: { type: 'text', text: promptAuditAndFix(building) } }] }))

  s.registerPrompt('plan_network_deployment', {
    title: 'Rencanakan pemasangan perangkat & kabel',
    description: 'Alur terpandu menempatkan switch/AP, cek sisa port & batas UTP 100 m, alokasi IP bebas, dan menyambung kabel.',
    argsSchema: {
      building: z.string().min(1).describe('ID atau nama gedung'),
      requirement: z.string().min(1).describe('kebutuhan perangkat/jaringan yang ingin dipasang'),
      level: z.string().optional().describe('level atau nama lantai (opsional)'),
    },
  }, ({ building, requirement, level }) => ({ messages: [{ role: 'user', content: { type: 'text', text: promptNetworkDeployment(building, requirement, level) } }] }))

  // ---- Tool Baca: Orientasi & Digital Twin
  s.registerTool('get_campus_overview', {
    title: 'Ringkasan kampus', annotations: READ,
    description: 'Panggil pertama kali untuk memahami seluruh kampus dalam 1 langkah: jumlah gedung/lantai/ruangan/perangkat/kabel, status live online/mati, alarm akar masalah, ringkasan kesehatan peta, daftar gedung, dan hak akses token.',
  }, () => guard(() => getCampusOverview(doc, { role: user.role, canWrite: writable })))

  s.registerTool('list_buildings', {
    title: 'Daftar gedung', annotations: READ,
    description: 'Semua gedung dengan lantainya (level 0..n-1, nama lantai, jumlah ruangan/perangkat/pintu), titik tengah, kotak batas, dan ukuran dalam meter.',
  }, () => guard(() => listBuildings(doc)))

  s.registerTool('get_floor', {
    title: 'Isi satu lantai', annotations: READ,
    description: 'Isi lengkap satu lantai Digital Twin: ruangan (boundsM {x,y,widthM,depthM}, poligon [bujur, lintang] & meter lokal, luas m²), perangkat (titik + ruangan), pintu (lebar meter), kabel, denah, bbox, dan opsional asciiMap: true untuk melihat sketsa 2D ruangan & area kosong.',
    inputSchema: {
      buildingId: z.string().min(1).max(200).describe('ID atau nama gedung'),
      level: levelRef.describe('level (0 = lantai paling bawah) atau nama lantai'),
      asciiMap: z.boolean().optional().describe('true = sertakan peta ASCII 2D (36x14) untuk melihat letak ruangan dan ruang kosong secara visual'),
    },
  }, ({ buildingId, level, asciiMap }) => guard(() => getFloor(doc, buildingId, level, { asciiMap })))

  s.registerTool('find_devices', {
    title: 'Cari perangkat', annotations: READ,
    description: 'Cari perangkat menurut ID, nama, IP, MAC, model, atau nama ruangan (cocok persis diurutkan dulu). Kosongkan query untuk menampilkan semua.',
    inputSchema: {
      query: z.string().max(200), building: z.string().max(200).optional().describe('ID atau nama gedung'),
      type: z.enum(['router', 'switch', 'ap', 'server']).optional(), limit: z.number().int().min(1).max(100).optional().describe('default 20'),
    },
  }, ({ query, building, type, limit }) => guard(() => findDevices(doc, query, { building, type, limit })))

  s.registerTool('get_device_details', {
    title: 'Detail lengkap perangkat', annotations: READ,
    description: 'Inspeksi 1 panggilan lengkap satu perangkat: lokasi (gedung, lantai, ruangan, localM), status live & RTT & alarm aktif, port terpakai/kapasitas, PoE, RF WiFi, semua kabel, jalur uplink terdekat ke router inti, blast radius jika mati, dan tautan Digital Twin/Topologi.',
    inputSchema: { device: z.string().min(1).max(200).describe('ID, nama, atau IP perangkat') },
  }, ({ device }) => guard(() => getDeviceDetails(doc, device)))

  s.registerTool('get_links', {
    title: 'Kabel perangkat', annotations: READ,
    description: 'Semua kabel satu perangkat: lawan sambungan, port, jenis kabel, lengthM (jalur mendatar di peta) dan cableM (panjang kabel ditambah naik/turun lantai, seperti editor), dalam meter.',
    inputSchema: { deviceId: z.string().min(1).max(200).describe('ID, nama, atau IP perangkat') },
  }, ({ deviceId }) => guard(() => getLinks(doc, deviceId)))

  // ---- Tool Baca: Topologi, Pemantauan Live & Analisis Dampak
  s.registerTool('get_topology', {
    title: 'Graf topologi jaringan', annotations: READ,
    description: 'Ringkasan dan struktur topologi jaringan seluruh kampus atau satu gedung: router inti (roots), backbone antar gedung/fiber, perangkat terisolasi tanpa kabel (isolated), daftar simpul dengan derajat, port terpakai, tetangga, dan status live.',
    inputSchema: {
      building: z.string().min(1).max(200).optional().describe('ID atau nama gedung; kosong = seluruh kampus'),
      includeEdges: z.boolean().optional().describe('true = sertakan daftar lengkap kabel (maks 200)'),
    },
  }, ({ building, includeEdges }) => guard(() => getTopology(doc, { building, includeEdges })))

  s.registerTool('trace_path', {
    title: 'Lacak jalur terpendek', annotations: READ,
    description: 'Cari jalur kabel terpendek (terboboti panjang kabel fisik cableM) antara dua perangkat, lengkap dengan hop, jenis kabel, port, status live tiap hop, dan peringatan bila ada perangkat mati di tengah jalur.',
    inputSchema: {
      from: z.string().min(1).max(200).describe('ID, nama, atau IP perangkat asal'),
      to: z.string().min(1).max(200).describe('ID, nama, atau IP perangkat tujuan'),
    },
  }, ({ from, to }) => guard(() => tracePath(doc, from, to)))

  s.registerTool('analyze_impact', {
    title: 'Analisis dampak gangguan', annotations: READ,
    description: 'Simulasi blast radius: hitung perangkat, AP, switch, dan gedung mana saja yang kehilangan koneksi ke router inti jika perangkat atau kabel tertentu mati (single point of failure).',
    inputSchema: {
      devices: z.array(z.string().min(1).max(200)).max(50).optional().describe('daftar ID, nama, atau IP perangkat yang disimulasikan mati'),
      links: z.array(z.string().min(1).max(200)).max(50).optional().describe('daftar ID kabel yang disimulasikan putus'),
    },
  }, ({ devices, links }) => guard(() => analyzeImpact(doc, { devices, links })))

  s.registerTool('get_live_status', {
    title: 'Status live & akar masalah', annotations: READ,
    description: 'Status live UP/DOWN perangkat, RTT, alarm aktif, dan korelasi akar masalah (rootCauseGroups memisahkan penyebab utama dari perangkat anak yang ikut terdampak).',
    inputSchema: {
      building: z.string().min(1).max(200).optional().describe('ID atau nama gedung; kosong = seluruh kampus'),
      status: z.enum(['all', 'down', 'up']).optional().describe('saring status perangkat (default all)'),
      includeAlarms: z.boolean().optional().describe('sertakan daftar alarm aktif (default true)'),
    },
  }, ({ building, status, includeAlarms }) => guard(() => getLiveStatus(doc, { building, status, includeAlarms })))

  // ---- Tool Baca: Validasi, Saran Perbaikan & Riwayat Versi
  s.registerTool('validate_map', {
    title: 'Periksa peta', annotations: READ,
    description: 'Periksa peta dengan aturan validator server, ditambah aturan tab Cek editor: perangkat di luar ruangan, nama ruangan perangkat tidak cocok, IP atau nama ganda, IP bukan IPv4, MAC salah, port penuh, kabel UTP > 90/100 m, dan ukuran anak tangga. Isi building untuk memeriksa satu gedung saja. summary = jumlah peringatan per jenis (dihitung sebelum daftar dipotong 200).',
    inputSchema: { building: z.string().min(1).max(200).optional().describe('ID atau nama gedung; kosong = seluruh peta') },
  }, ({ building }) => guard(() => validateMap(doc, { building })))

  s.registerTool('suggest_fixes', {
    title: 'Saran perbaikan peta', annotations: READ,
    description: 'Analisis peringatan validate_map dan hasilkan daftar op plan_changes siap pakai (suggestedOps) untuk perbaikan otomatis yang aman (room_mismatch, duplicate_ip, invalid_ip, kabel UTP > 100 m -> fiber) plus saran langkah manual.',
    inputSchema: { building: z.string().min(1).max(200).optional().describe('ID atau nama gedung; kosong = seluruh peta') },
  }, ({ building }) => guard(() => suggestFixes(doc, { building })))

  s.registerTool('list_versions', {
    title: 'Riwayat versi peta', annotations: READ,
    description: 'Daftar snapshot versi peta tersimpan (termasuk backup otomatis "Sebelum edit AI: …" yang dibuat setiap apply_changes).',
    inputSchema: { limit: z.number().int().min(1).max(100).optional().describe('jumlah versi terbaru (default 20)') },
  }, ({ limit }) => guard(() => listVersions(limit)))

  // ---- Tool Tulis: Plan -> Apply (2 tahap aman)
  s.registerTool('plan_changes', {
    title: 'Rencanakan suntingan (dry run)',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: `Uji daftar op tanpa mengubah peta. Op dijalankan berurutan pada salinan (op berikutnya melihat hasil op sebelumnya). Maksimal ${MAX_OPS} op. ` +
      'Hasil: diff, error per op (dengan hint perbaikan & kandidat bila nama ambigu), peringatan, dan planToken (berlaku 10 menit) bila tanpa error. ' +
      'Perangkat wajib di dalam poligon room/corridor (pakai at: { room: "..." } agar otomatis). ' +
      'Jenis op: add_building (outline atau rect), add_floor, delete_floor, delete_building, add_room (rectM paling mudah, atau polygonM/polygon), update_room (metadata, nama, dinding 3D, atau bentuk rectM/polygonM), delete_room, add_door (otomatis menempel ke tembok/koridor), delete_door, add_stair (atM/rectM/polygonM), move_stair, add_device, move_device, update_device, delete_device, add_link, update_link, delete_link, rename. ' +
      'Op berikutnya boleh langsung memakai nama gedung/ruangan/perangkat yang baru dibuat di rencana yang sama.',
    inputSchema: { ops: z.array(OpSchema).min(1).max(MAX_OPS) },
  }, ({ ops }) => {
    if (!writable) return fail(user.role === 'viewer' ? 'Peran viewer hanya boleh membaca peta' : 'Token ini baca saja')
    const r = plan(doc, ops)
    const diff = describe(r.changes)
    if (!r.ok) return { ...fail(`Rencana ditolak: ${r.errors.length} error`, { errors: r.errors, warnings: r.warnings, diff }) }
    prune()
    const mine = [...plans].filter(([, p]) => p.userId === user.id).sort((a, b) => a[1].t - b[1].t)
    while (mine.length >= MAX_PLANS) plans.delete(mine.shift()![0])
    const planToken = `plan_${randomBytes(18).toString('base64url')}`
    const summary = summarize(r.changes)
    plans.set(planToken, { userId: user.id, t: Date.now(), changes: r.changes, summary, ops: ops.length })
    return ok({ ok: true, planToken, expiresInSec: PLAN_TTL / 1000, summary, diff, warnings: r.warnings })
  })

  s.registerTool('apply_changes', {
    title: 'Terapkan rencana',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    description: 'Terapkan rencana dari plan_changes. Server menyimpan versi "Sebelum edit AI: …" lebih dulu (bisa dikembalikan di menu Versi), lalu menulis semua perubahan dalam satu transaksi atas nama pemilik token. ' +
      'Ditolak bila entitas yang disentuh sudah berubah sejak rencana dibuat (buat rencana baru). Memanggil ulang dengan token yang sama dalam 10 menit mengembalikan hasil yang sama tanpa menulis lagi.',
    inputSchema: { planToken: z.string().min(1).max(100) },
  }, async ({ planToken }) => {
    if (!writable) return fail(user.role === 'viewer' ? 'Peran viewer hanya boleh membaca peta' : 'Token ini baca saja')
    const [status, out, replayed] = idemRun('mcp.apply', `${user.id} ${planToken}`, () => {
      prune()
      const p = plans.get(planToken)
      if (!p || p.userId !== user.id) return [410, { error: 'planToken tidak dikenal atau kedaluwarsa. Buat rencana baru dengan plan_changes.' }]
      const rc = recheck(doc, p.changes)
      if (rc.conflicts.length) { plans.delete(planToken); return [409, { error: 'Peta sudah berubah sejak rencana dibuat. Buat rencana baru.', conflicts: rc.conflicts }] }
      if (rc.errors.length) { plans.delete(planToken); return [422, { error: 'Rencana tidak lagi valid terhadap peta sekarang', errors: rc.errors }] }
      const versionId = saveVersion(`Sebelum edit AI: ${p.summary}`.slice(0, 120), false)
      doc.transact(() => {
        for (const c of p.changes) { const m = doc.getMap(c.kind); if (c.after === undefined) m.delete(c.key); else m.set(c.key, c.after) }
        doc.getArray('log').push([{ t: Date.now(), u: user.name, x: `Agen MCP: ${p.summary}`.slice(0, 400) }])
      }, agentOrigin(user, 'mcp'))
      audit(user, 'peta.edit.ai', p.summary, `versi ${versionId}, ${p.ops} op, ${p.changes.length} entitas`)
      plans.delete(planToken)
      return [200, { ok: true, versionId, summary: p.summary, applied: p.changes.length, changes: p.changes.map((c) => ({ kind: c.kind, id: c.key, action: c.before === undefined ? 'tambah' : c.after === undefined ? 'hapus' : 'ubah' })) }]
    })
    if (status >= 300) return fail(String((out as { error: string }).error), out as Record<string, unknown>)
    const res = out as { changes: { kind: Change['kind']; id: string; action: string }[] } & Record<string, unknown>
    if (replayed) return ok({ ...res, replayed: true })
    // Validator server mengembalikan entitas yang ditolak di microtask setelah transaksi: pastikan semuanya tetap tertulis
    await new Promise((r) => setImmediate(r))
    const reverted = res.changes.filter((c) => (doc.getMap(c.kind).get(c.id) === undefined) !== (c.action === 'hapus')).map((c) => ({ kind: c.kind, id: c.id }))
    return reverted.length ? fail('Sebagian perubahan ditolak validator server', { ...res, reverted }) : ok(res)
  })
  return s
}

const json = (res: ServerResponse, code: number, v: unknown, headers: Record<string, string> = {}) => {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers })
  res.end(JSON.stringify(v))
}
const rpcError = (res: ServerResponse, http: number, code: number, message: string, headers?: Record<string, string>) =>
  json(res, http, { jsonrpc: '2.0', error: { code, message }, id: null }, headers)
const readBody = (req: IncomingMessage) => new Promise<string | null>((done) => {
  const parts: Buffer[] = []
  let n = 0
  req.on('data', (c: Buffer) => { n += c.length; if (n <= MAX_BODY) parts.push(c) })
  req.on('end', () => done(n > MAX_BODY ? null : Buffer.concat(parts).toString('utf8')))
  req.on('error', () => done(null))
})

export function mcp(): ServerPlugin {
  return {
    name: 'netmap-mcp',
    install(host) {
      host.middlewares.use('/mcp', async (req, res) => {
        if ((req.url ?? '/').split('?')[0] !== '/') return rpcError(res, 404, -32601, 'Tidak ada')
        // Browser lain tidak boleh memakai /mcp (token di header tidak dikirim otomatis, tapi tetap ditutup)
        const origin = req.headers.origin
        if (origin) { try { if (new URL(origin).host !== req.headers.host) return rpcError(res, 403, -32000, 'Origin ditolak') } catch { return rpcError(res, 403, -32000, 'Origin ditolak') } }
        if (req.method !== 'POST') return rpcError(res, 405, -32000, 'Hanya POST (mode stateless, tanpa stream SSE)', { allow: 'POST' })
        const ip = clientIp(req), now = Date.now(), f = fails.get(ip)
        if (f && now - f.t < FAIL_WINDOW && f.n >= MAX_FAILS) return rpcError(res, 429, -32000, 'Terlalu banyak token salah. Coba lagi nanti.', { 'retry-after': '600' })
        const raw = bearerOf(req)
        const user = raw ? tokens.verify(raw) : null
        if (!user) {
          if (raw) fails.set(ip, f && now - f.t < FAIL_WINDOW ? { n: f.n + 1, t: f.t } : { n: 1, t: now })
          if (fails.size > 10_000) fails.clear()
          return rpcError(res, 401, -32001, 'Token akses tidak valid. Buat token di Akun saya, bagian Token akses agen.', { 'www-authenticate': 'Bearer realm="netmap"' })
        }
        const text = await readBody(req)
        if (text === null) return rpcError(res, 413, -32600, 'Body terlalu besar (maks 1 MB)')
        let body: unknown
        try { body = JSON.parse(text) } catch { return rpcError(res, 400, -32700, 'JSON tidak valid') }
        const s = server(user)
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
        res.on('close', () => { void transport.close(); void s.close() })
        await s.connect(transport)
        await transport.handleRequest(req, res, body)
      })
    },
  }
}
