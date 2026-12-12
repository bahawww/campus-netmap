import type { ServerPlugin } from './host.ts'
import { can, reqUser } from './auth.ts'
import { audit } from './audit.ts'
import { body, json } from './alarms.ts'
import { meta } from './db.ts'
import { addNotification, channels } from './notifications.ts'
import { readTopo } from './metrics/index.ts'
import { slaReport, type SlaTopo } from './sla.ts'

// Kirim terjadwal: ringkasan SLA ke chat Telegram yang sama dengan notifikasi. Server tidak punya pengirim email.
export type Freq = 'off' | 'weekly' | 'monthly'
const FREQS: Freq[] = ['off', 'weekly', 'monthly']
const DAY = 86_400_000

/** Periode yang sedang berjalan; berganti Senin 07.00 (mingguan) atau tanggal 1 07.00 (bulanan) waktu kampus. */
export function periodKey(freq: Exclude<Freq, 'off'>, now: number, timeZone = process.env.NETMAP_TZ || 'Asia/Jakarta') {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now - 7 * 3_600_000)
  if (freq === 'monthly') return day.slice(0, 7)
  const d = new Date(`${day}T00:00:00Z`)
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10)
}

export function readSchedule() {
  const sent = meta.get('report.sent')
  return { freq: (meta.get('report.freq') as Freq | undefined) ?? 'off', lastSent: sent ? Number(sent) : null }
}
export function saveSchedule(freq: Freq, now = Date.now()) {
  meta.set('report.freq', freq)
  // Periode berjalan dianggap sudah lewat: kiriman pertama menunggu periode berikutnya
  if (freq !== 'off') meta.set('report.key', periodKey(freq, now))
}

export function summaryText(topo: SlaTopo, days: 7 | 30, now = Date.now()) {
  const r = slaReport(topo, days, 'building', now)
  const seen = r.rows.filter((x) => x.uptime !== null)
  if (!seen.length) return `Laporan SLA ${days} hari: belum ada data pemantauan.`
  const avg = seen.reduce((s, x) => s + x.uptime!, 0) / seen.length
  const below = seen.filter((x) => x.uptime! < r.target)
  return [
    `Laporan SLA ${days} hari`,
    `Uptime rata-rata ${avg.toFixed(2)}% (target ${r.target}%)`,
    `Di bawah target: ${below.length} dari ${seen.length} gedung${below.length ? ` (${below.map((x) => x.name).join(', ')})` : ''}`,
    `Insiden: ${r.rows.reduce((s, x) => s + x.incidents, 0)}`,
  ].join('\n')
}

/** Kirim bila periodenya baru. Gagal kirim tidak menandai periode, jadi dicoba lagi pada putaran berikutnya. */
export async function sendDue(topo: SlaTopo, send: (text: string) => Promise<boolean>, now = Date.now()) {
  const { freq } = readSchedule()
  if (freq === 'off') return
  const key = periodKey(freq, now)
  if (meta.get('report.key') === key) return
  if (!(await send(summaryText(topo, freq === 'weekly' ? 7 : 30, now)))) return
  meta.set('report.key', key)
  meta.set('report.sent', String(now))
  addNotification({ kind: 'system', title: `Laporan SLA ${freq === 'weekly' ? 'mingguan' : 'bulanan'} terkirim`, body: 'Dikirim ke Telegram' }, now)
}

async function telegram(text: string) {
  const token = process.env.NETMAP_TELEGRAM_TOKEN, chat = process.env.NETMAP_TELEGRAM_CHAT
  if (!token || !chat) return false
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: `NetTwin Kampus\n${text}` }) })
    return r.ok
  } catch { return false }
}

// GET /api/report-schedule (semua peran) · POST {freq: off|weekly|monthly} (editor ke atas)
export function reports(): ServerPlugin {
  return {
    name: 'netmap-reports',
    install(server) {
      const timer = setInterval(async () => { try { await sendDue(readTopo(), telegram) } catch (e) { console.error('netmap: laporan terjadwal gagal', e) } }, 300_000)
      server.httpServer?.on('close', () => clearInterval(timer))
      server.middlewares.use('/api/report-schedule', async (req, res) => {
        const user = reqUser(req)
        if (!can(user, 'viewer')) return json(res, 403, { error: 'Masuk dulu' })
        if (req.method === 'POST') {
          if (!can(user, 'editor')) return json(res, 403, { error: 'Hanya editor' })
          const freq = (await body(req))?.freq as Freq
          if (!FREQS.includes(freq)) return json(res, 400, { error: 'freq: off, weekly, monthly' })
          saveSchedule(freq)
          audit(user, 'laporan.jadwal', freq)
        } else if (req.method !== 'GET') return json(res, 405, { error: 'method' })
        json(res, 200, { ...readSchedule(), telegram: channels().telegram })
      })
    },
  }
}
