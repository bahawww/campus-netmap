import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ServerPlugin } from './host.ts'
import { dataDir, db, meta, tx } from './db.ts'
import { doc } from './doc.ts'
import { pruneAudit } from './audit.ts'
import { pruneLogs } from './logs.ts'
import { isQuiet, pruneNotifications } from './notifications.ts'
import { correlate, escalate, MAX_ESCALATIONS, onStatus } from './alarms.ts'
import { releaseSuppressed, statusChange } from './maintenance.ts'
import { fetchLnms, matchDevices, type LnmsAlert, type LnmsDevice, type LnmsPorts } from './librenms.ts'
import { getVendorHub } from './vendors/index.ts'

// Pemantau status perangkat. Tiga sumber (dipilih otomatis, yang pertama tersedia):
// - librenms: NETMAP_LIBRENMS_URL + NETMAP_LIBRENMS_TOKEN diisi. Tiap LNMS_INTERVAL server mengambil perangkat, alert, dan port
//   dari API LibreNMS (server/librenms.ts), mencocokkannya dengan perangkat di peta, lalu memakai status LibreNMS (tanpa ping sendiri).
//   API gagal lebih dari LNMS_STALE = status 'unknown'. Detail LibreNMS untuk dashboard: GET /api/librenms.
// - probe: program di dalam LAN kampus (scripts/probe.mjs) yang mengirim hasil ping lewat POST /api/probe/report (token NETMAP_PROBE_TOKEN).
//   Bila token diisi, server memakai mode probe: hasil probe dipakai, server tidak ping sendiri, dan bila probe tidak melapor
//   lebih dari PROBE_STALE semua status menjadi 'unknown' (bukan DOWN massal).
// - server: tanpa token, server ping sendiri tiap INTERVAL (hanya benar bila server bisa menjangkau IP perangkat).
// - vendors: hanya bila diminta eksplisit (NETMAP_MONITOR_SOURCE=vendors + NETMAP_VENDOR_MODE=mock|live). Status dari lapisan
//   adapter multi-vendor (server/vendors/: SNMP generik, MikroTik REST, Cisco, LibreNMS). Mengalahkan tiga sumber di atas.
// Status DOWN setelah 2 kali gagal berturut-turut. Kejadian, keadaan, dan agregat RTT per jam tersimpan di SQLite.
const INTERVAL = 15_000
const PROBE_STALE = 3 * INTERVAL + 15_000
const LNMS_INTERVAL = Math.max(1, Number(process.env.NETMAP_LIBRENMS_INTERVAL) || 60) * 1000 // detik; LibreNMS sendiri polling tiap 5 menit
const LNMS_STALE = 3.5 * LNMS_INTERVAL
const MAX_EVENTS = 500_000 // pengaman jumlah; retensi utama status_events berbasis umur (KEEP_HOURS) untuk putar ulang peta
const KEEP_HOURS = 30 * 24
const IP_OK = /^[0-9A-Za-z][0-9A-Za-z.:-]{0,100}$/ // bukan opsi (tidak diawali "-"), tanpa spasi/shell; execFile tanpa shell

export interface LiveState { status: 'up' | 'down'; rtt?: number; since: number; last: number; fails: number }
export interface StatusEvent { t: number; id: string; name: string; status: 'up' | 'down' }
interface Result { id: string; ok: boolean; rtt?: number }
type Dev = { id: string; name: string; ip: string; building?: string }

const ping = (ip: string) => new Promise<{ ok: boolean; rtt?: number }>((done) => {
  execFile('ping', ['-c', '1', '-W', '2', ip], { timeout: 5000 }, (err, out) => {
    const m = /time[=<]([\d.]+)/.exec(String(out))
    done({ ok: !err, rtt: m ? Number(m[1]) : undefined })
  })
})

const allDevs = (): (Dev & { librenms?: string })[] => [...doc.getMap('devices').values()].map((v) => (v as { properties: Dev & { librenms?: string } }).properties).filter((p) => p?.id)
const targets = (): Dev[] => [...doc.getMap('devices').values()].map((v) => (v as { properties: Dev }).properties).filter((p) => p && IP_OK.test(p.ip ?? ''))

