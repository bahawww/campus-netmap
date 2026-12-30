import { create } from 'zustand'
import type { DeviceProps } from './types'
import type { Range } from '../shared/ranges'

export interface LiveState { status: 'up' | 'down'; rtt?: number; since: number; last: number }
export interface StatusEvent { t: number; id: string; name: string; status: 'up' | 'down' }

// Status live dari pemantau ping di server (/api/status), diperbarui tiap 10 detik selama tab terbuka
const saved = (() => { try { return localStorage.getItem('netmap-live') !== '0' } catch { return true } })()
// devices = data lengkap tiap poll (RTT berubah terus); stable = referensi yang hanya berganti bila status/waktu-mulai berubah, supaya
// tampilan berat (peta, topologi) tidak dirender ulang tiap 10 detik tanpa alasan.
// source: 'librenms' = status dari LibreNMS, 'probe' = probe di LAN kampus, 'server' = ping dari server.
// seen = terakhir sumber itu berhasil memberi data; stale = sumber diam terlalu lama (status tidak diketahui).
export type Source = 'librenms' | 'probe' | 'server' | 'vendors'
export const SOURCE_NAME: Record<Source, string> = { librenms: 'LibreNMS', probe: 'probe kampus', server: 'ping server', vendors: 'Adapter vendor' }
export const useLive = create<{ devices: Record<string, LiveState>; stable: Record<string, LiveState>; events: StatusEvent[]; ok: boolean; enabled: boolean; source: Source; seen?: number; stale: boolean; at?: number; setEnabled: (on: boolean) => void }>((set) => ({
  devices: {}, stable: {}, events: [], ok: false, enabled: saved, source: 'server', stale: false,
  setEnabled: (enabled) => { set({ enabled }); try { localStorage.setItem('netmap-live', enabled ? '1' : '0') } catch { /* abaikan */ } },
}))
const NONE: Record<string, LiveState> = {}
// Putar ulang (Digital twin, components/ReplayBar): selama on dan status historis sudah dimuat, status itu menggantikan status live
// di semua tampilan; poll live tetap berjalan tapi tidak menimpa tampilan.
export const useReplay = create<{ on: boolean; t: number | null; devices: Record<string, LiveState> }>(() => ({ on: false, t: null, devices: {} }))
const usePast = () => useReplay((s) => (s.on && s.t !== null ? s.devices : null))
// Status live yang dipakai tampilan: kosong kalau saklar "pakai status ping" dimatikan (server mungkin tak bisa menjangkau jaringan kampus)
export const useLiveDevices = () => { const past = usePast(), live = useLive((s) => (s.enabled ? s.stable : NONE)); return past ?? live }
// Data lengkap termasuk RTT (untuk popup / panel yang memang menampilkan RTT)
export const useLiveFull = () => { const past = usePast(), live = useLive((s) => (s.enabled ? s.devices : NONE)); return past ?? live }
const sameStatus = (a: Record<string, LiveState>, b: Record<string, LiveState>) => {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every((k) => b[k] && a[k].status === b[k].status && a[k].since === b[k].since)
}

const sameEvents = (a: StatusEvent[], b: StatusEvent[]) => a.length === b.length && (a.length === 0 || (a[a.length - 1].t === b[b.length - 1].t && a[0].t === b[0].t))

// Sesi habis: API membalas 401 (bukan JSON). Kembali ke halaman masuk dengan returnTo relatif lokal, jangan biarkan tampilan diam dengan data basi.
export const authed = (r: Response) => {
  if (r.status === 401 && typeof location !== 'undefined') {
    const cur = `${location.pathname}${location.search}`
    const to = cur && cur !== '/' && !cur.startsWith('/login') && !cur.startsWith('/logout')
      ? `/login?returnTo=${encodeURIComponent(cur)}`
      : '/login'
    location.assign(to)
  }
  return r
}

