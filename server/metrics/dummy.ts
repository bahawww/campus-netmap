import type { AccessData, Anomaly, AnomalyHistory, AnomalyRecord, DeviceDetail, DeviceMetric, Health, LinkMetric, MetricEvent, Range, Summary, Throughput } from '../../src/metrics/types.ts'
import type { MetricsInput, MetricsProvider, TopoDevice } from './provider.ts'

// Metrik dummy untuk prototipe dashboard, sampai SNMP tersedia (server/metrics/snmp.ts).
// - Perangkat, gedung, dan kabel = isi peta (ID sama dengan yang tampil di peta, tidak ada hostname fiktif).
// - Online/down: status manual perangkat `sim`, lalu status live bila diberikan (METRICS_USE_LIVE=1), selain itu dummy
//   (sekitar 1 dari 12 down) supaya tampilan showcase terisi.
// - Angka lain (latensi, throughput, utilisasi, anomali, CPU, port) deterministik: hash dari SEED + id, tanpa Math.random,
//   jadi tampilan sama setiap dimuat dan screenshot bisa dibandingkan. Hanya label waktu yang mengikuti jam sekarang.
const SEED = 'nettwin-2026'
const THRESHOLD = 0.8
const TZ = 'Asia/Jakarta'

// FNV-1a 32-bit lalu mulberry32: angka semu yang stabil per kunci
const hash = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) } return h >>> 0 }
export const rng = (key: string) => {
  let a = hash(`${SEED}:${key}`)
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const between = (r: () => number, lo: number, hi: number) => lo + r() * (hi - lo)
const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d
const hhmm = (t: number) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(t)
const hour = (t: number) => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: TZ }).format(t)) % 24
const MIN = 60_000

const ANOMALY_KIND: Record<string, { title: string; unit: string; metric: string; features: string[] }> = {
  switch: { title: 'Lonjakan traffic UDP', unit: 'kpps', metric: 'UDP', features: ['Paket UDP per detik', 'Jumlah port tujuan unik', 'Entropi ukuran paket', 'Rasio inbound dan outbound'] },
  router: { title: 'Latensi uplink naik', unit: 'ms', metric: 'RTT', features: ['RTT uplink', 'Antrian interface', 'Retransmisi TCP', 'Rasio inbound dan outbound'] },
  ap: { title: 'Pola koneksi klien tidak wajar', unit: 'klien', metric: 'Asosiasi', features: ['Asosiasi per menit', 'Klien unik', 'Kegagalan autentikasi', 'Roaming antar AP'] },
  server: { title: 'Beban CPU tidak wajar', unit: '%', metric: 'CPU', features: ['Beban CPU', 'Koneksi aktif', 'I/O disk', 'Rasio inbound dan outbound'] },
}
const kindOf = (type: string) => ANOMALY_KIND[type] ?? ANOMALY_KIND.switch

// Status dasar: live bila diketahui, perangkat sim memakai status manualnya, sisanya dummy (sekitar 1 dari 12 down)
const baseUp = (d: TopoDevice, i: MetricsInput) => d.sim ? d.status !== 'down' : i.live[d.id] ? i.live[d.id].status === 'up' : rng(`up:${d.id}`)() > 0.08

// Anomali: sampai 3 perangkat yang masih hidup, dipilih dari urutan hash (stabil selama topologi sama)
function pickAnomalies(i: MetricsInput): Anomaly[] {
  const cands = i.topo.devices.filter((d) => baseUp(d, i)).sort((a, b) => hash(`${SEED}:an:${a.id}`) - hash(`${SEED}:an:${b.id}`)).slice(0, 3)
  const scores = [0.92, 0.86, 0.81]
  return cands.map((d, k) => {
    const r = rng(`an:${d.id}`)
    const kind = kindOf(d.type)
    const ago = [2, 14, 31][k] + Math.floor(r() * 3)
    return { id: `an-${d.id}`, device: d.id, deviceName: d.name, title: kind.title, detail: `${d.name}`, score: scores[k], threshold: THRESHOLD, severity: scores[k] >= 0.9 ? 'critical' : 'warning', t: Math.floor(i.now / MIN) * MIN - ago * MIN }
  })
}

