import { createHmac } from 'node:crypto'
import { db } from './db.ts'
import { isInMaintenance } from './maintenance.ts'
import { isQuiet } from './notifications.ts'

// Pengirim alert keluar (webhook dengan HMAC-SHA256 opsional dan Telegram Bot) tanpa dependency tambahan.
// Kredensial hanya dibaca dari env server dan tidak pernah ditulis ke log.
export const MAX_ESCALATIONS = 3

export interface AlertOutEnv {
  NETMAP_WEBHOOK_URL?: string
  NETMAP_WEBHOOK_SECRET?: string
  NETMAP_TELEGRAM_TOKEN?: string
  NETMAP_TELEGRAM_CHAT?: string
  NETMAP_TELEGRAM_ESCALATE_CHAT?: string
  NETMAP_QUIET_HOURS?: string
  NETMAP_TZ?: string
  NETMAP_ESCALATE_MIN?: string
}

export interface OutboundAlertEvent {
  type: 'open' | 'escalate' | 'resolve'
  alarmId: number
  device: string
  name: string
  state: 'open' | 'ack' | 'resolved'
  opened: number
  parent: number | null
  suppressed?: number | boolean
  affected: number
  escalation?: number
  building?: string
  at?: number
}

export interface DispatchOptions {
  env?: AlertOutEnv
  fetchFn?: typeof fetch
  now?: number
  log?: (s: string) => void
}

export interface DispatchResult {
  webhook: boolean
  telegram: boolean
  skipped?: 'maintenance' | 'child' | 'quiet' | 'no-channel'
}

export function signPayload(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex')
}

export function hasAlertChannels(env: AlertOutEnv | NodeJS.ProcessEnv = process.env): boolean {
  const hasHook = !!(env.NETMAP_WEBHOOK_URL && /^https?:\/\//i.test(env.NETMAP_WEBHOOK_URL))
  const hasTg = !!(env.NETMAP_TELEGRAM_TOKEN && (env.NETMAP_TELEGRAM_CHAT || env.NETMAP_TELEGRAM_ESCALATE_CHAT))
  return hasHook || hasTg
}

function formatTelegramText(ev: OutboundAlertEvent, now: number): string {
  const tail = ev.affected > 0 ? ` (${ev.affected} perangkat terdampak)` : ''
  if (ev.type === 'resolve') {
    const mins = Math.max(1, Math.round((now - ev.opened) / 60_000))
    return `[PULIH] ${ev.name} kembali aktif (durasi ${mins} menit)`
  }
  if (ev.type === 'escalate') {
    return `[ESKALASI #${ev.escalation ?? 1}] ${ev.name} belum ditangani${tail}`
  }
  return `[ALARM] ${ev.name} mati${tail}`
}

export async function dispatchAlert(ev: OutboundAlertEvent, opts: DispatchOptions = {}): Promise<DispatchResult> {
  const env = opts.env ?? process.env
  const fetchFn = opts.fetchFn ?? fetch
  const now = opts.now ?? Date.now()
  const log = opts.log ?? ((s: string) => console.warn(s))

  if (ev.suppressed) return { webhook: false, telegram: false, skipped: 'maintenance' }
  if (ev.parent !== null) return { webhook: false, telegram: false, skipped: 'child' }
  if (isQuiet(env.NETMAP_QUIET_HOURS, new Date(now), env.NETMAP_TZ || 'Asia/Jakarta')) {
    return { webhook: false, telegram: false, skipped: 'quiet' }
  }

  const webhookUrl = env.NETMAP_WEBHOOK_URL?.trim() ?? ''
  const hasHook = /^https?:\/\//i.test(webhookUrl)
  const tgToken = env.NETMAP_TELEGRAM_TOKEN?.trim() ?? ''
  const tgChat = (ev.type === 'escalate' ? (env.NETMAP_TELEGRAM_ESCALATE_CHAT || env.NETMAP_TELEGRAM_CHAT) : env.NETMAP_TELEGRAM_CHAT)?.trim() ?? ''
  const hasTg = !!(tgToken && tgChat)
  if (!hasHook && !hasTg) return { webhook: false, telegram: false, skipped: 'no-channel' }

  let webhookOk = false
  let telegramOk = false

  if (hasHook) {
    try {
      const payload = JSON.stringify({ ...ev, at: now })
      const headers: Record<string, string> = { 'content-type': 'application/json' }
      const secret = env.NETMAP_WEBHOOK_SECRET ?? ''
      if (secret) headers['X-Netmap-Signature'] = signPayload(payload, secret)
      const res = await fetchFn(webhookUrl, { method: 'POST', headers, body: payload, signal: AbortSignal.timeout(8000) })
      if (res.ok) webhookOk = true
      else log(`netmap: alertOut webhook gagal (HTTP ${res.status})`)
    } catch (e) {
      log(`netmap: alertOut webhook error (${e instanceof Error ? e.name : 'unknown'})`)
    }
  }

  if (hasTg) {
    try {
      const url = `https://api.telegram.org/bot${tgToken}/sendMessage`
      const res = await fetchFn(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: tgChat, text: formatTelegramText(ev, now), disable_web_page_preview: true }),
        signal: AbortSignal.timeout(8000),
      })
      if (res.ok) telegramOk = true
      else log(`netmap: alertOut telegram gagal (HTTP ${res.status})`)
    } catch (e) {
      log(`netmap: alertOut telegram error (${e instanceof Error ? e.name : 'unknown'})`)
    }
  }

  return { webhook: webhookOk, telegram: telegramOk }
}

