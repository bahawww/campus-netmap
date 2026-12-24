// Format dan data tampilan Alarm yang dipakai daftar, detail, dan keadaan kosong: tingkat (Kritis/Peringatan), judul, lokasi, waktu.
// Dipakai src/screens/Alarms.tsx, AlarmSplit.tsx, alarmParts.tsx, dan toast src/shell/CriticalAlarm.tsx (LEVEL_LABEL).
import { useMemo } from 'react'
import type { Alarm } from '../alarms'
import { useDataStore } from '../dataStore'
import { dateTime, formatDuration, num, time } from '../format'
import { alarmKindLabel, deviceTypeLabel } from '../labels'
import type { DeviceProps } from '../types'

// Dua tingkat (pertanyaan terbuka 2): perangkat mati = Kritis, gangguan lain (latensi, paket hilang, naik turun) = Peringatan
export type AlarmLevel = 'kritis' | 'peringatan'
export const LEVELS: readonly AlarmLevel[] = ['kritis', 'peringatan']
export const LEVEL_LABEL: Record<AlarmLevel, string> = { kritis: 'Critical', peringatan: 'Warning' }
export const levelOf = (a: Pick<Alarm, 'kind'>): AlarmLevel => (a.kind === 'down' ? 'kritis' : 'peringatan')

// Kata gangguan di judul baris: "Switch 1 mati", "AP 14 latensi tinggi"
const KIND_WORD: Record<string, string> = { down: 'mati', flap: 'naik turun', latency: 'latensi tinggi', loss: 'paket hilang' }
export const alarmTitle = (a: Pick<Alarm, 'name' | 'device' | 'kind'>) => `${a.name || a.device} ${KIND_WORD[a.kind] ?? alarmKindLabel(a.kind).toLowerCase()}`

// Alarm anak (Terputus) milik induknya hanya selama masih terbuka; induk yang sudah selesai menampilkan semua anaknya saat itu
export const isKid = (x: Alarm, p: Alarm) => x.parent === p.id && (p.resolved_at != null || x.resolved_at == null)

/** Durasi pendek untuk kolom waktu baris: "14 mnt", "1 jam", "2 hari". */
export function shortDur(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000))
  if (m < 1) return '< 1 mnt'
  if (m < 60) return `${num(m)} mnt`
  if (m < 1440) return `${Math.floor(m / 60)} jam`
  return `${num(Math.floor(m / 1440))} hari`
}

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()
/** Jam bila hari yang sama dengan `now`, tanggal pendek bila bukan. */
export const dayOrTime = (t: number, now: number) => (sameDay(t, now) ? time(t) : dateTime(t, { day: 'numeric', month: 'short' }))
/** Jam:menit bila hari yang sama dengan `now`, tanggal + jam bila bukan. */
export const when = (t: number, now: number) => (sameDay(t, now) ? time(t) : dateTime(t, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }))
/** Cap garis waktu: jam:menit:detik, didahului tanggal bila bukan hari ini. */
export const stamp = (t: number, now: number) =>
  sameDay(t, now)
    ? dateTime(t, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    : dateTime(t, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
export const dur = formatDuration

// Akhiran zona untuk jam di layar (mockup: "14.51 WIB"): hanya bila peramban memakai zona WIB, selain itu tanpa akhiran
const WIB_ZONES = new Set(['Asia/Jakarta', 'Asia/Pontianak'])
export const zone = () => (WIB_ZONES.has(Intl.DateTimeFormat().resolvedOptions().timeZone) ? ' WIB' : '')
/** Seperti `when`, dengan akhiran WIB bila hari yang sama: "14.51 WIB". */
export const whenZ = (t: number, now: number) => (sameDay(t, now) ? `${time(t)}${zone()}` : when(t, now))

export interface DevicePlace { device?: DeviceProps; building?: string; place: string; buildingId?: string }

/** Indeks perangkat -> gedung, lantai, ruang. Satu baca store untuk seluruh daftar. */
export function useDevicePlaces() {
  const data = useDataStore((s) => s.data)
  return useMemo(() => {
    const map = new Map<string, DevicePlace>()
    for (const f of data?.devices.features ?? []) {
      const p = f.properties
      const b = data?.buildings.find((x) => x.id === p.building)
      const fl = b?.floors.find((x) => x.level === p.level)
      const building = b?.name.trim()
      map.set(p.id, { device: p, building, buildingId: b?.id, place: [building, fl?.name.trim(), p.room?.trim()].filter(Boolean).join(', ') })
    }
    return (id: string): DevicePlace => map.get(id) ?? { place: '' }
  }, [data])
}

/** "4 AP" bila semua anak satu jenis, selain itu "4 perangkat". */
export function kidNoun(kids: readonly Alarm[], placeOf: (id: string) => DevicePlace): string {
  const types = new Set(kids.map((k) => placeOf(k.device).device?.type))
  const t = types.size === 1 ? [...types][0] : undefined
  return `${num(kids.length)} ${t ? (t === 'ap' ? 'AP' : deviceTypeLabel(t).toLowerCase()) : 'perangkat'}`
}

// Kartu di desktop (lg+), polos di bawah lg: daftar dan detail HP tanpa bingkai
// Card bergaris 1 px (border, bukan inset-ring): di bawah lg garisnya dilepas, jadi daftar HP tidak berbingkai kiri-kanan (mockup alarm-light-390)
export const FRAME = 'max-lg:overflow-visible max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:inset-ring-0'
// Tautan teks di kepala bagian ("Di twin", "Riwayat"): aksen, garis bawah saat hover
export const LINK = 'inline-flex cursor-pointer items-center gap-1 rounded-badge text-caption text-interactive underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive'

/** Selesai hari ini dan rata-rata pulih 7 hari dari riwayat (alarm penyebab saja; anak ikut induknya). */
export function recoveryStats(done: readonly Alarm[], now: number) {
  const t = now || Date.now()
  const midnight = new Date(t).setHours(0, 0, 0, 0)
  const roots = done.filter((a) => !a.parent && a.resolved_at != null)
  const today = roots.filter((a) => (a.resolved_at ?? 0) >= midnight).sort((a, b) => (b.resolved_at ?? 0) - (a.resolved_at ?? 0))
  const week = roots.filter((a) => (a.resolved_at ?? 0) >= t - 7 * 86_400_000)
  const avg = week.length ? week.reduce((s, a) => s + ((a.resolved_at ?? 0) - a.opened), 0) / week.length : null
  return { today, avg }
}
