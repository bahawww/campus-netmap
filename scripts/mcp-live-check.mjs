#!/usr/bin/env node
// Cek MCP langsung ke server Campus NetMap: bangun kampus demo lewat MCP (plan_changes lalu apply_changes), lalu baca balik dan validasi.
// Idempoten: entitas "Demo …" yang sudah ada tidak dibuat lagi, jadi run kedua tidak mengubah apa pun.
//
// Pakai:  NETMAP_URL=https://host NETMAP_TOKEN=nmt_… node scripts/mcp-live-check.mjs
// Token: Akun saya → Token akses agen (pemilik editor atau admin, bukan "baca saja"). Token tidak pernah dicetak.
// Exit 0 = semua cek lulus, 1 = ada yang gagal, 2 = konfigurasi salah. Tanpa dependensi (fetch bawaan Node ≥ 18).

const URL_ = (process.env.NETMAP_URL ?? '').replace(/\/+$/, '')
const TOKEN = process.env.NETMAP_TOKEN ?? ''
if (!URL_ || !TOKEN) {
  console.error('NETMAP_URL dan NETMAP_TOKEN wajib diisi (env)')
  process.exit(2)
}
const hide = (s) => String(s).split(TOKEN).join('[token]')
const log = (...a) => console.log(...a.map(hide))
const failures = []
const check = (cond, msg) => { if (!cond) failures.push(msg); return cond }