interface EscalationRow {
  id: number
  device: string
  name: string
  opened: number
  state: 'open'
  parent: number | null
  suppressed: number
  escalations: number
  last_escalated: number | null
  affected: number
}

export async function checkEscalations(opts: DispatchOptions & { buildingOf?: (deviceId: string) => string | undefined } = {}): Promise<number> {
  const env = opts.env ?? process.env
  const now = opts.now ?? Date.now()
  const rawMin = Number(env.NETMAP_ESCALATE_MIN)
  if (!Number.isFinite(rawMin) || rawMin <= 0) return 0
  if (isQuiet(env.NETMAP_QUIET_HOURS, new Date(now), env.NETMAP_TZ || 'Asia/Jakarta')) return 0
  if (!hasAlertChannels(env)) return 0
  const intervalMs = rawMin * 60_000

  const rows = db.prepare(`SELECT a.id, a.device, a.name, a.opened, a.state, a.parent, a.suppressed, a.escalations, a.last_escalated,
      (SELECT COUNT(*) FROM alarms c WHERE c.parent = a.id AND c.state != 'resolved') AS affected
    FROM alarms a
    WHERE a.state = 'open' AND a.parent IS NULL AND a.suppressed = 0 AND a.escalations < ?
    ORDER BY a.opened ASC, a.id ASC`).all(MAX_ESCALATIONS) as unknown as EscalationRow[]

  let sent = 0
  for (const a of rows) {
    const ref = a.last_escalated ?? a.opened
    if (now - ref < intervalMs) continue
    const bld = opts.buildingOf?.(a.device)
    if (isInMaintenance(a.device, bld, now)) continue
    const upd = db.prepare("UPDATE alarms SET escalations = escalations + 1, last_escalated = ? WHERE id = ? AND state = 'open' AND escalations = ?")
      .run(now, a.id, a.escalations)
    if (!upd.changes) continue
    await dispatchAlert({
      type: 'escalate',
      alarmId: a.id,
      device: a.device,
      name: a.name,
      state: a.state,
      opened: a.opened,
      parent: null,
      suppressed: 0,
      affected: a.affected,
      escalation: a.escalations + 1,
      building: bld,
      at: now,
    }, opts)
    sent++
  }
  return sent
}
