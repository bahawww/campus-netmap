// Tampilan murni alarm (format waktu, nada status, urutan daftar); dipakai AlarmSplit dan dites di tests/alarmView.test.ts.
import type { Alarm } from './alarms'
import type { DeviceStatusTone } from './components/ui/StatusBadge'
import { dateTime } from './format'

export const FMT = (t: number) => dateTime(t, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
export const dur = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60_000))
  return m < 60 ? `${m} mnt` : m < 1440 ? `${Math.floor(m / 60)} j ${m % 60} mnt` : `${Math.floor(m / 1440)} hari ${Math.floor((m % 1440) / 60)} j`
}

export function alarmStatusTone(a: Alarm): { status: DeviceStatusTone; label: string } {
  if (a.suppressed && a.state !== 'resolved') return { status: 'maintenance', label: 'Diredam' }
  if (a.state === 'open') return { status: 'down', label: 'Terbuka' }
  if (a.state === 'ack') return { status: 'warning', label: 'Ditangani' }
  return { status: 'up', label: 'Selesai' }
}

// Urutan daftar: akar penyebab dulu (eskalasi, lalu yang punya dampak, terbuka, ditangani, diredam, selesai), tiap akar diikuti anak-anaknya
export function orderAlarms(rows: readonly Alarm[]): { alarm: Alarm; child: boolean }[] {
  const rowIds = new Set(rows.map((a) => a.id))
  const kids = new Map<number, Alarm[]>()
  for (const a of rows) if (a.parent && rowIds.has(a.parent)) kids.set(a.parent, [...(kids.get(a.parent) ?? []), a])
  const rank = (a: Alarm) => {
    if (a.suppressed) return 4
    if (a.state === 'open' && a.escalations > 0) return 0
    if (a.state === 'open' && (kids.get(a.id)?.length ?? 0) > 0) return 1
    if (a.state === 'open') return 2
    if (a.state === 'ack') return 3
    return 5
  }
  const top = rows.filter((a) => !a.parent || !rowIds.has(a.parent)).sort((a, b) => rank(a) - rank(b) || b.opened - a.opened)
  return top.flatMap((r) => [{ alarm: r, child: false }, ...(kids.get(r.id) ?? []).map((c) => ({ alarm: c, child: true }))])
}

// Anomali: titik dan label tenang (S5). Merah hanya untuk keparahan kritis yang masih aktif
export const sevLabel = (severity: 'critical' | 'warning') => (severity === 'critical' ? 'Kritis' : 'Peringatan')
export const sevDot = (severity: 'critical' | 'warning'): 'error' | 'warning' => (severity === 'critical' ? 'error' : 'warning')
export const anomalyStateLabel = (state: 'aktif' | 'ditangani' | 'ditutup') => (state === 'aktif' ? 'Aktif' : state === 'ditangani' ? 'Ditangani' : 'Ditutup')
