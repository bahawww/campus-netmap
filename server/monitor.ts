import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib'
import type { IncomingMessage } from 'node:http'
import type { ServerPlugin } from './host.ts'
import { json } from './http.ts'
import { MIN } from './compress.ts'
import { dataDir, db, meta, tx } from './db.ts'
import { doc } from './doc.ts'
import { pruneAudit } from './audit.ts'
import { pruneNotifications } from './notifications.ts'
import { correlate, onStatus } from './alarms.ts'
import { fetchLnms, matchDevices, type LnmsAlert, type LnmsDevice, type LnmsPorts } from './librenms.ts'
import { gridTimes, RANGE_GRID, RANGES, type Range } from '../shared/ranges.ts'
import { getVendorHub, ingestProbeSnapshots, type DeviceSnapshot } from './vendors/index.ts'
import { invalidateSlaCache } from './slaCache.ts'

// Pemantau status perangkat. Empat sumber:
// - vendors: NETMAP_MONITOR_SOURCE=vendors + NETMAP_VENDOR_MODE=mock|live. Mengalahkan tiga sumber di bawah.
// - librenms: NETMAP_LIBRENMS_URL + NETMAP_LIBRENMS_TOKEN diisi.
// - probe: NETMAP_PROBE_TOKEN minimal 16 karakter; probe di LAN kampus melapor lewat POST /api/probe/report (multi-segmen probeId).
// - server: ping sendiri tiap INTERVAL.
// Status DOWN setelah 2 kali gagal berturut-turut (termasuk poll pertama). Perangkat pasif (type === 'patch') dilewati.
const INTERVAL = 15_000
const PROBE_STALE = 3 * INTERVAL + 15_000
const CONSOLE_PROBE_STALE = 30_000
const MAX_PROBE_JOBS = 50
const LNMS_INTERVAL = Math.max(1, Number(process.env.NETMAP_LIBRENMS_INTERVAL) || 60) * 1000 // detik; LibreNMS sendiri polling tiap 5 menit
const LNMS_STALE = 3.5 * LNMS_INTERVAL
const MAX_EVENTS = 500_000 // pengaman jumlah; retensi utama status_events berbasis umur (KEEP_HOURS) untuk putar ulang peta
const KEEP_HOURS = 30 * 24
const SLOT = RANGE_GRID['1h'].step
// Hasil ping per 5 menit untuk grafik rentang 1 jam; dipangkas housekeeping. IF NOT EXISTS, bukan MIGRATIONS: alasannya di server/tokens.ts
db.exec(`CREATE TABLE IF NOT EXISTS rtt_5min (slot INTEGER NOT NULL, id TEXT NOT NULL, n INTEGER NOT NULL, up INTEGER NOT NULL,
  rtt_n INTEGER NOT NULL, rtt_sum REAL NOT NULL, PRIMARY KEY (slot, id)) WITHOUT ROWID`)
const IP_OK = /^[0-9A-Za-z][0-9A-Za-z.:-]{0,100}$/ // bukan opsi (tidak diawali "-"), tanpa spasi/shell; execFile tanpa shell
const PROBE_ID_OK = /^[0-9A-Za-z._:/-]{1,64}$/
const VENDOR_IDS = new Set(['generic', 'mikrotik', 'cisco', 'librenms'])
const ADAPTER_MODES = new Set(['live', 'mock'])

export interface LiveState { status: 'up' | 'down'; rtt?: number; since: number; last: number; fails: number }
export interface StatusEvent { t: number; id: string; name: string; status: 'up' | 'down' }
export interface ProbeMeta { id: string; buildings: string[]; lastSeen: number; deviceCount: number; upCount: number; console: boolean }
export type ProbeJobKind = 'ping' | 'tracepath' | 'tcp'
export interface ProbeJobRequest { kind: ProbeJobKind; target: string; ports?: number[]; probeId?: string; timeoutMs?: number }
export interface ProbeJobResult { ok: boolean; output: string; ms: number; timedOut?: boolean }

interface PendingJob {
  id: string
  kind: ProbeJobKind
  target: string
  ports?: number[]
  probeId?: string
  createdAt: number
  claimedBy: string | null
  timer: ReturnType<typeof setTimeout>
  resolve: (r: ProbeJobResult) => void
}

interface Result { id: string; ok: boolean; rtt?: number }
type Dev = { id: string; name: string; ip: string; building?: string; type?: string }
const isPassive = (d: { type?: string }) => d.type === 'patch'

// State antrean job konsol probe tingkat modul agar server/console.ts bisa memanggil langsung
let activeProbeMode = false
const consoleProbes = new Map<string, number>()
const pendingJobs = new Map<string, PendingJob>()

export function hasActiveConsoleProbe(now = Date.now()): boolean {
  if (!activeProbeMode) return false
  for (const [id, last] of consoleProbes) {
    if (now - last <= CONSOLE_PROBE_STALE) return true
    consoleProbes.delete(id)
  }
  return false
}