function deviceMetrics(i: MetricsInput): DeviceMetric[] {
  const an = new Map(pickAnomalies(i).map((a) => [a.device, a]))
  return i.topo.devices.map((d) => {
    const r = rng(`dev:${d.id}`)
    const up = baseUp(d, i), a = an.get(d.id)
    const health: Health = !up ? 'down' : a ? 'warning' : 'online'
    const latencyMs = !up ? null : a ? round(between(r, 12, 22)) : round(between(r, 0.8, 4.2))
    const lossPct = !up ? 100 : a ? round(between(r, 0.4, 1.2), 2) : round(between(r, 0, 0.05), 2)
    return { id: d.id, name: d.name, ip: d.ip, type: d.type, building: d.building, level: d.level, health, latencyMs, lossPct, score: a?.score ?? null }
  })
}

// Bentuk trafik harian: dasar malam + puncak jam kuliah (sekitar pukul 12)
const dayShape = (h: number) => 0.45 + 2.35 * Math.exp(-((h - 12) ** 2) / (2 * 3.2 ** 2))

function throughput(i: MetricsInput, range: Range): Throughput {
  const labels: string[] = [], inbound: number[] = []
  if (range === '24h') {
    for (let h = 0; h < 24; h += 2) { const r = rng(`tp24:${h}`); labels.push(String(h).padStart(2, '0')); inbound.push(round(dayShape(h) * between(r, 0.94, 1.06), 2)) }
  } else if (range === '1h') {
    const end = Math.floor(i.now / (5 * MIN)) * 5 * MIN
    for (let k = 11; k >= 0; k--) { const t = end - k * 5 * MIN, r = rng(`tp1:${k}`); labels.push(hhmm(t)); inbound.push(round(dayShape(hour(t)) * between(r, 0.9, 1.1), 2)) }
  } else {
    const days = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
    days.forEach((d, k) => { const r = rng(`tp7:${k}`); labels.push(d); inbound.push(round(dayShape(12) * (k >= 5 ? 0.35 : 1) * between(r, 0.9, 1.04), 2)) })
  }
  const outbound = inbound.map((v, k) => round(v * between(rng(`out:${range}:${k}`), 0.5, 0.6), 2))
  const p = inbound.indexOf(Math.max(...inbound))
  return { range, labels, inbound, outbound, unit: 'Gbps', peak: { value: inbound[p], at: range === '24h' ? `${labels[p]}:00` : labels[p] } }
}

function links(i: MetricsInput): LinkMetric[] {
  const byId = new Map(i.topo.devices.map((d) => [d.id, d]))
  return i.topo.links.flatMap((l) => {
    const a = byId.get(l.a), b = byId.get(l.b)
    if (!a || !b) return []
    const core = a.type === 'router' ? a : b.type === 'router' ? b : null
    const other = core === a ? b : a
    const r = rng(`link:${l.id}`)
    const backbone = !!core || l.kind === 'fiber'
    const utilPct = Math.round(backbone ? between(r, 18, 94) : between(r, 3, 60))
    const name = core ? `${core.name} ke ${other.name}` : `${a.name} ke ${b.name}`
    return [{ id: l.id, a: l.a, b: l.b, name, utilPct, capacityGbps: backbone ? 1 : 1, backbone, note: utilPct > 85 ? 'Padat' : utilPct > 70 ? 'Jam kuliah pagi' : 'Normal' }]
  }).sort((x, y) => Number(y.backbone) - Number(x.backbone) || y.utilPct - x.utilPct)
}