// Sumber metrik dummy (showcase): /api/metrics mengisi status perangkat yang TIDAK dipantau ping. Hasil ping selalu menang,
// jadi perangkat yang 'Mati' di kapsul alarm (monitor ping) tidak pernah tampil 'Normal' di peta, topologi, atau palette.
let fill: Record<string, LiveState> = {}
let ping: Record<string, LiveState> = {}
const publish = (extra: Partial<ReturnType<typeof useLive.getState>>) => {
  const devices = { ...fill, ...ping }
  const prev = useLive.getState()
  useLive.setState({ ...extra, devices, stable: sameStatus(prev.stable, devices) ? prev.stable : devices })
}
/** Status cadangan dari metrik dummy; tidak pernah menimpa hasil ping. */
export function setLiveFill(map: Record<string, LiveState>) {
  fill = map
  publish({ ok: true, at: Date.now() })
}

export const LIVE_POLL_MS = 10_000
let timer: ReturnType<typeof setInterval> | undefined
let seq = 0, applied = 0 // nomor urut poll: respons lebih lama yang tiba belakangan tidak boleh menimpa yang lebih baru
export async function refreshLive(force = false) {
  if (!force && document.hidden) return
  const mine = ++seq
  try {
    const r = authed(await fetch('/api/status'))
    if (!r.ok) throw new Error(String(r.status))
    const j = (await r.json()) as { devices: Record<string, LiveState>; events: StatusEvent[]; source?: Source; seen?: number; stale?: boolean }
    if (mine < applied) return
    applied = mine
    const prev = useLive.getState()
    ping = j.devices
    publish({ events: sameEvents(prev.events, j.events) ? prev.events : j.events, ok: prev.ok ? prev.ok : true, source: j.source ?? 'server', seen: j.seen || undefined, stale: !!j.stale, at: Date.now() })
  } catch { if (mine > applied) useLive.setState({ ok: false }) }
}
export function startLive() {
  if (timer) return
  void refreshLive()
  timer = setInterval(() => void refreshLive(), LIVE_POLL_MS)
}

// Satu model status untuk semua tampilan: up | down | none (tidak dipantau: tanpa IP valid, belum ada hasil ping, atau ping dimatikan).
// Perangkat `sim` memakai status manualnya. Status basi (stale / server tak merespons) tetap status terakhir yang diketahui;
// penandanya `stale` / `ok` di useLive, bukan status ke-4.
export type St = 'up' | 'down' | 'none'
export const effStatus = (d: Pick<DeviceProps, 'id' | 'status' | 'sim'>, live: Record<string, LiveState>): St => (d.sim ? d.status : live[d.id]?.status ?? 'none')

// Satu definisi hitungan untuk semua halaman (Ringkasan, Pemantauan, peta). "Online x/y": y = yang dipantau
// (up + down); perangkat tanpa data dihitung terpisah, bukan dianggap offline.
export interface StatusCount { up: number; down: number; none: number; total: number; monitored: number }
export function countStatus(devs: Pick<DeviceProps, 'id' | 'status' | 'sim'>[], live: Record<string, LiveState>): StatusCount {
  const c = { up: 0, down: 0, none: 0 }
  for (const d of devs) c[effStatus(d, live)]++
  return { ...c, total: devs.length, monitored: c.up + c.down }
}
/** Kesehatan gedung dari hitungan: semua down = 'down', sebagian = 'warning', tanpa data = 'unknown'. */
export const buildingHealth = (c: StatusCount): 'online' | 'warning' | 'down' | 'unknown' =>
  !c.monitored ? 'unknown' : c.down && !c.up ? 'down' : c.down ? 'warning' : 'online'

export const fmtAgo = (t: number) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000))
  return s < 60 ? `${s} dtk` : s < 3600 ? `${Math.round(s / 60)} mnt` : s < 86400 ? `${Math.round(s / 3600)} jam` : `${Math.round(s / 86400)} hari`
}

