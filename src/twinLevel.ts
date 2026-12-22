// Digital twin 2 level (Kampus dan Gedung): logika murni tanpa React/three.js.
// Satu Digital twin, dua level zoom. Level Kampus: semua gedung 3D, warna status terburuk, label kata ("SB  1 mati").
// Level Gedung: lantai, pin AP dengan jumlah klien, breadcrumb "Kampus Polines > LTT > Lantai 1", Esc naik satu level.
import type { DeviceTelemetryStatus } from './telemetry'

export type TwinLevel = 'kampus' | 'gedung'
/** Status gedung/lantai: ok, peringatan, mati, terputus (tanpa data), kosong (tidak ada perangkat). */
export type TwinTone = 'ok' | 'warn' | 'down' | 'offline' | 'empty'

/** Durasi kamera masuk/keluar gedung (token --motion-dur-glide). */
export const CAMERA_GLIDE_MS = 280
/** Opasitas gedung lain saat masuk gedung (transisi). */
export const NEIGHBOR_FADE = 0.3
/** Opasitas pin AP yang tidak dipilih saat ada AP terpilih. Pin bermasalah tetap penuh. */
export const PIN_DIM = 0.4

export interface StatusCount { total: number; ok: number; warn: number; down: number; offline: number }

export const EMPTY_COUNT: StatusCount = { total: 0, ok: 0, warn: 0, down: 0, offline: 0 }

/** Hitung status kumpulan perangkat. 'none' (tanpa data) dihitung sebagai terputus. */
export function countStatus(statuses: Iterable<DeviceTelemetryStatus>): StatusCount {
  const c = { total: 0, ok: 0, warn: 0, down: 0, offline: 0 }
  for (const s of statuses) {
    c.total++
    if (s === 'down') c.down++
    else if (s === 'warn') c.warn++
    else if (s === 'none') c.offline++
    else c.ok++
  }
  return c
}

/** Status terburuk: mati > peringatan > terputus > normal. Kosong bila tidak ada perangkat. */
export function worstTone(c: StatusCount): TwinTone {
  if (!c.total) return 'empty'
  if (c.down > 0) return 'down'
  if (c.warn > 0) return 'warn'
  if (c.offline > 0 && c.offline === c.total) return 'offline'
  return 'ok'
}

/**
 * Label kata status gedung untuk chip di level Kampus dan daftar gedung: "1 mati", "2 peringatan".
 * Gedung normal menampilkan jumlah perangkat ("5"). Terputus hanya ditulis bila semua perangkat terputus.
 */
export function toneWords(c: StatusCount): { text: string; tone: TwinTone } {
  const tone = worstTone(c)
  if (tone === 'down') return { text: `${c.down} mati`, tone }
  if (tone === 'warn') return { text: `${c.warn} peringatan`, tone }
  if (tone === 'offline') return { text: `${c.offline} terputus`, tone }
  if (tone === 'empty') return { text: '', tone }
  return { text: String(c.total), tone }
}

/** Teks aksesibel chip gedung: "SB, 1 mati" atau "GKS, normal, 5 perangkat". */
export function buildingChipLabel(code: string, c: StatusCount): string {
  const { text, tone } = toneWords(c)
  if (tone === 'ok') return `${code}, normal, ${c.total} perangkat`
  if (tone === 'empty') return `${code}, tanpa perangkat`
  return `${code}, ${text}`
}

/** Ringkasan lantai di kartu gedung: "Normal", "1 AP terputus", "Switch 3 mati". */
export function floorWords(devs: readonly { name: string; type: string; status: DeviceTelemetryStatus }[]): { text: string; tone: TwinTone } {
  const down = devs.filter((d) => d.status === 'down')
  if (down.length === 1) return { text: `${down[0].name} mati`, tone: 'down' }
  if (down.length > 1) return { text: `${down.length} perangkat mati`, tone: 'down' }
  const warn = devs.filter((d) => d.status === 'warn')
  if (warn.length === 1) return { text: `${warn[0].name} peringatan`, tone: 'warn' }
  if (warn.length > 1) return { text: `${warn.length} peringatan`, tone: 'warn' }
  const off = devs.filter((d) => d.status === 'none')
  if (off.length) {
    const aps = off.filter((d) => d.type === 'ap').length
    return { text: aps === off.length ? `${aps} AP terputus` : `${off.length} terputus`, tone: 'offline' }
  }
  if (!devs.length) return { text: 'Tanpa perangkat', tone: 'empty' }
  return { text: 'Normal', tone: 'ok' }
}

export interface Crumb { label: string; target: 'kampus' | 'gedung' | 'lantai'; current: boolean }

/** Breadcrumb: "Kampus Polines > LTT > Lantai 1". Item terakhir = lokasi sekarang. */
export function breadcrumb(campusShort: string, bld: { code: string } | null, floorName: string | null): Crumb[] {
  const out: Crumb[] = [{ label: `Kampus ${campusShort}`.trim(), target: 'kampus', current: false }]
  if (bld) out.push({ label: bld.code, target: 'gedung', current: false })
  if (bld && floorName) out.push({ label: floorName, target: 'lantai', current: false })
  out[out.length - 1].current = true
  return out
}

