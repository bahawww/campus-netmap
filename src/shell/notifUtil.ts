// Bantuan bersama lonceng notifikasi dan toast alarm kritis (NotificationBell.tsx, CriticalAlarm.tsx).
import { useEffect, useState } from 'react'
import { useMe } from '../collab'
import type { Channels, Notif } from '../notifications'
import { navigate } from '../router'

export const canAck = () => { const r = useMe.getState().role; return r === 'editor' || r === 'admin' }
export const openMap = (n: Notif) => navigate(n.device ? `/digital-twin?node=${encodeURIComponent(n.device)}` : '/alarm')
export const meta = (n: Notif) => [n.affected ? `${n.affected} perangkat ikut terputus` : n.body, n.where].filter(Boolean).join(' · ')

// ---- Waktu ringkas: "14 mnt" di bawah satu jam, jam "13.20" di hari yang sama, "Kemarin", lalu tanggal ----
const CLOCK = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false })
const DAY = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' })
const dayStart = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime() }
/** Jam dengan titik ("14.51"), sama di semua mesin walau ICU memakai titik dua. */
export const clock = (t: number) => CLOCK.format(t).replace(':', '.')
export const isToday = (t: number, now: number) => dayStart(t) === dayStart(now)
export function shortTime(t: number, now: number): string {
  const min = Math.floor((now - t) / 60_000)
  if (min < 1) return 'baru saja'
  if (min < 60) return `${min} mnt`
  if (isToday(t, now)) return clock(t)
  if (dayStart(now) - dayStart(t) <= 86_400_000) return 'Kemarin'
  return DAY.format(t)
}
/** Waktu sekarang yang berdetak tiap menit: label "14 mnt" ikut maju tanpa menunggu poll. */
export function useNow(ms = 60_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id) }, [ms])
  return now
}
/** Kanal aktif dan jam tenang untuk kaki panel: "Telegram · Tenang 22.00–06.00". */
export function channelSummary(ch: Channels): string {
  const quiet = ch.quiet ? `Tenang ${ch.quiet.split('-').map((h) => `${h.padStart(2, '0')}.00`).join('–')}` : null
  const parts = [ch.telegram && 'Telegram', ch.email && 'Email', quiet].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'Hanya di aplikasi'
}

/** "14.51 · 14 mnt lalu" hari ini; hari lain cukup "Kemarin" atau tanggal. */
export function toastTime(t: number, now: number): string {
  if (!isToday(t, now)) return shortTime(t, now)
  const ago = shortTime(t, now)
  return ago.endsWith(' mnt') ? `${clock(t)} · ${ago} lalu` : ago === 'baru saja' ? `${clock(t)} · baru saja` : clock(t)
}