function events(i: MetricsInput): MetricEvent[] {
  const now = Math.floor(i.now / MIN) * MIN
  const devs = deviceMetrics(i), out: MetricEvent[] = []
  devs.filter((d) => d.health === 'down').slice(0, 2).forEach((d, k) => out.push({ id: `ev-down-${d.id}`, t: now - (4 + k * 9) * MIN, tone: 'error', title: `${d.name} tidak merespons`, detail: 'Ping timeout 3 kali', device: d.id }))
  pickAnomalies(i).slice(0, 2).forEach((a) => out.push({ id: `ev-${a.id}`, t: a.t, tone: a.severity === 'critical' ? 'error' : 'warning', title: `Anomali: ${a.title}`, detail: `${a.deviceName}, skor ${a.score.toFixed(2)}`, device: a.device }))
  links(i).filter((l) => l.utilPct > 85).slice(0, 1).forEach((l) => out.push({ id: `ev-link-${l.id}`, t: now - 18 * MIN, tone: 'warning', title: 'Utilisasi link di atas 85%', detail: l.name }))
  out.push({ id: 'ev-vlan', t: now - 47 * MIN, tone: 'neutral', title: 'Konfigurasi VLAN 30 diperbarui', detail: 'oleh admin-noc' })
  const back = devs.find((d) => d.health === 'online')
  if (back) out.push({ id: `ev-up-${back.id}`, t: now - 85 * MIN, tone: 'success', title: `${back.name} kembali online`, detail: 'Downtime 4 menit', device: back.id })
  return out.sort((a, b) => b.t - a.t).slice(0, 6)
}

const spark = (key: string, n: number, lo: number, hi: number, trend = 0) => { const r = rng(key); return Array.from({ length: n }, (_, k) => round(between(r, lo, hi) + trend * k, 2)) }

function summary(i: MetricsInput): Summary {
  const devs = deviceMetrics(i), an = pickAnomalies(i), tp = throughput(i, '24h')
  const online = devs.filter((d) => d.health !== 'down').length
  const lat = devs.filter((d) => d.latencyMs !== null).map((d) => d.latencyMs as number)
  const latencyMs = lat.length ? round(lat.reduce((s, v) => s + v, 0) / lat.length) : 0
  const buildings = i.topo.buildings.map((b) => {
    const ds = devs.filter((d) => d.building === b.id)
    const on = ds.filter((d) => d.health !== 'down').length
    const health: Health = !ds.length ? 'unknown' : ds.some((d) => d.health === 'down') ? 'down' : ds.some((d) => d.health === 'warning') ? 'warning' : 'online'
    return { id: b.id, name: b.name.trim(), online: on, total: ds.length, health }
  })
  const critical = an.filter((a) => a.severity === 'critical').length
  return {
    source: 'dummy', at: i.now, pollSec: 30,
    online, total: devs.length, offline: devs.length - online, onlineSpark: spark('s-on', 8, online - 2, online + 0.5),
    latencyMs, latencyDelta: -1.2, latencySpark: spark('s-lat', 8, latencyMs, latencyMs + 2, -0.2), latencyTarget: 20,
    peakGbps: tp.peak.value, peakDeltaPct: 12, peakAt: tp.peak.at, throughputSpark: tp.inbound.slice(-8),
    anomalies: an.length, critical, warnings: an.length - critical, anomalyDelta: 2, anomalySpark: spark('s-an', 8, 0, 2, 0.15),
    buildings, nodes: i.topo.devices.length, links: i.topo.links.length,
  }
}

const ROLE: Record<string, [string, string, string, number, number]> = {
  // peran, model, firmware, RAM (GB), jumlah port
  router: ['Core router', 'ISR 4331', 'IOS-XE 17.9.4', 4, 8],
  switch: ['Distribution switch', 'Catalyst 9300-48P', 'IOS-XE 17.9.4', 8, 48],
  ap: ['Access point', 'Catalyst 9120AX', 'AireOS 8.10', 1, 2],
  server: ['Server', 'PowerEdge R650', 'iDRAC 7.00', 32, 4],
}

