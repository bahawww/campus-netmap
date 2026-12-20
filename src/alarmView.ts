// Tampilan murni alarm (format waktu, nada status, urutan daftar); dipakai AlarmSplit dan dites di tests/alarmView.test.ts.
import type { Alarm } from './alarms'
import type { DeviceStatusTone } from './components/DeviceStatus'
import { dateTime, formatDuration } from './format'

export const FMT = (t: number) => dateTime(t, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
export const dur = formatDuration

export function alarmStatusTone(a: Alarm): { status: DeviceStatusTone; label: string } {
  if (a.state === 'open') return { status: 'down', label: 'Terbuka' }
  if (a.state === 'ack') return { status: 'warning', label: 'Ditangani' }
  return { status: 'up', label: 'Selesai' }
}

// Urutan daftar: akar penyebab dulu (yang punya dampak, terbuka, ditangani, selesai), tiap akar diikuti anak-anaknya
export function orderAlarms(rows: readonly Alarm[]): { alarm: Alarm; child: boolean }[] {
  const rowIds = new Set(rows.map((a) => a.id))
  const kids = new Map<number, Alarm[]>()
  for (const a of rows) if (a.parent && rowIds.has(a.parent)) kids.set(a.parent, [...(kids.get(a.parent) ?? []), a])
  const rank = (a: Alarm) => {
    if (a.state === 'open' && (kids.get(a.id)?.length ?? 0) > 0) return 0
    if (a.state === 'open') return 1
    if (a.state === 'ack') return 2
    return 3
  }
  const top = rows.filter((a) => !a.parent || !rowIds.has(a.parent)).sort((a, b) => rank(a) - rank(b) || b.opened - a.opened)
  return top.flatMap((r) => [{ alarm: r, child: false }, ...(kids.get(r.id) ?? []).map((c) => ({ alarm: c, child: true }))])
}