// Riwayat per jam satu perangkat (uptime & RTT), dari agregat di server
export interface HourStat { t: number; n: number; up: number; avg: number | null; min: number | null; max: number | null }
export const history = async (id: string, hours = 168) => {
  const r = authed(await fetch(`/api/history/${encodeURIComponent(id)}?hours=${hours}`))
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()) as HourStat[]
}

// Ringkasan dashboard monitoring (/api/nms): per perangkat uptime 24 jam / 7 hari, RTT rata-rata, deret per jam; availability total per jam
export interface HourPoint { t: number; n: number; up: number; avg: number | null }
export interface NmsDevice { up24: number | null; up7: number | null; rtt24: number | null; series: HourPoint[] }
export interface Nms { now: number; devices: Record<string, NmsDevice>; hours: HourPoint[] }
export interface NmsHours { now: number; hours: HourPoint[] }
/** Deret grafik Pemantauan (/api/nms/series): titik mengikuti kisi shared/ranges.ts; resp = perangkat yang merespons di titik itu */
export interface TrendPoint extends HourPoint { resp: number }
export const nmsSeries = async (range: Range, building?: string) => {
  const r = authed(await fetch(`/api/nms/series?range=${range}${building ? `&building=${encodeURIComponent(building)}` : ''}`))
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()) as TrendPoint[]
}
export const nms = async () => { const r = authed(await fetch('/api/nms')); if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as Nms }
export const nmsHours = async () => { const r = authed(await fetch('/api/nms?hours=1')); if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as NmsHours }

// Data LibreNMS untuk dashboard (/api/librenms). Hanya field aman; token & kredensial SNMP tetap di server.
export interface LnmsPorts { total: number; up: number; down: number; inBps: number; outBps: number; downNames: string[] }
export interface LnmsDevice { device_id: number; hostname: string; sysName: string | null; ip: string | null; up: boolean; disabled: boolean; status_reason: string; uptime: number | null; last_polled: string | null; rtt: number | null; os: string | null; hardware: string | null; url: string; ports?: LnmsPorts }
export interface LnmsAlert { id: number; device_id: number; hostname: string; name: string; severity: string; state: number; timestamp: string; netmap?: string }
export type Lnms = { enabled: false } | { enabled: true; url: string; at: number; error: string; stale: boolean; devices: Record<string, LnmsDevice>; alerts: LnmsAlert[]; unmatchedNet: string[]; unmatchedLnms: Omit<LnmsDevice, 'url' | 'ports'>[] }
export const librenms = async () => { const r = authed(await fetch('/api/librenms')); if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as Lnms }

// Versi data (snapshot di server)
export interface VersionInfo { id: string; t: number; label: string; auto: boolean; counts: Record<string, number> }
export interface VersionSnapshot {
  id: string
  t: number
  label: string
  auto: boolean
  data: { buildings?: unknown[]; rooms?: unknown[]; devices?: unknown[]; links?: unknown[]; doors?: unknown[] }
}
export const api = {
  versions: async () => {
    const r = authed(await fetch('/api/versions'))
    if (!r.ok) throw new Error(String(r.status))
    return (await r.json()) as VersionInfo[]
  },
  versionData: async (id: string) => {
    const r = authed(await fetch(`/api/versions/${encodeURIComponent(id)}/data`))
    if (!r.ok) throw new Error(String(r.status))
    return (await r.json()) as VersionSnapshot
  },
  // Idempotency-Key = id op: retry setelah timeout memakai kunci yang sama, server tidak menulis dua kali
  save: async (label: string, idem: string) => authed(await fetch('/api/versions', { method: 'POST', headers: { 'Idempotency-Key': idem }, body: JSON.stringify({ label }) })),
  restore: async (id: string, idem: string) => authed(await fetch('/api/versions/restore', { method: 'POST', headers: { 'Idempotency-Key': idem }, body: JSON.stringify({ id }) })),
}