// ---- Klien MCP minimal (Streamable HTTP, JSON-RPC lewat POST)
let rpcId = 0
async function rpc(method, params, notify = false) {
  const body = notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: ++rpcId, method, params }
  let res
  try {
    res = await fetch(`${URL_}/mcp`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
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
async function mustTool(name, args) {
  const r = await tool(name, args)
  if (r.isError) throw new Error(`${name} gagal: ${JSON.stringify(r.data).slice(0, 1500)}`)
  return r.data
}

// ---- Rancangan kampus demo (meter lokal tiap gedung: x ke timur, y ke utara, titik asal sudut barat daya)
const R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
const DEMO = [
  {
    name: 'Demo Data Center', offset: [62, 30], w: 24, d: 16, floors: ['Lantai 1'], heightM: 4.5, color: '#2B4FD6',
    rooms: [
      { level: 0, name: 'Ruang Server DC', code: 'DC.01', use: 'MDF / ruang server', box: [0, 0, 14, 11] },
      { level: 0, name: 'Ruang UPS', code: 'DC.02', use: 'Listrik dan UPS', box: [14, 0, 24, 5] },
      { level: 0, name: 'Ruang NOC', code: 'DC.03', use: 'Network Operation Center', box: [14, 5, 24, 11] },
      { level: 0, name: 'Koridor DC', kind: 'corridor', box: [0, 11, 24, 16] },
    ],
    devices: [
      { name: 'Demo Core Router 1', type: 'router', level: 0, room: 'Ruang Server DC', at: [2, 9], ip: '10.90.0.1', model: 'Juniper MX204', ports: 8, notes: 'Uplink ISP 1 (BGP)' },
      { name: 'Demo Core Router 2', type: 'router', level: 0, room: 'Ruang Server DC', at: [4, 9], ip: '10.90.0.2', model: 'Juniper MX204', ports: 8, notes: 'Uplink ISP 2 (BGP), cadangan' },
      { name: 'Demo Firewall', type: 'router', level: 0, room: 'Ruang Server DC', at: [6, 9], ip: '10.90.0.5', model: 'FortiGate 600F', ports: 18, notes: 'Firewall perimeter (HA aktif-pasif)' },
      { name: 'Demo Core Switch', type: 'switch', level: 0, room: 'Ruang Server DC', at: [8, 9], ip: '10.90.0.10', model: 'Arista 7050SX3-48YC8', ports: 56, notes: 'Core L3, gateway semua VLAN kampus demo' },
      { name: 'Demo Server Virtualisasi 1', type: 'server', level: 0, room: 'Ruang Server DC', at: [2, 4], ip: '10.90.10.11', model: 'Dell PowerEdge R750', ports: 4 },
      { name: 'Demo Server Virtualisasi 2', type: 'server', level: 0, room: 'Ruang Server DC', at: [5, 4], ip: '10.90.10.12', model: 'Dell PowerEdge R750', ports: 4 },
      { name: 'Demo Server Storage', type: 'server', level: 0, room: 'Ruang Server DC', at: [8, 4], ip: '10.90.10.20', model: 'Synology RS3621xs+', ports: 4 },
      { name: 'Demo Server Monitoring', type: 'server', level: 0, room: 'Ruang Server DC', at: [11, 4], ip: '10.90.10.30', model: 'Dell PowerEdge R450', ports: 2, notes: 'LibreNMS + syslog' },
      { name: 'Demo Access Switch NOC', type: 'switch', level: 0, room: 'Ruang NOC', at: [15, 6], ip: '10.90.1.10', model: 'Aruba CX 6100 24G PoE', ports: 24 },
      { name: 'Demo AP NOC', type: 'ap', level: 0, room: 'Ruang NOC', at: [19, 8], ip: '10.90.1.21', model: 'Aruba AP-535', band: '5', channel: 36 },
      { name: 'Demo AP Koridor DC', type: 'ap', level: 0, room: 'Koridor DC', at: [12, 13.5], ip: '10.90.1.22', model: 'Aruba AP-535', band: '5', channel: 149 },
    ],
    links: [
      ['Demo Core Router 1', 'Demo Firewall', 'fiber', 'xe-0/1/0', 'port1'],
      ['Demo Core Router 2', 'Demo Firewall', 'fiber', 'xe-0/1/0', 'port2'],
      ['Demo Firewall', 'Demo Core Switch', 'fiber', 'port9', 'Ethernet49/1'],
      ['Demo Core Switch', 'Demo Server Virtualisasi 1', 'fiber', 'Ethernet1', 'eno1'],
      ['Demo Core Switch', 'Demo Server Virtualisasi 2', 'fiber', 'Ethernet2', 'eno1'],
      ['Demo Core Switch', 'Demo Server Storage', 'fiber', 'Ethernet3', 'eth0'],
      ['Demo Core Switch', 'Demo Server Monitoring', 'utp', 'Ethernet4', 'eno1'],
      ['Demo Core Switch', 'Demo Access Switch NOC', 'fiber', 'Ethernet10', '1/1/25'],
      ['Demo Access Switch NOC', 'Demo AP NOC', 'utp', '1/1/1', 'eth0'],
      ['Demo Access Switch NOC', 'Demo AP Koridor DC', 'utp', '1/1/2', 'eth0'],
    ],
  },
  {
    name: 'Demo Gedung Riset', offset: [18, 30], w: 36, d: 18, floors: ['Lantai 1', 'Lantai 2', 'Lantai 3'], heightM: 4, color: '#0E9F6E',
    stairs: [{ name: 'Tangga Riset', from: 0, to: 2, shape: 'u', box: [0, 7, 4, 11] }],
    rooms: [0, 1, 2].flatMap((l) => {
      const n = l + 1
      const south = [['Lobi Riset', 'Ruang IDF Riset 1', 'Lab Jaringan', 'Lab IoT'], ['Ruang Kelas 2.1', 'Ruang IDF Riset 2', 'Lab AI', 'Lab Data'], ['Ruang Kelas 3.1', 'Ruang IDF Riset 3', 'Lab Robotika', 'Studio Media']][l]
      const north = [['Ruang Rapat Riset', 'Ruang Dosen 1', 'Lab Elektronika'], ['Ruang Dosen 2', 'Ruang Seminar', 'Pantry'], ['Ruang Kaprodi', 'Ruang Server Riset', 'Gudang Riset']][l]
      return [
        ...south.map((name, i) => ({ level: l, name, code: `GR${n}.0${i + 1}`, box: [i * 9, 0, i * 9 + 9, 7] })),
        { level: l, name: `Koridor Riset ${n}`, kind: 'corridor', box: [4, 7, 36, 11] },
        ...north.map((name, i) => ({ level: l, name, code: `GR${n}.0${i + 5}`, box: [i * 12, 11, i * 12 + 12, 18] })),
      ]
    }),
    devices: [
      { name: 'Demo Riset Distribution Switch', type: 'switch', level: 0, room: 'Ruang IDF Riset 1', at: [11, 2], ip: '10.90.20.1', model: 'Aruba CX 6300M 24SFP+', ports: 28 },
      ...[0, 1, 2].flatMap((l) => {
        const n = l + 1, sub = 20 + n
        return [
          { name: `Demo Riset Access Switch L${n}`, type: 'switch', level: l, room: `Ruang IDF Riset ${n}`, at: [13, 2], ip: `10.90.${sub}.10`, model: 'Aruba CX 6100 48G PoE', ports: 52 },
          { name: `Demo Riset AP L${n}-Koridor Barat`, type: 'ap', level: l, room: `Koridor Riset ${n}`, at: [10, 9], ip: `10.90.${sub}.21`, model: 'Aruba AP-635', band: '6', channel: 37 + l * 16 },
          { name: `Demo Riset AP L${n}-Koridor Timur`, type: 'ap', level: l, room: `Koridor Riset ${n}`, at: [28, 9], ip: `10.90.${sub}.22`, model: 'Aruba AP-635', band: '5', channel: [36, 52, 149][l] },
          { name: `Demo Riset AP L${n}-Selatan`, type: 'ap', level: l, room: [['Lab Jaringan'], ['Lab AI'], ['Lab Robotika']][l][0], at: [22.5, 3.5], ip: `10.90.${sub}.23`, model: 'Aruba AP-635', band: '5', channel: [100, 116, 132][l] },
          { name: `Demo Riset AP L${n}-Utara`, type: 'ap', level: l, room: [['Ruang Dosen 1'], ['Ruang Seminar'], ['Ruang Server Riset']][l][0], at: [18, 14.5], ip: `10.90.${sub}.24`, model: 'Aruba AP-635', band: '5', channel: [44, 60, 157][l] },
        ]
      }),
      { name: 'Demo Riset GPU Server', type: 'server', level: 2, room: 'Ruang Server Riset', at: [15, 13], ip: '10.90.23.50', model: 'NVIDIA DGX Station A100', ports: 2, notes: 'Server riset AI tugas akhir' },
    ],
    links: [
      ['Demo Core Switch', 'Demo Riset Distribution Switch', 'fiber', 'Ethernet20', '1/1/25', 'Backbone fiber DC → Gedung Riset'],
      ...[1, 2, 3].map((n) => ['Demo Riset Distribution Switch', `Demo Riset Access Switch L${n}`, 'fiber', `1/1/${n}`, '1/1/49', `Riser lantai ${n}`]),
      ...[1, 2, 3].flatMap((n) => ['Koridor Barat', 'Koridor Timur', 'Selatan', 'Utara'].map((s, i) => [`Demo Riset Access Switch L${n}`, `Demo Riset AP L${n}-${s}`, 'utp', `1/1/${i + 1}`, 'eth0'])),
      ['Demo Riset Access Switch L3', 'Demo Riset GPU Server', 'utp', '1/1/48', 'eno1'],
    ],
  },
  {
    name: 'Demo Perpustakaan', offset: [20, -5], w: 30, d: 20, floors: ['Lantai 1', 'Lantai 2'], heightM: 4, color: '#C27803',
    // u: lajur 0,8 × 4 m = 3,2 m, cukup untuk naik 4 m (dua lajur @ 2 m, antrede ±29 cm). Bordes tengah di jejak 4 m terlalu curam.
    stairs: [{ name: 'Tangga Perpustakaan', from: 0, to: 1, shape: 'u', box: [0, 12, 4, 16] }],
    rooms: [
      { level: 0, name: 'Lobi Perpustakaan', code: 'PS1.01', box: [0, 0, 10, 12] },
      { level: 0, name: 'Ruang Baca Umum', code: 'PS1.02', box: [10, 0, 30, 12] },
      { level: 0, name: 'Koridor Perpus 1', kind: 'corridor', box: [4, 12, 30, 16] },
      { level: 0, name: 'Ruang IDF Perpus', code: 'PS1.03', use: 'IDF', box: [0, 16, 6, 20] },
      { level: 0, name: 'Ruang Arsip', code: 'PS1.04', box: [6, 16, 18, 20] },
      { level: 0, name: 'Ruang Staf Perpus', code: 'PS1.05', box: [18, 16, 30, 20] },
      { level: 1, name: 'Ruang Baca Tenang', code: 'PS2.01', box: [0, 0, 18, 12] },
      { level: 1, name: 'Ruang Diskusi 1', code: 'PS2.02', box: [18, 0, 24, 12] },
      { level: 1, name: 'Ruang Diskusi 2', code: 'PS2.03', box: [24, 0, 30, 12] },
      { level: 1, name: 'Koridor Perpus 2', kind: 'corridor', box: [4, 12, 30, 16] },
      { level: 1, name: 'Ruang Multimedia', code: 'PS2.04', box: [0, 16, 15, 20] },
      { level: 1, name: 'Ruang Koleksi Digital', code: 'PS2.05', box: [15, 16, 30, 20] },
    ],
    devices: [
      { name: 'Demo Perpus Switch', type: 'switch', level: 0, room: 'Ruang IDF Perpus', at: [3, 18], ip: '10.90.30.10', model: 'Aruba CX 6100 48G PoE', ports: 52 },
      { name: 'Demo Perpus AP Lobi', type: 'ap', level: 0, room: 'Lobi Perpustakaan', at: [5, 6], ip: '10.90.30.21', model: 'Aruba AP-535', band: '5', channel: 36 },
      { name: 'Demo Perpus AP Baca Barat', type: 'ap', level: 0, room: 'Ruang Baca Umum', at: [15, 6], ip: '10.90.30.22', model: 'Aruba AP-535', band: '5', channel: 52 },
      { name: 'Demo Perpus AP Baca Timur', type: 'ap', level: 0, room: 'Ruang Baca Umum', at: [25, 6], ip: '10.90.30.23', model: 'Aruba AP-535', band: '5', channel: 149 },
      { name: 'Demo Perpus AP Baca Tenang', type: 'ap', level: 1, room: 'Ruang Baca Tenang', at: [9, 6], ip: '10.90.30.24', model: 'Aruba AP-535', band: '5', channel: 100 },
      { name: 'Demo Perpus AP Diskusi', type: 'ap', level: 1, room: 'Ruang Diskusi 2', at: [24.5, 6], ip: '10.90.30.25', model: 'Aruba AP-535', band: '5', channel: 116 },
      { name: 'Demo Perpus AP Multimedia', type: 'ap', level: 1, room: 'Ruang Multimedia', at: [7.5, 18], ip: '10.90.30.26', model: 'Aruba AP-535', band: '5', channel: 132 },
    ],
    links: [
      ['Demo Core Switch', 'Demo Perpus Switch', 'fiber', 'Ethernet21', '1/1/49', 'Backbone fiber DC → Perpustakaan'],
      ...['Lobi', 'Baca Barat', 'Baca Timur', 'Baca Tenang', 'Diskusi', 'Multimedia'].map((s, i) => ['Demo Perpus Switch', `Demo Perpus AP ${s}`, 'utp', `1/1/${i + 1}`, 'eth0']),
    ],
  },
]

// ---- Langkah
const M_LAT = 110574
const mLng = (lat) => 111320 * Math.cos((lat * Math.PI) / 180)
const norm = (s) => String(s ?? '').trim().toLowerCase()

async function main() {
  log(`Campus NetMap MCP live check → ${URL_}/mcp`)
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mcp-live-check', version: '1.0.0' } })
  await rpc('notifications/initialized', {}, true)
  log(`Server: ${init?.serverInfo?.name} ${init?.serverInfo?.version}`)
  const tools = (await rpc('tools/list', {})).tools.map((t) => t.name)
  const need = ['list_buildings', 'get_floor', 'find_devices', 'get_links', 'validate_map', 'plan_changes', 'apply_changes']
  check(need.every((n) => tools.includes(n)), `tool hilang: ${need.filter((n) => !tools.includes(n)).join(', ')}`)
  const opsList = JSON.stringify((await rpc('tools/list', {})).tools.find((t) => t.name === 'plan_changes')?.inputSchema ?? {})
  if (!opsList.includes('add_building')) throw new Error('Server belum punya op add_building (versi lama). Deploy versi terbaru dulu.')

  // Titik jangkar: 50 m di timur gedung non-demo paling timur, setinggi tengah kampus
  let lb = await mustTool('list_buildings')
  const real = lb.buildings.filter((b) => !b.name.startsWith('Demo '))
  if (!real.length) throw new Error('Tidak ada gedung non-demo untuk dijadikan patokan lokasi')
  const minY = Math.min(...real.map((b) => b.bboxLngLat[1])), maxY = Math.max(...real.map((b) => b.bboxLngLat[3]))
  const maxX = Math.max(...real.map((b) => b.bboxLngLat[2]))
  const lat0 = (minY + maxY) / 2, lng0 = maxX + 50 / mLng(lat0)
  const toLL = (x, y) => [lng0 + x / mLng(lat0), lat0 + y / M_LAT]

  // Pemeriksaan negatif (hanya dry run, tidak menulis): MCP wajib menolak op yang salah
  const anyB = real[0]
  const neg1 = await tool('plan_changes', { ops: [{ op: 'add_device', name: 'Demo Uji Tolak', type: 'ap', building: anyB.id, level: anyB.floors[0].level, at: { localM: [-500, -500] } }] })
  check(neg1.isError && JSON.stringify(neg1.data).includes('tidak berada di dalam ruangan'), 'perangkat di luar ruangan tidak ditolak')
  const neg2 = await tool('plan_changes', { ops: [{ op: 'add_link', a: 'Perangkat Hantu Tidak Ada', b: 'Perangkat Hantu Lain', kind: 'utp' }] })
  check(neg2.isError && JSON.stringify(neg2.data).includes('tidak ditemukan'), 'kabel ke perangkat yang tidak ada tidak ditolak')
  const neg3 = await tool('plan_changes', { ops: [{ op: 'add_building', name: 'Demo Uji Tumpuk', outline: anyB.bboxLngLat ? [[anyB.bboxLngLat[0], anyB.bboxLngLat[1]], [anyB.bboxLngLat[2], anyB.bboxLngLat[1]], [anyB.bboxLngLat[2], anyB.bboxLngLat[3]], [anyB.bboxLngLat[0], anyB.bboxLngLat[3]]] : [], floors: 1 }] })
  check(neg3.isError && JSON.stringify(neg3.data).includes('menimpa'), 'gedung yang menimpa gedung lain tidak ditolak')

  const added = { gedung: 0, lantai: 0, ruangan: 0, tangga: 0, perangkat: 0, kabel: 0 }
  let diperbaiki = 0
  for (const spec of DEMO) {
    lb = await mustTool('list_buildings')
    const existing = lb.buildings.find((b) => norm(b.name) === norm(spec.name))
    const ops = []
    if (!existing) {
      const [cx, cy] = spec.offset
      ops.push({ op: 'add_building', name: spec.name, rect: { center: toLL(cx, cy), widthM: spec.w, depthM: spec.d }, floors: spec.floors, floorHeightM: spec.heightM, color: spec.color })
      added.gedung++; added.lantai += spec.floors.length
    } else {
      for (const [i, fname] of spec.floors.entries()) if (!existing.floors.some((f) => f.level === i)) { ops.push({ op: 'add_floor', building: existing.id, name: fname, heightM: spec.heightM }); added.lantai++ }
    }
    const bref = existing ? existing.id : spec.name
    // isi lantai yang sudah ada
    const floorsNow = {}
    if (existing) for (const f of existing.floors) floorsNow[f.level] = await mustTool('get_floor', { buildingId: existing.id, level: f.level })
    const roomNames = (l) => new Set((floorsNow[l]?.rooms ?? []).map((r) => norm(r.name)))
    for (const st of spec.stairs ?? []) {
      const [x0, y0, x1, y1] = st.box
      const have = floorsNow[st.from]?.rooms.find((r) => r.kind === 'stair' && norm(r.name) === norm(st.name))
      if (have) {
        // tangga demo lama (bentuk/jejak lain) dibuat ulang; yang sudah sesuai dibiarkan
        const xs = have.polygonM.map((q) => q[0]), ys = have.polygonM.map((q) => q[1])
        const sameBox = Math.abs(Math.min(...xs) - x0) < 0.05 && Math.abs(Math.min(...ys) - y0) < 0.05 && Math.abs(Math.max(...xs) - x1) < 0.05 && Math.abs(Math.max(...ys) - y1) < 0.05
        const sameLevels = [...Array(st.to - st.from + 1).keys()].every((i) => floorsNow[st.from + i]?.rooms.some((r) => r.kind === 'stair' && norm(r.name) === norm(st.name)))
        if (have.shape === st.shape && sameBox && sameLevels) continue
        ops.push({ op: 'delete_room', room: have.id })
        diperbaiki++
      }
      ops.push({ op: 'add_stair', building: bref, fromLevel: st.from, toLevel: st.to, name: st.name, shape: st.shape, polygonM: R(x0, y0, x1, y1) })
      added.tangga++
    }
    for (const r of spec.rooms) {
      if (roomNames(r.level).has(norm(r.name))) continue
      const [x0, y0, x1, y1] = r.box
      ops.push({ op: 'add_room', building: bref, level: r.level, name: r.name, kind: r.kind ?? 'room', ...(r.code ? { code: r.code } : {}), ...(r.use ? { use: r.use } : {}), polygonM: R(x0, y0, x1, y1) })
      added.ruangan++
    }
    for (const d of spec.devices) {
      const f = await mustTool('find_devices', { query: d.name, limit: 5 })
      if (f.devices.some((x) => norm(x.name) === norm(d.name))) continue
      const { name, type, level, room, at, ...rest } = d
      ops.push({ op: 'add_device', name, type, building: bref, level, at: { room, localM: at }, ...rest })
      added.perangkat++
    }
    for (const [a, b, kind, portA, portB, label] of spec.links) {
      const fa = await mustTool('find_devices', { query: a, limit: 5 })
      const da = fa.devices.find((x) => norm(x.name) === norm(a))
      if (da) {
        const gl = await mustTool('get_links', { deviceId: da.id })
        if (gl.links.some((l) => norm(l.peer?.name) === norm(b))) continue
      }
      ops.push({ op: 'add_link', a, b, kind, portA, portB, ...(label ? { label } : {}) })
      added.kabel++
    }
    if (!ops.length) { log(`- ${spec.name}: sudah lengkap, tanpa perubahan`); continue }
    if (ops.length > 200) throw new Error(`${spec.name}: ${ops.length} op melebihi 200`)
    const p = await tool('plan_changes', { ops })
    if (p.isError) throw new Error(`plan_changes ${spec.name} ditolak: ${JSON.stringify(p.data.errors ?? p.data).slice(0, 2000)}`)
    check(!(p.data.warnings ?? []).length, `${spec.name}: peringatan rencana ${JSON.stringify(p.data.warnings)}`)
    const a = await tool('apply_changes', { planToken: p.data.planToken })
    if (a.isError) throw new Error(`apply_changes ${spec.name} gagal: ${JSON.stringify(a.data).slice(0, 2000)}`)
    // apply idempoten: token yang sama dijawab ulang tanpa menulis
    const again = await tool('apply_changes', { planToken: p.data.planToken })
    check(!again.isError && again.data.replayed === true && again.data.versionId === a.data.versionId, `${spec.name}: apply ulang tidak idempoten`)
    log(`- ${spec.name}: ${ops.length} op diterapkan (${a.data.summary}), versi cadangan ${a.data.versionId}`)
  }

  // ---- Baca balik: semua yang dirancang harus ada, di ruangan yang benar
  lb = await mustTool('list_buildings')
  const tally = { gedung: 0, lantai: 0, ruangan: 0, tangga: 0, perangkat: 0, kabel: 0 }
  const demoIds = new Set()
  for (const spec of DEMO) {
    const b = lb.buildings.find((x) => norm(x.name) === norm(spec.name))
    if (!check(!!b, `gedung ${spec.name} tidak ada setelah apply`)) continue
    tally.gedung++
    check(b.floors.length === spec.floors.length, `${spec.name}: ${b.floors.length} lantai, harusnya ${spec.floors.length}`)
    tally.lantai += b.floors.length
    check(Math.abs(b.sizeM[0] - spec.w) < 0.5 && Math.abs(b.sizeM[1] - spec.d) < 0.5, `${spec.name}: ukuran ${b.sizeM} m, harusnya ${spec.w} x ${spec.d}`)
    const floors = {}
    for (const f of b.floors) floors[f.level] = await mustTool('get_floor', { buildingId: b.id, level: f.level })
    for (const r of spec.rooms) {
      const got = floors[r.level]?.rooms.find((x) => norm(x.name) === norm(r.name))
      if (!check(!!got, `${spec.name}: ruangan ${r.name} lantai ${r.level} tidak ada`)) continue
      demoIds.add(got.id)
      const area = (r.box[2] - r.box[0]) * (r.box[3] - r.box[1])
      check(Math.abs(got.areaM2 - area) < 0.5, `${spec.name}: luas ${r.name} ${got.areaM2} m², harusnya ${area}`)
      tally.ruangan++
    }
    for (const st of spec.stairs ?? []) {
      for (let l = st.from; l <= st.to; l++) {
        const got = floors[l]?.rooms.find((x) => x.kind === 'stair' && norm(x.name) === norm(st.name))
        if (check(!!got, `${spec.name}: ${st.name} tidak ada di lantai ${l}`) && demoIds.add(got.id)) check(got.shape === st.shape, `${spec.name}: ${st.name} lantai ${l} berbentuk ${got.shape}, harusnya ${st.shape}`)
      }
      tally.tangga++
    }
    for (const d of spec.devices) {
      const got = floors[d.level]?.devices.find((x) => norm(x.name) === norm(d.name))
      if (!check(!!got, `${spec.name}: perangkat ${d.name} tidak ada di lantai ${d.level}`)) continue
      demoIds.add(got.id)
      check(got.room === d.room && !!got.roomId, `${d.name}: ruangan "${got.room}" (roomId ${got.roomId}), harusnya ${d.room}`)
      check(got.ip === d.ip, `${d.name}: IP ${got.ip}, harusnya ${d.ip}`)
      check(Math.hypot(got.localM[0] - d.at[0], got.localM[1] - d.at[1]) < 0.05, `${d.name}: posisi ${got.localM}, harusnya ${d.at}`)
      tally.perangkat++
    }
    for (const [a, bName, kind] of spec.links) {
      const fa = await mustTool('find_devices', { query: a, limit: 5 })
      const da = fa.devices.find((x) => norm(x.name) === norm(a))
      const gl = da ? await mustTool('get_links', { deviceId: da.id }) : { links: [] }
      const hits = gl.links.filter((l) => norm(l.peer?.name) === norm(bName))
      if (check(hits.length === 1, `kabel ${a} ↔ ${bName}: ${hits.length} buah, harusnya 1`)) {
        check(hits[0].kind === kind && typeof hits[0].lengthM === 'number', `kabel ${a} ↔ ${bName}: jenis ${hits[0].kind}, panjang ${hits[0].lengthM}`)
        tally.kabel++
      }
    }
  }

  // ---- Validasi: tiap gedung demo diperiksa sendiri (daftar seluruh peta dipotong 200, jadi peringatan demo bisa tersembunyi)
  const demoErr = [], demoWarn = []
  for (const spec of DEMO) {
    const vb = await mustTool('validate_map', { building: spec.name })
    demoErr.push(...vb.errors)
    demoWarn.push(...vb.warnings)
    check(!vb.truncated, `validate_map ${spec.name}: daftar peringatan terpotong`)
  }
  check(!demoErr.length, `validate_map: error di entitas demo ${JSON.stringify(demoErr).slice(0, 1000)}`)
  check(!demoWarn.length, `validate_map: peringatan di entitas demo ${JSON.stringify(demoWarn).slice(0, 1000)}`)
  const v = await mustTool('validate_map')
  const perJenis = Object.entries(v.summary ?? {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')

  log('')
  log('Ditambahkan run ini: ' + Object.entries(added).map(([k, n]) => `${n} ${k}`).join(', ') + (diperbaiki ? `; ${diperbaiki} tangga demo lama dibuat ulang` : ''))
  log('Kampus demo sekarang: ' + Object.entries(tally).map(([k, n]) => `${n} ${k}`).join(', '))
  log(`validate_map seluruh peta: ${v.ok ? 'ok' : `${v.errors.length} error`}, ${v.warningCount ?? v.warnings.length} peringatan${perJenis ? ` (${perJenis})` : ''}; gedung demo: ${demoErr.length} error, ${demoWarn.length} peringatan`)
  log(`Isi peta: ${Object.entries(v.counts).map(([k, n]) => `${k} ${n}`).join(', ')}`)
}

try {
  await main()
} catch (e) {
  failures.push(e.message)
}
if (failures.length) {
  console.error(`\nGAGAL (${failures.length}):`)
  for (const f of failures) console.error(`- ${hide(f)}`)
  process.exit(1)
}
log('\nLULUS: MCP bisa membaca, merencanakan, menerapkan, dan memvalidasi peta.')
