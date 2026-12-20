// Bahan bersama kartu Perlu perhatian (Overview) dan callout perangkat di peta kampus (MapPanel): kata jenis perangkat dan durasi pendek.
import { num } from '../format'

// Kata jenis perangkat di kalimat ("2 switch mati", "8 AP ikut terputus"); campuran jenis = "perangkat"
const NOUN: Record<string, string> = { router: 'router', switch: 'switch', ap: 'AP', server: 'server' }
export const nounOf = (types: readonly (string | undefined)[]) =>
  types.length && types.every((t) => t && t === types[0]) ? NOUN[types[0] as string] ?? 'perangkat' : 'perangkat'

// Durasi pendek di baris perangkat ("14 mnt", "2 jam"); now = waktu poll terakhir, bukan Date.now saat render
export const ago = (t: number, now: number) => {
  const m = Math.max(0, Math.floor((now - t) / 60_000))
  return m < 1 ? 'baru' : m < 60 ? `${num(m)} mnt` : m < 1440 ? `${num(Math.floor(m / 60))} jam` : `${num(Math.floor(m / 1440))} hari`
}