export function enqueueProbeJob(req: ProbeJobRequest): Promise<ProbeJobResult> {
  const started = Date.now()
  if (pendingJobs.size >= MAX_PROBE_JOBS) {
    return Promise.resolve({ ok: false, output: 'Antrean job probe penuh', ms: 0 })
  }
  const id = randomUUID()
  const timeoutMs = Math.max(1000, Math.min(30_000, req.timeoutMs ?? 25_000))
  return new Promise<ProbeJobResult>((resolve) => {
    const timer = setTimeout(() => {
      pendingJobs.delete(id)
      resolve({ ok: false, output: 'Probe tidak merespons tepat waktu', ms: Date.now() - started, timedOut: true })
    }, timeoutMs)
    timer.unref?.()
    pendingJobs.set(id, {
      id,
      kind: req.kind,
      target: req.target,
      ports: req.ports,
      probeId: req.probeId,
      createdAt: started,
      claimedBy: null,
      timer,
      resolve,
    })
  })
}

function clearProbeRuntime() {
  activeProbeMode = false
  consoleProbes.clear()
  for (const job of pendingJobs.values()) {
    clearTimeout(job.timer)
    job.resolve({ ok: false, output: 'Server berhenti', ms: Date.now() - job.createdAt })
  }
  pendingJobs.clear()
}

/** Hitung transisi status berikutnya dengan hysteresis 2 kegagalan (kecuali sumber `immediate` seperti LibreNMS). */
export function nextLiveState(
  cur: LiveState | undefined,
  ok: boolean,
  rtt: number | undefined,
  now: number,
  immediate = false,
): { state: LiveState; emitEvent: 'up' | 'down' | null; notifyStatus: 'up' | 'down' | null } {
  if (!cur) {
    if (ok) {
      return { state: { status: 'up', rtt, since: now, last: now, fails: 0 }, emitEvent: null, notifyStatus: 'up' }
    }
    if (immediate) {
      return { state: { status: 'down', rtt: undefined, since: now, last: now, fails: 1 }, emitEvent: 'down', notifyStatus: 'down' }
    }
    // Poll pertama gagal tanpa immediate: simpan status 'up' dengan fails 1 supaya satu drop tidak memicu alarm palsu.
    return { state: { status: 'up', rtt: undefined, since: now, last: now, fails: 1 }, emitEvent: null, notifyStatus: null }
  }
  const next: LiveState = { ...cur, last: now }
  if (ok) { next.rtt = rtt; next.fails = 0 } else { next.fails++ }
  const target = ok ? 'up' : immediate || next.fails >= 2 ? 'down' : cur.status
  if (target !== cur.status) {
    next.status = target
    next.since = now
    return { state: next, emitEvent: target, notifyStatus: target }
  }
  return { state: next, emitEvent: null, notifyStatus: null }
}

const sanitizeProbeId = (raw: unknown): string => {
  const s = typeof raw === 'string' ? raw.trim() : ''
  return PROBE_ID_OK.test(s) ? s : 'default'
}

const sanitizeBuildings = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string' && x.trim().length > 0 && x.length <= 64).map((x) => x.trim()).slice(0, 100) : []

const isValidSnapshot = (s: unknown): s is DeviceSnapshot => {
  if (!s || typeof s !== 'object') return false
  const o = s as Record<string, unknown>
  return typeof o.targetId === 'string' && o.targetId.length > 0 && o.targetId.length <= 128
    && typeof o.vendor === 'string' && VENDOR_IDS.has(o.vendor)
    && typeof o.mode === 'string' && ADAPTER_MODES.has(o.mode)
    && !!o.identity && typeof o.identity === 'object'
    && Array.isArray(o.interfaces)
    && !!o.traffic && typeof o.traffic === 'object'
    && !!o.resources && typeof o.resources === 'object'
    && Array.isArray(o.neighbors)
    && Array.isArray(o.warnings)
}

const ping = (ip: string) => new Promise<{ ok: boolean; rtt?: number }>((done) => {
  execFile('ping', ['-c', '1', '-W', '2', ip], { timeout: 5000 }, (err, out) => {
    const m = /time[=<]([\d.]+)/.exec(String(out))
    done({ ok: !err, rtt: m ? Number(m[1]) : undefined })
  })
})