// ---- Notifikasi Telegram (opsional): kejadian dikumpulkan 30 detik per chat lalu dikirim sebagai satu pesan
// NETMAP_TELEGRAM_ESCALATE_CHAT (opsional): chat khusus eskalasi; kosong = chat biasa
const TG_TOKEN = process.env.NETMAP_TELEGRAM_TOKEN, TG_CHAT = process.env.NETMAP_TELEGRAM_CHAT
const TG_ESCALATE = process.env.NETMAP_TELEGRAM_ESCALATE_CHAT || TG_CHAT
const ESCALATE_MIN = process.env.NETMAP_ESCALATE_MIN ? Number(process.env.NETMAP_ESCALATE_MIN) : 15 // menit; kosong = 15, 0 = mati
const outbox = new Map<string, string[]>()
// Jam tenang (NETMAP_QUIET_HOURS, mis. 22-06): pesan pulih tidak dikirim dan pengingat eskalasi ditunda; DOWN baru tetap dikirim
const quiet = () => isQuiet(process.env.NETMAP_QUIET_HOURS)

function notify(line: string, log: (s: string) => void, chat = TG_CHAT) {
  if (!TG_TOKEN || !chat) return
  const box = outbox.get(chat)
  if (box) { box.push(line); return }
  outbox.set(chat, [line])
  setTimeout(() => {
    const lines = outbox.get(chat)!
    outbox.delete(chat)
    const text = (lines.length > 30 ? [...lines.slice(0, 30), `… dan ${lines.length - 30} lainnya`] : lines).join('\n')
    fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: `NetTwin Kampus\n${text}` }) })
      .then((r) => { if (!r.ok) log(`netmap: Telegram ${r.status}`) }, (e) => log(`netmap: Telegram gagal: ${e}`))
  }, 30_000)
}

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }
const json = (res: ServerResponse, code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) }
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
      const mode: 'vendors' | 'librenms' | 'probe' | 'server' = vendorMode ? 'vendors' : lnmsCfg ? 'librenms' : probeMode ? 'probe' : 'server'
      const VENDOR_STALE = 3.5 * (vhub?.cfg.intervalMs ?? 60_000)
      let vendorSeen = 0
      // Data LibreNMS terakhir untuk dashboard (hanya field aman, lihat server/librenms.ts)
      let lnms: { at: number; error: string; devices: Record<string, LnmsDevice & { url: string; ports?: LnmsPorts }>; alerts: (LnmsAlert & { netmap?: string })[]; unmatchedNet: string[]; unmatchedLnms: LnmsDevice[] } = { at: 0, error: '', devices: {}, alerts: [], unmatchedNet: [], unmatchedLnms: [] }

      // Sekali saja: pindahkan status.json lama ke database
      const legacy = resolve(dataDir, 'status.json')
      if (!meta.get('legacy_status') && existsSync(legacy)) {
        try {
          const j = JSON.parse(readFileSync(legacy, 'utf8')) as { state?: Record<string, LiveState>; events?: StatusEvent[] }
          tx(() => {
            Object.entries(j.state ?? {}).forEach(([k, v]) => db.prepare('INSERT OR REPLACE INTO device_status (id, data) VALUES (?, ?)').run(k, JSON.stringify(v)))
            ;(j.events ?? []).forEach((e) => db.prepare('INSERT INTO status_events (t, id, name, status) VALUES (?, ?, ?, ?)').run(e.t, e.id, e.name, e.status))
          })
        } catch (e) { log(`netmap: status.json lama tidak terbaca: ${e}`) }
        meta.set('legacy_status', String(Date.now()))
      }

      const state = new Map<string, LiveState>()
      for (const r of db.prepare('SELECT id, data FROM device_status').all() as { id: string; data: string }[]) state.set(r.id, JSON.parse(r.data))
      let probeSeen = Number(meta.get('probe_seen') ?? 0), probeWasStale = false
      const seen = () => (mode === 'librenms' ? lnms.at : mode === 'vendors' ? vendorSeen : mode === 'probe' ? probeSeen : Date.now())
      const isStale = () => mode !== 'server' && Date.now() - seen() > (mode === 'librenms' ? LNMS_STALE : mode === 'vendors' ? VENDOR_STALE : PROBE_STALE)
      const sourceName = mode === 'librenms' ? 'LibreNMS' : mode === 'vendors' ? 'Adapter vendor' : 'Probe kampus'

      const putState = db.prepare('INSERT OR REPLACE INTO device_status (id, data) VALUES (?, ?)')
      const putEvent = db.prepare('INSERT INTO status_events (t, id, name, status) VALUES (?, ?, ?, ?)')
      const putRtt = db.prepare(`INSERT INTO rtt_hourly (id, hour, n, up, rtt_n, rtt_sum, rtt_min, rtt_max) VALUES (?, ?, 1, ?, ?, ?, ?, ?)
        ON CONFLICT(id, hour) DO UPDATE SET n = n + 1, up = up + excluded.up, rtt_n = rtt_n + excluded.rtt_n, rtt_sum = rtt_sum + excluded.rtt_sum,
        rtt_min = CASE WHEN excluded.rtt_min IS NULL THEN rtt_min WHEN rtt_min IS NULL THEN excluded.rtt_min ELSE min(rtt_min, excluded.rtt_min) END,
        rtt_max = CASE WHEN excluded.rtt_max IS NULL THEN rtt_max WHEN rtt_max IS NULL THEN excluded.rtt_max ELSE max(rtt_max, excluded.rtt_max) END`)

      // Terapkan satu putaran hasil (dari ping server atau dari probe)
      // immediate: sumber yang sudah menunda sendiri (LibreNMS) langsung DOWN tanpa menunggu 2 kegagalan
      // exclusive: perangkat yang tidak ada di hasil ini tidak dipantau sumber ini (LibreNMS: tidak cocok / disabled) → statusnya dibuang
      const apply = (results: Result[], immediate = false, exclusive = false) => {
        const devs = new Map((mode === 'librenms' || mode === 'vendors' ? allDevs() : targets()).map((d) => [d.id, d]))
        const inRes = new Set(results.map((r) => r.id))
        const now = Date.now(), hour = Math.floor(now / 3_600_000)
        const fresh: Dev[] = [] // baru DOWN dan perlu notifikasi: dikirim setelah korelasi, satu baris per akar
        tx(() => {
          // Tidak dipantau lagi (dihapus dari peta / tidak cocok di LibreNMS): alarmnya ikut ditutup, jangan menggantung selamanya
          for (const k of [...state.keys()]) if (!devs.has(k) || (exclusive && !inRes.has(k))) { state.delete(k); db.prepare('DELETE FROM device_status WHERE id = ?').run(k); onStatus(k, '', 'up', now) }
          for (const r of results) {
            const d = devs.get(r.id)
            if (!d) continue
            const rtt = r.ok && typeof r.rtt === 'number' && Number.isFinite(r.rtt) ? r.rtt : undefined
            putRtt.run(r.id, hour, r.ok ? 1 : 0, rtt === undefined ? 0 : 1, rtt ?? 0, rtt ?? null, rtt ?? null)
            const cur = state.get(r.id)
            if (!cur) { const s: LiveState = { status: r.ok ? 'up' : 'down', rtt, since: now, last: now, fails: r.ok ? 0 : 2 }; state.set(r.id, s); putState.run(r.id, JSON.stringify(s)); statusChange(r.id, d.building ?? '', d.name, s.status, now); continue }
            cur.last = now
            if (r.ok) { cur.rtt = rtt; cur.fails = 0 } else cur.fails++
            const next = r.ok ? 'up' : immediate || cur.fails >= 2 ? 'down' : cur.status
            if (next !== cur.status) {
              cur.status = next; cur.since = now
              putEvent.run(now, r.id, d.name, next)
              if (statusChange(r.id, d.building ?? '', d.name, next, now)) { if (next === 'down') fresh.push(d); else if (!quiet()) notify(`🟢 UP  ${d.name} (${d.ip})`, log) }
            }
            putState.run(r.id, JSON.stringify(cur))
          }
          // Window maintenance lewat/dihapus saat perangkat masih DOWN: alarmnya jadi biasa dan dinotifikasi sekali
          for (const a of releaseSuppressed((id) => devs.get(id)?.building ?? '', now)) notify(`🔴 DOWN  ${a.name || a.device} (maintenance selesai)`, log)
          // Root cause: perangkat yang terputus oleh akar tidak dinotifikasi sendiri, dihitung di baris akarnya
          const { parent, topo } = correlate()
          const bName = new Map(topo.buildings.map((b) => [b.id, b.name]))
          for (const d of fresh) {
            if (parent.has(d.id)) continue
            const kids = [...parent].filter(([, root]) => root === d.id).map(([id]) => devs.get(id)?.building ?? '')
            const where = [...new Set(kids.map((b) => bName.get(b) ?? b).filter(Boolean))].join(', ')
            notify(`🔴 DOWN  ${d.name} (${d.ip})${kids.length ? ` (+${kids.length} perangkat terdampak${where ? ` di ${where}` : ''})` : ''}`, log)
          }
        })
      }

      let running = false
      const pollLnms = async () => {
        try {
          const raw = await fetchLnms(lnmsCfg!)
          const net = allDevs()
          const m = matchDevices(net, raw.devices)
          const results: Result[] = []
          const devices: typeof lnms.devices = {}
          m.byNet.forEach((d, id) => {
            devices[id] = { ...d, url: `${lnmsCfg!.publicUrl}/device/device=${d.device_id}/`, ports: raw.ports.get(d.device_id) }
            if (!d.disabled) results.push({ id, ok: d.up, rtt: d.rtt ?? undefined })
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
      // Eskalasi alarm yang belum di-ack, ikut tick monitor (semua mode)
      const escalateTick = () => {
        if (quiet()) return // jam tenang: pengingat ditahan, hitungannya tidak terpakai
        const now = Date.now()
        for (const a of escalate(ESCALATE_MIN, now)) notify(`⏫ Belum ditangani ${Math.round((now - a.opened) / 60_000)} mnt  ${a.name || a.device} (eskalasi ${a.escalations}/${MAX_ESCALATIONS})`, log, TG_ESCALATE)
      }
      const tick = async () => {
        try { escalateTick() } catch (e) { log(`netmap: eskalasi gagal: ${e}`) }
        if (mode !== 'server') {
          if (mode === 'librenms' && !running) { running = true; try { await pollLnms() } finally { running = false } }
          const stale = isStale()
          if (stale !== probeWasStale && seen()) notify(stale ? `⚠️ ${mode === 'librenms' ? 'LibreNMS tidak bisa diakses' : mode === 'vendors' ? 'Adapter vendor tidak mendapat jawaban' : 'Probe kampus tidak melapor'}: status perangkat tidak diketahui` : `✅ ${sourceName} tersambung lagi`, log)
          probeWasStale = stale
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
        db.prepare('DELETE FROM status_events WHERE t < ?').run(cut * 3_600_000)
        db.prepare('DELETE FROM status_events WHERE seq <= (SELECT MAX(seq) FROM status_events) - ?').run(MAX_EVENTS)
        pruneAudit()
        pruneNotifications()
        pruneLogs()
      }
      // Mode vendors: tiap putaran poll VendorHub menjadi satu putaran apply(). ok = UP, down = gagal (DOWN setelah 2 kali),
      // error/unmanaged = tidak diketahui (status dibuang, sama seperti perangkat yang tidak cocok di LibreNMS).
      // Putaran tanpa satu pun jawaban (semua adapter error) tidak diterapkan: status lama dibiarkan lalu menjadi stale.
      const offRound = vendorMode ? vhub!.onRound((r) => {
        const results: Result[] = []
        for (const e of r.entries.values()) {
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
      server.httpServer?.on('close', () => { clearInterval(timer); clearInterval(hk); clearTimeout(first); offRound?.() })

      // GET /api/status → keadaan terkini + 200 kejadian terakhir (login dijaga oleh plugin auth)
      server.middlewares.use('/api/status', (_req, res) => {
        const events = (db.prepare('SELECT t, id, name, status FROM status_events ORDER BY seq DESC LIMIT 200').all() as unknown as StatusEvent[]).reverse()
        const stale = isStale()
        json(res, 200, { devices: stale ? {} : Object.fromEntries(state), events, interval: mode === 'librenms' ? LNMS_INTERVAL : mode === 'vendors' ? vhub!.cfg.intervalMs : INTERVAL, now: Date.now(), source: mode, seen: mode === 'server' ? undefined : seen(), stale })
      })

      // GET /api/history/<id>?hours=168 → agregat per jam (uptime & RTT) untuk satu perangkat
      server.middlewares.use('/api/history', (req, res) => {
        const id = decodeURIComponent((req.url ?? '/').split('?')[0].slice(1))
        const hours = Math.min(KEEP_HOURS, Math.max(1, Number(new URLSearchParams((req.url ?? '').split('?')[1]).get('hours')) || 168))
        const from = Math.floor(Date.now() / 3_600_000) - hours
        const rows = db.prepare('SELECT hour, n, up, rtt_n, rtt_sum, rtt_min, rtt_max FROM rtt_hourly WHERE id = ? AND hour > ? ORDER BY hour').all(id, from) as { hour: number; n: number; up: number; rtt_n: number; rtt_sum: number; rtt_min: number | null; rtt_max: number | null }[]
        json(res, 200, rows.map((r) => ({ t: r.hour * 3_600_000, n: r.n, up: r.up, avg: r.rtt_n ? r.rtt_sum / r.rtt_n : null, min: r.rtt_min, max: r.rtt_max })))
      })

      // GET /api/nms → ringkasan dashboard monitoring untuk semua perangkat dalam satu query:
      // per perangkat uptime 24 jam & 7 hari, RTT rata-rata 24 jam, deret per jam 24 jam (sparkline); plus availability total per jam.
      server.middlewares.use('/api/nms', (_req, res) => {
        const nowH = Math.floor(Date.now() / 3_600_000)
        const rows = db.prepare('SELECT id, hour, n, up, rtt_n, rtt_sum FROM rtt_hourly WHERE hour > ? ORDER BY hour').all(nowH - 168) as { id: string; hour: number; n: number; up: number; rtt_n: number; rtt_sum: number }[]
        type Agg = { n24: number; up24: number; n7: number; up7: number; rttN: number; rttSum: number; series: { t: number; n: number; up: number; avg: number | null }[] }
        const devices: Record<string, Agg> = {}
        const hourly = new Map<number, { n: number; up: number; rttN: number; rttSum: number }>()
        for (const r of rows) {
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
        const hours = Array.from({ length: 24 }, (_, i) => nowH - 23 + i).map((h) => { const x = hourly.get(h); return { t: h * 3_600_000, n: x?.n ?? 0, up: x?.up ?? 0, avg: x?.rttN ? x.rttSum / x.rttN : null } })
        json(res, 200, { now: Date.now(), devices: Object.fromEntries(Object.entries(devices).map(([id, d]) => [id, { up24: d.n24 ? d.up24 / d.n24 : null, up7: d.n7 ? d.up7 / d.n7 : null, rtt24: d.rttN ? d.rttSum / d.rttN : null, series: d.series }])), hours })
      })

      // GET /api/librenms → data LibreNMS terakhir untuk dashboard (login dijaga plugin auth). Tanpa konfigurasi: { enabled: false }
      server.middlewares.use('/api/librenms', (_req, res) => {
        if (!lnmsCfg) return json(res, 200, { enabled: false })
        json(res, 200, { enabled: true, url: lnmsCfg.publicUrl, ...lnms, stale: isStale() })
      })

      // Probe di LAN kampus (tanpa sesi login; token Bearer)
      server.middlewares.use('/api/probe', async (req, res) => {
        const tok = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''))?.[1] ?? ''
        if (!probeMode || !same(tok, probeToken)) return json(res, 401, { error: 'token' })
        const url = (req.url ?? '/').split('?')[0]
        if (req.method === 'GET' && url === '/targets') return json(res, 200, { interval: INTERVAL, targets: targets().map((d) => ({ id: d.id, ip: d.ip })) })
        if (req.method === 'POST' && url === '/report') {
          const raw = await body(req, 2_000_000)
          if (raw === TOO_BIG) return json(res, 413, { error: 'terlalu besar' })
          const b = raw as { results?: unknown } | null
          const results = Array.isArray(b?.results) ? (b.results as Result[]).filter((r) => r && typeof r.id === 'string' && typeof r.ok === 'boolean').slice(0, 50_000) : null
          if (!results) return json(res, 400, { error: 'results' })
          probeSeen = Date.now(); meta.set('probe_seen', String(probeSeen))
          apply(results)
          return json(res, 200, { ok: true, n: results.length })
        }
        json(res, 404, { error: 'url' })
      })
    },
  }
}