/** Nama lantai standar untuk tombol: "Lantai 1" (level 0). */
export const floorLabel = (level: number) => `Lantai ${level + 1}`

export type EscStep = 'deselect' | 'closeCard' | 'kampus' | null

/**
 * Esc naik satu level: lepas perangkat terpilih dulu, lalu tutup kartu gedung (Kampus), lalu keluar gedung ke Kampus.
 */
export function escStep(s: { selectedId: string | null; campusSel: string | null; buildingId: string }): EscStep {
  if (s.selectedId) return 'deselect'
  if (s.buildingId) return 'kampus'
  if (s.campusSel) return 'closeCard'
  return null
}

/**
 * Esc di kotak cari: perangkat terpilih dilepas lebih dulu (satu Esc, sama seperti dari peta), baru teks dihapus, baru fokus dilepas.
 * Esc dari input tidak sampai ke pendengar global Digital twin (input diabaikan di sana), jadi kotak cari harus menangani sendiri.
 */
export function searchEscAction(s: { selectedId: string | null; query: string }): 'deselect' | 'clear' | 'blur' {
  if (s.selectedId) return 'deselect'
  return s.query ? 'clear' : 'blur'
}

/**
 * Kamera awal dari URL. Tanpa lat/lng eksplisit tetapi ada gedung (?b=), bingkai gedung itu seperti "Masuk gedung" dari level Kampus.
 * lat/lng eksplisit tidak disentuh. Gedung tak dikenal / data belum ada: tanpa kamera.
 */
export function initialCameraFrom(
  v: { center?: [number, number]; zoom?: number; pitch?: number; bearing?: number; bid?: string },
  buildings: readonly { id: string; center: [number, number]; zoom: number }[] | undefined,
): { center: [number, number]; zoom?: number; pitch?: number; bearing?: number } | undefined {
  if (v.center) return { center: v.center, zoom: v.zoom, pitch: v.pitch, bearing: v.bearing }
  const b = v.bid ? buildings?.find((x) => x.id === v.bid) : undefined
  return b ? { center: b.center, zoom: v.zoom ?? b.zoom, pitch: v.pitch, bearing: v.bearing } : undefined
}

/** Opasitas pin: tanpa seleksi semua penuh; dengan seleksi, pin lain 40% kecuali pin bermasalah (peringatan, mati, terputus). */
export function pinAlpha(id: string, selectedId: string | null, status: DeviceTelemetryStatus): number {
  if (!selectedId || id === selectedId) return 1
  if (status === 'down' || status === 'warn' || status === 'none') return 1
  return PIN_DIM
}

/** HP: AP normal tampil sebagai titik tanpa label (ketuk untuk nama) supaya denah tidak penuh. */
export function pinCompact(isPhone: boolean, status: DeviceTelemetryStatus, selected: boolean, revealed: boolean): boolean {
  return isPhone && status === 'up' && !selected && !revealed
}

/** Tooltip pin AP: "33 klien, beban 86%". Bagian tanpa data dilewati. */
export function clientsTooltip(clients: number | null | undefined, loadPct: number | null | undefined): string {
  const parts: string[] = []
  if (clients != null && Number.isFinite(clients)) parts.push(`${Math.max(0, Math.round(clients))} klien`)
  if (loadPct != null && Number.isFinite(loadPct)) parts.push(`beban ${Math.round(Math.min(100, Math.max(0, loadPct)))}%`)
  return parts.join(', ')
}

/** Kode gedung (SB, LTT): nama gedung dipangkas; kode = token pertama bila nama berbentuk "LTT Gedung ...". */
export function buildingCode(name: string): string {
  const t = name.trim()
  const first = t.split(/\s+/)[0] ?? t
  return /^[A-Z0-9]{1,6}$/.test(first) ? first : t
}

export const TONE_WORD: Record<TwinTone, string> = { ok: 'Normal', warn: 'Peringatan', down: 'Mati', offline: 'Terputus', empty: 'Tanpa perangkat' }

/** Lebar kartu detail perangkat kanan + rail kamera (px): padding kanan peta saat inspektor terbuka. */
export const INSPECTOR_PAD = 416

/**
 * Padding kamera untuk terbang ke perangkat terpilih (desktop). Inspektor baru terbuka setelah pilihan, jadi padding kanan sudah
 * dihitung selebar inspektor; tanpa itu perangkat berhenti di tengah area lama dan tertutup kartu. Ponsel/edit: tanpa padding khusus.
 */
export function focusPadding(o: { phone: boolean; editing: boolean; padLeft: number; padRight: number }): { left: number; top: number; right: number; bottom: number } | undefined {
  if (o.phone || o.editing) return undefined
  return { left: o.padLeft, top: 0, right: Math.max(o.padRight, INSPECTOR_PAD), bottom: 0 }
}

/** Perangkat terpilih di luar area peta yang terlihat (antara panel kiri dan kartu detail kanan)? xOnly: 3D, y tidak dipercaya. */
export function offscreenForSelect(o: { x: number; y: number; w: number; h: number; padLeft: number; padRight: number; margin: number; xOnly?: boolean }): boolean {
  const offX = o.x < o.padLeft + o.margin || o.x > o.w - o.padRight - o.margin
  return o.xOnly ? offX : offX || o.y < o.margin || o.y > o.h - o.margin
}