function device(i: MetricsInput, id: string): DeviceDetail | null {
  const d = i.topo.devices.find((x) => x.id === id)
  const m = deviceMetrics(i).find((x) => x.id === id)
  if (!d || !m) return null
  const r = rng(`detail:${id}`)
  const b = i.topo.buildings.find((x) => x.id === d.building)
  const [role, model, firmware, memTotalGb, portTotal] = ROLE[d.type] ?? ROLE.switch
  const a = pickAnomalies(i).find((x) => x.device === id) ?? null
  const byId = new Map(i.topo.devices.map((x) => [x.id, x]))
  const peers = i.topo.links.filter((l) => l.a === id || l.b === id).map((l) => byId.get(l.a === id ? l.b : l.a)).filter((x): x is TopoDevice => !!x)
  const up = peers.find((p) => p.type === 'router') ?? peers[0]
  const uptimeDays = m.health === 'down' ? 0 : Math.round(between(r, 3, 90))
  const baseline = round(between(r, 1.5, 4.5))
  const cpu = Math.round(a ? between(r, 62, 78) : between(r, 12, 48))
  const cpuAvg7d = Math.round(cpu * between(r, 0.6, 0.85))
  const lastReboot = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: TZ }).format(i.now - uptimeDays * 86_400_000)

  let anomaly: DeviceDetail['anomaly'] = null
  if (a) {
    const kind = kindOf(d.type)
    const end = Math.floor(i.now / (5 * MIN)) * 5 * MIN
    const labels = Array.from({ length: 13 }, (_, k) => hhmm(end - (12 - k) * 5 * MIN))
    const base = round(between(r, 3.5, 5), 1)
    const baselineSeries = labels.map((_, k) => round(base * between(rng(`bl:${id}:${k}`), 0.95, 1.05), 1))
    const series = labels.map((_, k) => round(k < 7 ? base * between(rng(`sr:${id}:${k}`), 0.92, 1.08) : base * (1 + 0.55 * (k - 6) ** 1.45), 1))
    const w = [0.45, 0.29, 0.2, 0.06]
    anomaly = { ...a, since: labels[7], labels, series, baselineSeries, unit: kind.unit, markerIndex: 10, features: kind.features.map((name, k) => ({ name, value: round(a.score * w[k], 2) })), detail: `${kind.metric} naik jauh di atas baseline sejak ${labels[7]}` }
  }
  const portRow = (k: number): DeviceDetail['ports']['rows'][number] => {
    const pr = rng(`port:${id}:${k}`)
    if (m.health === 'down') return { name: k === 0 ? 'Te1/1/1 uplink' : `Gi1/0/${k}`, vlan: k === 0 ? 'trunk' : String([10, 20, 30][k % 3]), status: 'down', utilPct: 0, errors: '0' }
    if (k === 0) return { name: 'Te1/1/1 uplink', vlan: 'trunk', status: a ? 'warning' : 'up', utilPct: Math.round(between(pr, 30, 80)), errors: '0' }
    if (k === 1 && a) return { name: 'Gi1/0/12', vlan: '20', status: 'anomaly', utilPct: Math.round(between(pr, 55, 70)), errors: '0' }
    if (k === 4) return { name: `Gi1/0/${Math.min(portTotal, 24)}`, vlan: '30', status: 'down', utilPct: 0, errors: `${Math.round(between(pr, 40, 400))} CRC` }
    return { name: `Gi1/0/${[3, 7, 18][k - 1] ?? k}`, vlan: String([10, 20, 30][k % 3]), status: 'up', utilPct: Math.round(between(pr, 2, 30)), errors: '0' }
  }
  // H17: kirim semua port (bukan hanya 5) agar "Tampilkan semua" di klien menampilkan jumlah yang sama dengan total.
  // Lima baris pertama tetap baris yang menarik (uplink, anomali, error); sisanya port akses biasa dengan nomor yang belum dipakai.
  const rows = Array.from({ length: Math.min(5, portTotal) }, (_, k) => portRow(k))
  const used = new Set(rows.map((x) => x.name))
  for (let n = 1; rows.length < Math.min(portTotal, 48) && n <= 48; n++) {
    const name = `Gi1/0/${n}`
    if (used.has(name)) continue
    used.add(name)
    const pr = rng(`port:${id}:extra:${n}`)
    rows.push(m.health === 'down'
      ? { name, vlan: String([10, 20, 30][n % 3]), status: 'down', utilPct: 0, errors: '0' }
      : { name, vlan: String([10, 20, 30][n % 3]), status: 'up', utilPct: Math.round(between(pr, 0, 25)), errors: '0' })
  }
  const recommendations = a ? [
    { title: `Cek klien di ${rows[1]?.name ?? 'port anomali'}`, detail: `VLAN 20, sumber trafik ${kindOf(d.type).metric} terbesar` },
    { title: 'Terapkan rate limit sementara', detail: 'Batas per port selama investigasi' },
    { title: 'Pantau skor 15 menit', detail: `Tutup otomatis jika skor turun di bawah ${THRESHOLD.toFixed(2)}` },
  ] : []
  return {
    device: { ...m, room: d.room, buildingName: (b?.name ?? d.building).trim(), floorName: (b?.floors.find((f) => f.level === d.level)?.name ?? `Lantai ${d.level + 1}`).trim() },
    stats: { cpu, cpuDelta: cpu - cpuAvg7d, cpuAvg7d, mem: Math.round(between(r, 30, 70)), memDelta: 2, memTotalGb, latency: m.latencyMs ?? 0, latencyDelta: round((m.latencyMs ?? 0) - baseline), baseline, uptimeDays, lastReboot },
    info: { role, model, firmware, vlans: '10, 20, 30', uplink: up ? `Te1/1/1 ke ${up.name}` : 'Tidak ada', polling: 'Tiap 30 detik' },
    anomaly, ports: { total: portTotal, rows }, recommendations,
  }
}