const allDevs = (): (Dev & { librenms?: string })[] => [...doc.getMap('devices').values()].map((v) => (v as { properties: Dev & { librenms?: string } }).properties).filter((p) => p?.id)
const passiveIds = () => new Set(allDevs().filter(isPassive).map((d) => d.id))
const targets = (): Dev[] => allDevs().filter((p) => !isPassive(p) && IP_OK.test(p.ip ?? ''))

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }
const pathOf = (url?: string) => (url ?? '/').split('?')[0]
const TOO_BIG = Symbol('too big')
// Badan melebihi batas: berhenti mengumpulkan dan selesai dengan TOO_BIG (dulu req.destroy() membuat promise menggantung)
const body = (req: IncomingMessage, max: number) => new Promise<unknown>((done) => {
  let b = ''
  req.on('data', (c) => { if (b.length <= max) b += c; if (b.length > max) { b = ''; done(TOO_BIG) } })
  req.on('end', () => { try { done(JSON.parse(b)) } catch { done(null) } })
  req.on('close', () => done(null))
})

export function monitor(): ServerPlugin {
  return {
    name: 'netmap-monitor',
    install(server) {
      const log = (s: string) => server.config.logger.warn(s)
      const probeToken = process.env.NETMAP_PROBE_TOKEN ?? ''
      const lnmsUrl = process.env.NETMAP_LIBRENMS_URL ?? '', lnmsToken = process.env.NETMAP_LIBRENMS_TOKEN ?? ''
      const lnmsCfg = lnmsUrl && lnmsToken ? { url: lnmsUrl, token: lnmsToken, publicUrl: (process.env.NETMAP_LIBRENMS_PUBLIC_URL || lnmsUrl).replace(/\/$/, '') } : null
      if ((lnmsUrl || lnmsToken) && !lnmsCfg) log('netmap: isi NETMAP_LIBRENMS_URL dan NETMAP_LIBRENMS_TOKEN berdua; mode LibreNMS tidak aktif')
      // Lapisan vendor sebagai sumber status hanya bila diminta; tanpa NETMAP_MONITOR_SOURCE perilaku lama tidak berubah
      const wantVendors = process.env.NETMAP_MONITOR_SOURCE === 'vendors'
      const vhub = wantVendors ? getVendorHub(log) : null
      if (wantVendors && !vhub?.enabled) log('netmap: NETMAP_MONITOR_SOURCE=vendors butuh NETMAP_VENDOR_MODE=mock atau live; sumber vendor tidak aktif')
      const vendorMode = !!vhub?.enabled
      const probeMode = !vendorMode && !lnmsCfg && probeToken.length >= 16
      if (probeToken && probeToken.length < 16) log('netmap: NETMAP_PROBE_TOKEN minimal 16 karakter; mode probe tidak aktif')
      activeProbeMode = probeMode
      const mode: 'vendors' | 'librenms' | 'probe' | 'server' = vendorMode ? 'vendors' : lnmsCfg ? 'librenms' : probeMode ? 'probe' : 'server'
      const VENDOR_STALE = 3.5 * (vhub?.cfg.intervalMs ?? 60_000)
      let vendorSeen = 0
      const probes = new Map<string, ProbeMeta>()
      // Data LibreNMS terakhir untuk dashboard (hanya field aman, lihat server/librenms.ts)
      let lnms: { at: number; error: string; devices: Record<string, LnmsDevice & { url: string; ports?: LnmsPorts }>; alerts: (LnmsAlert & { netmap?: string })[]; unmatchedNet: string[]; unmatchedLnms: LnmsDevice[] } = { at: 0, error: '', devices: {}, alerts: [], unmatchedNet: [], unmatchedLnms: [] }

      const listProbes = (now = Date.now()) => [...probes.values()].map((p) => ({
        ...p,
        stale: now - p.lastSeen > PROBE_STALE,
      })).sort((a, b) => a.id.localeCompare(b.id))

      // Sekali saja: pindahkan status.json lama ke database
      const legacy = resolve(dataDir, 'status.json')
      if (!meta.get('legacy_status') && existsSync(legacy)) {
        try {
          const j = JSON.parse(readFileSync(legacy, 'utf8')) as { state?: Record<string, LiveState>; events?: StatusEvent[] }
          tx(() => {
            Object.entries(j.state ?? {}).forEach(([k, v]) => db.prepare('INSERT OR REPLACE INTO device_status (id, data) VALUES (?, ?)').run(k, JSON.stringify(v)))
            ;(j.events ?? []).forEach((e) => db.prepare('INSERT INTO status_events (t, id, name, status) VALUES (?, ?, ?, ?)').run(e.t, e.id, e.name, e.status))
          })
          invalidateSlaCache()
        } catch (e) { log(`netmap: status.json lama tidak terbaca: ${e}`) }
        meta.set('legacy_status', String(Date.now()))
      }

      const state = new Map<string, LiveState>()
      for (const r of db.prepare('SELECT id, data FROM device_status').all() as { id: string; data: string }[]) state.set(r.id, JSON.parse(r.data))
      let probeSeen = Number(meta.get('probe_seen') ?? 0)
      const seen = () => (mode === 'librenms' ? lnms.at : mode === 'vendors' ? vendorSeen : mode === 'probe' ? probeSeen : Date.now())
      const isStale = () => mode !== 'server' && Date.now() - seen() > (mode === 'librenms' ? LNMS_STALE : mode === 'vendors' ? VENDOR_STALE : PROBE_STALE)

      const putState = db.prepare('INSERT OR REPLACE INTO device_status (id, data) VALUES (?, ?)')
      const putEvent = db.prepare('INSERT INTO status_events (t, id, name, status) VALUES (?, ?, ?, ?)')
      const putRtt = db.prepare(`INSERT INTO rtt_hourly (id, hour, n, up, rtt_n, rtt_sum, rtt_min, rtt_max) VALUES (?, ?, 1, ?, ?, ?, ?, ?)
        ON CONFLICT(id, hour) DO UPDATE SET n = n + 1, up = up + excluded.up, rtt_n = rtt_n + excluded.rtt_n, rtt_sum = rtt_sum + excluded.rtt_sum,
        rtt_min = CASE WHEN excluded.rtt_min IS NULL THEN rtt_min WHEN rtt_min IS NULL THEN excluded.rtt_min ELSE min(rtt_min, excluded.rtt_min) END,
        rtt_max = CASE WHEN excluded.rtt_max IS NULL THEN rtt_max WHEN rtt_max IS NULL THEN excluded.rtt_max ELSE max(rtt_max, excluded.rtt_max) END`)

      const putRecent = db.prepare(`INSERT INTO rtt_5min (slot, id, n, up, rtt_n, rtt_sum) VALUES (?, ?, 1, ?, ?, ?)
        ON CONFLICT(slot, id) DO UPDATE SET n = n + 1, up = up + excluded.up, rtt_n = rtt_n + excluded.rtt_n, rtt_sum = rtt_sum + excluded.rtt_sum`)

      // Deret satu rentang untuk grafik Pemantauan, seluruh kampus atau satu gedung. resp = perangkat dengan minimal satu ping berhasil
      const seriesOf = (range: Range, building: string | null, now: number) => {
        const times = gridTimes(range, now), { step } = RANGE_GRID[range]
        const [table, col, base] = range === '1h' ? ['rtt_5min', 'slot', SLOT] : ['rtt_hourly', 'hour', 3_600_000]
        const passive = passiveIds()
        const only = building === null ? null : allDevs().filter((d) => d.building === building && !passive.has(d.id)).map((d) => d.id)
        // CAST: angka JS terikat sebagai REAL; tanpa ini jam / 4 jadi pecahan dan titik 4 jam kehilangan 3 dari 4 jamnya
        const rows = db.prepare(`SELECT ${col} / CAST(? AS INTEGER) AS b, SUM(n) AS n, SUM(up) AS up, SUM(rtt_n) AS rttN, SUM(rtt_sum) AS rttSum, COUNT(DISTINCT CASE WHEN up > 0 THEN id END) AS resp
          FROM ${table} WHERE ${col} >= ? AND id ${only ? '' : 'NOT '}IN (SELECT value FROM json_each(?)) GROUP BY b`)
          .all(step / base, times[0] / base, JSON.stringify(only ?? [...passive])) as { b: number; n: number; up: number; rttN: number; rttSum: number; resp: number }[]
        const at = new Map(rows.map((r) => [r.b * step, r]))
        return times.map((t) => { const s = at.get(t); return { t, n: s?.n ?? 0, up: s?.up ?? 0, avg: s?.rttN ? s.rttSum / s.rttN : null, resp: s?.resp ?? 0 } })
      }
      // 7 dan 30 hari seluruh kampus membaca ratusan ribu baris; satu hasil dipakai bersama semua pembuka halaman selama 2 menit
      const heavy = new Map<Range, { at: number; points: ReturnType<typeof seriesOf> }>()
      const cachedSeries = (range: Range, building: string | null, now: number) => {
        if (building !== null || range === '1h' || range === '24h') return seriesOf(range, building, now)
        const hit = heavy.get(range)
        if (hit && now - hit.at < 120_000) return hit.points
        const points = seriesOf(range, null, now)
        heavy.set(range, { at: now, points })
        return points
      }

      // Terapkan satu putaran hasil (dari ping server atau dari probe)
      // immediate: sumber yang sudah menunda sendiri (LibreNMS) langsung DOWN tanpa menunggu 2 kegagalan
      // exclusive: perangkat yang tidak ada di hasil ini tidak dipantau sumber ini (LibreNMS: tidak cocok / disabled) -> statusnya dibuang
      const apply = (results: Result[], immediate = false, exclusive = false) => {
        const monitored = (mode === 'librenms' || mode === 'vendors' ? allDevs().filter((d) => !isPassive(d)) : targets())
        const devs = new Map(monitored.map((d) => [d.id, d]))
        const inRes = new Set(results.map((r) => r.id))
        const now = Date.now(), hour = Math.floor(now / 3_600_000)
        tx(() => {
          // Tidak dipantau lagi (dihapus dari peta / berubah jadi pasif / tidak cocok di LibreNMS): alarmnya ikut ditutup, jangan menggantung selamanya
          for (const k of [...state.keys()]) if (!devs.has(k) || (exclusive && !inRes.has(k))) { state.delete(k); db.prepare('DELETE FROM device_status WHERE id = ?').run(k); onStatus(k, '', 'up', now) }
          for (const r of results) {
            const d = devs.get(r.id)
            if (!d) continue
            const rtt = r.ok && typeof r.rtt === 'number' && Number.isFinite(r.rtt) ? r.rtt : undefined
            putRtt.run(r.id, hour, r.ok ? 1 : 0, rtt === undefined ? 0 : 1, rtt ?? 0, rtt ?? null, rtt ?? null)
            putRecent.run(Math.floor(now / SLOT), r.id, r.ok ? 1 : 0, rtt === undefined ? 0 : 1, rtt ?? 0)
            const tr = nextLiveState(state.get(r.id), r.ok, rtt, now, immediate)
            state.set(r.id, tr.state)
            putState.run(r.id, JSON.stringify(tr.state))
            if (tr.emitEvent) putEvent.run(now, r.id, d.name, tr.emitEvent)
            if (tr.notifyStatus) onStatus(r.id, d.name, tr.notifyStatus, now)
          }
          correlate()
        })
        invalidateSlaCache()
      }

      let running = false
      const pollLnms = async () => {
        try {
          const raw = await fetchLnms(lnmsCfg!)
          const net = allDevs()
          const m = matchDevices(net, raw.devices)
          const results: Result[] = []
          const devices: typeof lnms.devices = {}
          const passive = passiveIds()
          m.byNet.forEach((d, id) => {
            devices[id] = { ...d, url: `${lnmsCfg!.publicUrl}/device/device=${d.device_id}/`, ports: raw.ports.get(d.device_id) }
            if (!d.disabled && !passive.has(id)) results.push({ id, ok: d.up, rtt: d.rtt ?? undefined })
          })
          const netOf = new Map([...m.byNet].map(([id, d]) => [d.device_id, id]))
          apply(results, true, true)
          if (lnms.error) log('netmap: LibreNMS tersambung lagi')
          lnms = { at: Date.now(), error: '', devices, alerts: raw.alerts.map((a) => ({ ...a, netmap: netOf.get(a.device_id) })), unmatchedNet: m.unmatchedNet, unmatchedLnms: m.unmatchedLnms }
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e)
          if (msg !== lnms.error) log(`netmap: LibreNMS gagal: ${msg}`)
          lnms = { ...lnms, error: msg }
        }
      }
      const tick = async () => {
        if (mode !== 'server') {
          if (mode === 'librenms' && !running) { running = true; try { await pollLnms() } finally { running = false } }
          return
        }
        if (running) return
        running = true
        try {
          const queue = targets(), results: Result[] = []
          await Promise.all(Array.from({ length: 8 }, async () => { // maks 8 ping bersamaan
            for (let d = queue.shift(); d; d = queue.shift()) results.push({ id: d.id, ...(await ping(d.ip)) })
          }))
          apply(results)
        } finally { running = false }
      }
      const housekeeping = () => {
        const cut = Math.floor(Date.now() / 3_600_000) - KEEP_HOURS
        db.prepare('DELETE FROM rtt_hourly WHERE hour < ?').run(cut)
        db.prepare('DELETE FROM rtt_5min WHERE slot < ?').run(gridTimes('1h', Date.now())[0] / SLOT)
        db.prepare('DELETE FROM status_events WHERE t < ?').run(cut * 3_600_000)
        db.prepare('DELETE FROM status_events WHERE seq <= (SELECT MAX(seq) FROM status_events) - ?').run(MAX_EVENTS)
        pruneAudit()
        pruneNotifications()
        invalidateSlaCache()
      }
      // Mode vendors: tiap putaran poll VendorHub menjadi satu putaran apply(). ok = UP, down = gagal (DOWN setelah 2 kali),
      // error/unmanaged = tidak diketahui (status dibuang, sama seperti perangkat yang tidak cocok di LibreNMS).
      // Putaran tanpa satu pun jawaban (semua adapter error) tidak diterapkan: status lama dibiarkan lalu menjadi stale.
      const offRound = vendorMode ? vhub!.onRound((r) => {
        const passive = passiveIds()
        const results: Result[] = []
        for (const e of r.entries.values()) {
          if (passive.has(e.id)) continue
          if (e.result.kind === 'ok') results.push({ id: e.id, ok: true, rtt: e.result.snapshot.rttMs ?? undefined })
          else if (e.result.kind === 'down') results.push({ id: e.id, ok: false })
        }
        if (!results.length) return
        vendorSeen = r.at
        apply(results, false, true)
      }) : null
      if (vendorMode) vhub!.start()
      const timer = setInterval(() => tick().catch((e) => log(String(e))), mode === 'librenms' ? LNMS_INTERVAL : INTERVAL)
      const hk = setInterval(housekeeping, 3_600_000)
      const first = setTimeout(() => { housekeeping(); tick().catch(() => undefined) }, mode === 'librenms' ? 500 : 3000)
      timer.unref?.()
      hk.unref?.()
      first.unref?.()
      server.httpServer?.on('close', () => { clearInterval(timer); clearInterval(hk); clearTimeout(first); offRound?.(); clearProbeRuntime() })

      // GET /api/status -> keadaan terkini + 200 kejadian terakhir (login dijaga oleh plugin auth)
      server.middlewares.use('/api/status', (req, res) => {
        const p = pathOf(req.url)
        if (p !== '/' && p !== '') return json(res, 404, { error: 'url' })
        if (req.method !== 'GET') return json(res, 405, { error: 'method' })
        const events = (db.prepare('SELECT t, id, name, status FROM status_events ORDER BY seq DESC LIMIT 200').all() as unknown as StatusEvent[]).reverse()
        const stale = isStale()
        const passive = passiveIds()
        const devices = stale ? {} : Object.fromEntries([...state].filter(([id]) => !passive.has(id)))
        const now = Date.now()
        json(res, 200, { devices, events, interval: mode === 'librenms' ? LNMS_INTERVAL : mode === 'vendors' ? vhub!.cfg.intervalMs : INTERVAL, now, source: mode, seen: mode === 'server' ? undefined : seen(), stale, probes: listProbes(now) })
      })

      // GET /api/history/<id>?hours=168 -> agregat per jam (uptime & RTT) untuk satu perangkat
      server.middlewares.use('/api/history', (req, res) => {
        if (req.method !== 'GET') return json(res, 405, { error: 'method' })
        let id = ''
        try { id = decodeURIComponent(pathOf(req.url).slice(1)) } catch { return json(res, 400, { error: 'URL tidak valid' }) }
        const hours = Math.min(KEEP_HOURS, Math.max(1, Number(new URLSearchParams((req.url ?? '').split('?')[1]).get('hours')) || 168))
        const from = Math.floor(Date.now() / 3_600_000) - hours
        const rows = db.prepare('SELECT hour, n, up, rtt_n, rtt_sum, rtt_min, rtt_max FROM rtt_hourly WHERE id = ? AND hour > ? ORDER BY hour').all(id, from) as { hour: number; n: number; up: number; rtt_n: number; rtt_sum: number; rtt_min: number | null; rtt_max: number | null }[]
        json(res, 200, rows.map((r) => ({ t: r.hour * 3_600_000, n: r.n, up: r.up, avg: r.rtt_n ? r.rtt_sum / r.rtt_n : null, min: r.rtt_min, max: r.rtt_max })))
      })

      // GET /api/nms -> ringkasan dashboard monitoring untuk semua perangkat dalam satu query
      // GET /api/nms?hours=1 -> deret availability 24 jam saja (Ringkasan), tanpa peta perangkat
      // GET /api/nms/series?range=1h|24h|7d|30d[&building=<id>] -> deret grafik Pemantauan untuk rentang itu
      const hoursGrid = (nowH: number, hourly: Map<number, { n: number; up: number; rttN: number; rttSum: number }>) =>
        Array.from({ length: 24 }, (_, i) => nowH - 23 + i).map((h) => { const x = hourly.get(h); return { t: h * 3_600_000, n: x?.n ?? 0, up: x?.up ?? 0, avg: x?.rttN ? x.rttSum / x.rttN : null } })
      // Ringkasan penuh membaca ~7 hari rtt_hourly; JSON + gzip/br dipakai bersama semua pembuka halaman selama 2 menit
      let nmsCache: { at: number; json: string; gzip: Buffer; br: Buffer } | null = null
      const nmsSummary = (now: number) => {
        if (nmsCache && now - nmsCache.at < 120_000) return nmsCache
        const nowH = Math.floor(now / 3_600_000)
        const passive = passiveIds()
        const rows = db.prepare('SELECT id, hour, n, up, rtt_n, rtt_sum FROM rtt_hourly WHERE hour > ? ORDER BY hour').all(nowH - 168) as { id: string; hour: number; n: number; up: number; rtt_n: number; rtt_sum: number }[]
        type Agg = { n24: number; up24: number; n7: number; up7: number; rttN: number; rttSum: number; series: { t: number; n: number; up: number; avg: number | null }[] }
        const devices: Record<string, Agg> = {}
        const hourly = new Map<number, { n: number; up: number; rttN: number; rttSum: number }>()
        for (const r of rows) {
          if (passive.has(r.id)) continue
          const d = devices[r.id] ??= { n24: 0, up24: 0, n7: 0, up7: 0, rttN: 0, rttSum: 0, series: [] }
          d.n7 += r.n; d.up7 += r.up
          if (r.hour > nowH - 24) {
            d.n24 += r.n; d.up24 += r.up; d.rttN += r.rtt_n; d.rttSum += r.rtt_sum
            d.series.push({ t: r.hour * 3_600_000, n: r.n, up: r.up, avg: r.rtt_n ? r.rtt_sum / r.rtt_n : null })
            const h = hourly.get(r.hour) ?? { n: 0, up: 0, rttN: 0, rttSum: 0 }
            h.n += r.n; h.up += r.up; h.rttN += r.rtt_n; h.rttSum += r.rtt_sum
            hourly.set(r.hour, h)
          }
        }
        const hours = hoursGrid(nowH, hourly)
        const body = { now, devices: Object.fromEntries(Object.entries(devices).map(([id, d]) => [id, { up24: d.n24 ? d.up24 / d.n24 : null, up7: d.n7 ? d.up7 / d.n7 : null, rtt24: d.rttN ? d.rttSum / d.rttN : null, series: d.series }])), hours, probes: listProbes(now) }
        const jsonBody = JSON.stringify(body)
        nmsCache = { at: now, json: jsonBody, gzip: gzipSync(jsonBody), br: brotliCompressSync(jsonBody, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } }) }
        return nmsCache
      }
      const sendNms = (req: IncomingMessage, res: Parameters<typeof json>[0], now: number) => {
        const hit = nmsSummary(now)
        const accept = String(req.headers['accept-encoding'] ?? '')
        const headers: Record<string, string | number> = { 'content-type': 'application/json', 'cache-control': 'no-store' }
        if (hit.json.length >= MIN && /\bbr\b/.test(accept)) {
          headers['content-encoding'] = 'br'
          headers.vary = 'Accept-Encoding'
          headers['content-length'] = hit.br.length
          res.writeHead(200, headers)
          res.end(hit.br)
          return
        }
        if (hit.json.length >= MIN && /\bgzip\b/.test(accept)) {
          headers['content-encoding'] = 'gzip'
          headers.vary = 'Accept-Encoding'
          headers['content-length'] = hit.gzip.length
          res.writeHead(200, headers)
          res.end(hit.gzip)
          return
        }
        res.writeHead(200, headers)
        res.end(hit.json)
      }
      server.middlewares.use('/api/nms', (req, res) => {
        const p = pathOf(req.url)
        if (p === '/series' && req.method === 'GET') {
          const q = new URLSearchParams((req.url ?? '').split('?')[1])
          const range = (q.get('range') ?? '24h') as Range
          if (!RANGES.includes(range)) return json(res, 400, { error: 'range harus 1h, 24h, 7d, atau 30d' })
          return json(res, 200, cachedSeries(range, q.get('building'), Date.now()))
        }
        if (p !== '/' && p !== '') return json(res, 404, { error: 'url' })
        if (req.method !== 'GET') return json(res, 405, { error: 'method' })
        const hoursOnly = new URLSearchParams((req.url ?? '').split('?')[1]).get('hours') === '1'
        if (hoursOnly) {
          const now = Date.now(), nowH = Math.floor(now / 3_600_000)
          const passive = passiveIds()
          const rows = db.prepare('SELECT id, hour, n, up, rtt_n, rtt_sum FROM rtt_hourly WHERE hour > ?').all(nowH - 24) as { id: string; hour: number; n: number; up: number; rtt_n: number; rtt_sum: number }[]
          const hourly = new Map<number, { n: number; up: number; rttN: number; rttSum: number }>()
          for (const r of rows) {
            if (passive.has(r.id)) continue
            const h = hourly.get(r.hour) ?? { n: 0, up: 0, rttN: 0, rttSum: 0 }
            h.n += r.n; h.up += r.up; h.rttN += r.rtt_n; h.rttSum += r.rtt_sum
            hourly.set(r.hour, h)
          }
          return json(res, 200, { now, hours: hoursGrid(nowH, hourly) })
        }
        sendNms(req, res, Date.now())
      })

      // GET /api/librenms -> data LibreNMS terakhir untuk dashboard (login dijaga plugin auth). Tanpa konfigurasi: { enabled: false }
      server.middlewares.use('/api/librenms', (req, res) => {
        const p = pathOf(req.url)
        if (p !== '/' && p !== '') return json(res, 404, { error: 'url' })
        if (req.method !== 'GET') return json(res, 405, { error: 'method' })
        if (!lnmsCfg) return json(res, 200, { enabled: false })
        json(res, 200, { enabled: true, url: lnmsCfg.publicUrl, ...lnms, stale: isStale() })
      })

      // Probe di LAN kampus (tanpa sesi login; token Bearer)
      server.middlewares.use('/api/probe', async (req, res) => {
        const tok = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''))?.[1] ?? ''
        if (!probeMode || !same(tok, probeToken)) return json(res, 401, { error: 'token' })
        const [url, qs = ''] = (req.url ?? '/').split('?')
        const q = new URLSearchParams(qs)
        if (req.method === 'GET' && url === '/targets') {
          const bFilter = (q.get('buildings') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
          const bSet = bFilter.length ? new Set(bFilter) : null
          const list = targets().filter((d) => !bSet || (d.building && bSet.has(d.building)))
          return json(res, 200, { interval: INTERVAL, targets: list.map((d) => ({ id: d.id, ip: d.ip })) })
        }
        if (req.method === 'POST' && url === '/report') {
          const raw = await body(req, 2_000_000)
          if (raw === TOO_BIG) return json(res, 413, { error: 'terlalu besar' })
          const b = raw as { results?: unknown; probeId?: unknown; buildings?: unknown } | null
          const results = Array.isArray(b?.results) ? (b.results as Result[]).filter((r) => r && typeof r.id === 'string' && typeof r.ok === 'boolean').slice(0, 50_000) : null
          if (!results) return json(res, 400, { error: 'results' })
          const now = Date.now()
          const probeId = sanitizeProbeId(b?.probeId)
          const buildings = sanitizeBuildings(b?.buildings)
          const prev = probes.get(probeId)
          probes.set(probeId, {
            id: probeId,
            buildings: buildings.length ? buildings : prev?.buildings ?? [],
            lastSeen: now,
            deviceCount: results.length,
            upCount: results.filter((r) => r.ok).length,
            console: prev?.console ?? false,
          })
          probeSeen = now; meta.set('probe_seen', String(probeSeen))
          apply(results)
          return json(res, 200, { ok: true, n: results.length, probeId })
        }
        if (req.method === 'GET' && url === '/jobs') {
          const now = Date.now()
          const probeId = sanitizeProbeId(q.get('probeId'))
          consoleProbes.set(probeId, now)
          const prev = probes.get(probeId)
          probes.set(probeId, {
            id: probeId,
            buildings: prev?.buildings ?? [],
            lastSeen: now,
            deviceCount: prev?.deviceCount ?? 0,
            upCount: prev?.upCount ?? 0,
            console: true,
          })
          const out: { id: string; kind: ProbeJobKind; target: string; ports?: number[] }[] = []
          for (const job of pendingJobs.values()) {
            if (out.length >= 4) break
            if (job.claimedBy) continue
            if (job.probeId && job.probeId !== probeId) continue
            job.claimedBy = probeId
            out.push({ id: job.id, kind: job.kind, target: job.target, ...(job.ports ? { ports: job.ports } : {}) })
          }
          return json(res, 200, { jobs: out })
        }
        if (req.method === 'POST' && url === '/jobs') {
          const raw = await body(req, 200_000)
          if (raw === TOO_BIG) return json(res, 413, { error: 'terlalu besar' })
          const b = raw as { id?: unknown; ok?: unknown; output?: unknown; ms?: unknown } | null
          if (!b || typeof b.id !== 'string' || typeof b.ok !== 'boolean' || typeof b.output !== 'string') {
            return json(res, 400, { error: 'job result tidak valid' })
          }
          const job = pendingJobs.get(b.id)
          if (!job) return json(res, 404, { error: 'job tidak ada atau kedaluwarsa' })
          pendingJobs.delete(b.id)
          clearTimeout(job.timer)
          const ms = typeof b.ms === 'number' && Number.isFinite(b.ms) && b.ms >= 0 ? b.ms : Date.now() - job.createdAt
          job.resolve({ ok: b.ok, output: b.output.slice(0, 8000), ms })
          return json(res, 200, { ok: true, id: b.id })
        }
        if (req.method === 'POST' && url === '/snapshots') {
          const raw = await body(req, 10_000_000)
          if (raw === TOO_BIG) return json(res, 413, { error: 'terlalu besar' })
          const b = raw as { snapshots?: unknown; probeId?: unknown; buildings?: unknown } | null
          if (!Array.isArray(b?.snapshots)) return json(res, 400, { error: 'snapshots' })
          const valid = b.snapshots.slice(0, 50_000).filter(isValidSnapshot)
          const now = Date.now()
          const probeId = sanitizeProbeId(b?.probeId)
          const buildings = sanitizeBuildings(b?.buildings)
          const accepted = ingestProbeSnapshots(valid, probeId, now)
          const prev = probes.get(probeId)
          probes.set(probeId, {
            id: probeId,
            buildings: buildings.length ? buildings : prev?.buildings ?? [],
            lastSeen: now,
            deviceCount: Math.max(prev?.deviceCount ?? 0, accepted),
            upCount: prev?.upCount ?? accepted,
            console: prev?.console ?? false,
          })
          probeSeen = now; meta.set('probe_seen', String(probeSeen))
          return json(res, 200, { ok: true, n: accepted, probeId })
        }
        json(res, 404, { error: 'url' })
      })
    },
  }
}
