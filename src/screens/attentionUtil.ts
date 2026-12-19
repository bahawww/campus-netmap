// Bahan bersama kartu Perlu tindakan (Overview) dan callout perangkat di peta kampus (MapPanel): alarm penyebab per perangkat,
// alarm turunannya, kata jenis perangkat, dan durasi pendek. Dipisah agar MapPanel (chunk malas) tidak mengimpor Overview.
import { useMemo } from 'react'
import { useAlarms, type Alarm } from '../alarms'
import { alarmCounts } from '../alarmCounts'
import { num } from '../format'

// Kata jenis perangkat di kalimat ("2 switch mati", "8 AP ikut terputus"); campuran jenis = "perangkat"
const NOUN: Record<string, string> = { router: 'router', switch: 'switch', ap: 'AP', server: 'server' }
export const nounOf = (types: readonly (string | undefined)[]) =>
  types.length && types.every((t) => t && t === types[0]) ? NOUN[types[0] as string] ?? 'perangkat' : 'perangkat'

// Durasi pendek di baris alarm ("14 mnt", "2 jam"); now = waktu poll alarm terakhir, bukan Date.now saat render
export const ago = (t: number, now: number) => {
  const m = Math.max(0, Math.floor((now - t) / 60_000))
  return m < 1 ? 'baru' : m < 60 ? `${num(m)} mnt` : m < 1440 ? `${num(Math.floor(m / 60))} jam` : `${num(Math.floor(m / 1440))} hari`
}

// Alarm penyebab aktif per perangkat (terbuka atau ditangani, tidak diredam), yang tertua; dan alarm turunannya (terdampak)
export function useRootAlarms() {
  const active = useAlarms((s) => s.active)
  return useMemo(() => {
    const root = new Map<string, Alarm>()
    for (const a of [...active].sort((x, y) => x.opened - y.opened || x.id - y.id)) if (!a.parent && !a.suppressed && !root.has(a.device)) root.set(a.device, a)
    const kids = new Map<number, Alarm[]>()
    for (const a of active) if (a.parent && !a.suppressed) kids.set(a.parent, [...(kids.get(a.parent) ?? []), a])
    return { root, kids, counts: alarmCounts(active) }
  }, [active])
}