// Riwayat anomali 7 hari: anomali aktif + kejadian lampau pada perangkat peta, jumlah per hari untuk grafik
function anomalyHistory(i: MetricsInput): AnomalyHistory {
  const active = pickAnomalies(i)
  const day = 86_400_000, today = Math.floor(i.now / day) * day
  const names = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']
  const handlers = ['Rizky (NOC)', 'Dewi (NOC)', 'admin-noc', 'Bagas (Jaringan)']
  const devs = i.topo.devices
  const past: AnomalyRecord[] = devs.length ? Array.from({ length: 18 }, (_, k) => {
    const r = rng(`hist:${k}`)
    const d = devs[Math.floor(r() * devs.length)]
    const score = round(between(r, 0.8, 0.97), 2)
    // Tetap di dalam rentang grafik 7 hari (mulai tengah malam 6 hari lalu), jadi jumlah per hari = jumlah kejadian
    const t = i.now - Math.round(between(r, 0.15, (i.now - (today - 6 * day)) / day - 0.01) * day)
    const durationMin = Math.round(between(r, 4, 95))
    return { id: `h-${k}`, device: d.id, deviceName: d.name, title: kindOf(d.type).title, detail: d.name, score, threshold: THRESHOLD, severity: score >= 0.9 ? 'critical' : 'warning', t, state: r() > 0.2 ? 'ditutup' : 'ditangani', handler: handlers[Math.floor(r() * handlers.length)], durationMin }
  }) : []
  const items: AnomalyRecord[] = [...active.map((a) => ({ ...a, state: 'aktif' as const, durationMin: Math.max(1, Math.round((i.now - a.t) / MIN)) })), ...past].sort((a, b) => b.t - a.t)
  const days = Array.from({ length: 7 }, (_, k) => {
    const start = today - (6 - k) * day, inDay = items.filter((x) => x.t >= start && x.t < start + day)
    const wd = new Date(start + 7 * 3_600_000).getUTCDay() // hari di WIB
    return { label: names[(wd + 6) % 7].slice(0, 3), critical: inDay.filter((x) => x.severity === 'critical').length, warning: inDay.filter((x) => x.severity === 'warning').length }
  })
  const closed = past.filter((x) => x.state === 'ditutup')
  return { days, items, mttrMin: closed.length ? Math.round(closed.reduce((s, x) => s + x.durationMin, 0) / closed.length) : 0, falsePositivePct: 12 }
}

// Pengguna & peran contoh untuk halaman Akses (nama fiktif, bukan akun login sebenarnya)
function access(i: MetricsInput): AccessData {
  const people: [string, string, 'admin' | 'editor' | 'viewer', string][] = [
    ['Bahar Rizqi', 'bahar', 'admin', 'Tim TA'], ['Rizky Pratama', 'rizky', 'admin', 'NOC'], ['Dewi Lestari', 'dewi', 'editor', 'NOC'],
    ['Bagas Saputra', 'bagas', 'editor', 'Jaringan'], ['Nadia Putri', 'nadia', 'editor', 'Jaringan'], ['Andi Wijaya', 'andi', 'viewer', 'Helpdesk'],
    ['Sari Utami', 'sari', 'viewer', 'Helpdesk'], ['Fajar Nugroho', 'fajar', 'viewer', 'Dosen pembimbing'], ['Lina Marlina', 'lina', 'viewer', 'Laboran'],
    ['Teguh Santoso', 'teguh', 'editor', 'Jaringan'],
  ]
  const users = people.map(([name, username, role, team], k) => {
    const r = rng(`user:${username}`)
    return { id: `u-${k}`, name, username, role, team, lastSeen: i.now - Math.round(between(r, 0.02, k > 7 ? 400 : 60)) * 3_600_000 / 10, mfa: role !== 'viewer' || r() > 0.5, active: k !== 8 }
  })
  const count = (r: string) => users.filter((u) => u.role === r).length
  const roles: AccessData['roles'] = [
    { role: 'admin', label: 'Admin', count: count('admin'), perms: ['Kelola pengguna', 'Edit peta', 'Pulihkan versi', 'Lihat metrik'] },
    { role: 'editor', label: 'Editor', count: count('editor'), perms: ['Edit peta', 'Tandai anomali', 'Lihat metrik'] },
    { role: 'viewer', label: 'Viewer', count: count('viewer'), perms: ['Lihat peta', 'Lihat metrik'] },
  ]
  const dev = (k: number) => i.topo.devices[k % Math.max(1, i.topo.devices.length)]?.name ?? 'perangkat'
  const acts: [string, string, string][] = [
    ['dewi', 'mengedit posisi', dev(3)], ['rizky', 'menandai ditangani', `anomali ${dev(5)}`], ['bahar', 'menyimpan versi peta', 'Sebelum migrasi VLAN'],
    ['bagas', 'menambah kabel', `${dev(1)} ke ${dev(2)}`], ['andi', 'masuk', 'dari 10.10.30.21'], ['nadia', 'mengubah nama ruang', 'LB.03'],
    ['rizky', 'mengubah peran', 'teguh menjadi editor'], ['sari', 'mengekspor laporan', 'PDF inventaris'],
  ]
  const activity = acts.map(([user, action, target], k) => ({ id: `act-${k}`, t: Math.floor(i.now / MIN) * MIN - (k * 37 + 6) * MIN, user, action, target }))
  return { users, roles, activity }
}

export const dummyProvider: MetricsProvider = {
  source: 'dummy',
  summary, devices: deviceMetrics, device, links, throughput, events, anomalies: pickAnomalies, anomalyHistory, access,
}
