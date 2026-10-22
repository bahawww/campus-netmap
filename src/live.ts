import { create } from 'zustand'
import type { DeviceProps } from './types'

export interface LiveState { status: 'up' | 'down'; rtt?: number; since: number; last: number }
export interface StatusEvent { t: number; id: string; name: string; status: 'up' | 'down' }

// Status live dari pemantau ping di server (/api/status), diperbarui tiap 10 detik selama tab terbuka
const saved = (() => { try { return localStorage.getItem('netmap-live') !== '0' } catch { return true } })()
// devices = data lengkap tiap poll (RTT berubah terus); stable = referensi yang hanya berganti bila status/waktu-mulai berubah, supaya
// tampilan berat (peta, topologi) tidak dirender ulang tiap 10 detik tanpa alasan.
// source: 'probe' = status dari probe di LAN kampus, 'server' = ping dari server. stale = probe tidak melapor (status tidak diketahui).
export const useLive = create<{ devices: Record<string, LiveState>; stable: Record<string, LiveState>; events: StatusEvent[]; ok: boolean; enabled: boolean; source: 'probe' | 'server'; probeSeen?: number; stale: boolean; setEnabled: (on: boolean) => void }>((set) => ({
  devices: {}, stable: {}, events: [], ok: false, enabled: saved, source: 'server', stale: false,
  setEnabled: (enabled) => { set({ enabled }); try { localStorage.setItem('netmap-live', enabled ? '1' : '0') } catch { /* abaikan */ } },
}))
const NONE: Record<string, LiveState> = {}
// Status live yang dipakai tampilan: kosong kalau saklar "pakai status ping" dimatikan (server mungkin tak bisa menjangkau jaringan kampus)
export const useLiveDevices = () => useLive((s) => (s.enabled ? s.stable : NONE))
// Data lengkap termasuk RTT (untuk popup / panel yang memang menampilkan RTT)
export const useLiveFull = () => useLive((s) => (s.enabled ? s.devices : NONE))
const sameStatus = (a: Record<string, LiveState>, b: Record<string, LiveState>) => {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every((k) => b[k] && a[k].status === b[k].status && a[k].since === b[k].since)
}

const sameEvents = (a: StatusEvent[], b: StatusEvent[]) => a.length === b.length && (a.length === 0 || (a[a.length - 1].t === b[b.length - 1].t && a[0].t === b[0].t))

let timer: ReturnType<typeof setInterval> | undefined
export function startLive() {
  if (timer) return
  const poll = async () => {
    if (document.hidden) return
    try {
      const r = await fetch('/api/status')
      if (!r.ok) throw new Error(String(r.status))
      const j = (await r.json()) as { devices: Record<string, LiveState>; events: StatusEvent[]; source?: 'probe' | 'server'; probeSeen?: number; stale?: boolean }
      const prev = useLive.getState()
      useLive.setState({ devices: j.devices, stable: sameStatus(prev.stable, j.devices) ? prev.stable : j.devices, events: sameEvents(prev.events, j.events) ? prev.events : j.events, ok: prev.ok ? prev.ok : true, source: j.source ?? 'server', probeSeen: j.probeSeen || undefined, stale: !!j.stale })
    } catch { useLive.setState({ ok: false }) }
  }
  poll()
  timer = setInterval(poll, 10_000)
}

// Status efektif: hasil ping kalau ada, kalau tidak status manual di data
export const effStatus = (d: Pick<DeviceProps, 'id' | 'status' | 'sim'>, live: Record<string, LiveState>): 'up' | 'down' => (d.sim ? d.status : live[d.id]?.status ?? d.status)

export const fmtAgo = (t: number) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000))
  return s < 60 ? `${s} dtk` : s < 3600 ? `${Math.round(s / 60)} mnt` : s < 86400 ? `${Math.round(s / 3600)} jam` : `${Math.round(s / 86400)} hari`
}

// Riwayat per jam satu perangkat (uptime & RTT), dari agregat di server
export interface HourStat { t: number; n: number; up: number; avg: number | null; min: number | null; max: number | null }
export const history = async (id: string, hours = 168) => (await fetch(`/api/history/${encodeURIComponent(id)}?hours=${hours}`)).json() as Promise<HourStat[]>

// Versi data (snapshot di server)
export interface VersionInfo { id: string; t: number; label: string; auto: boolean; counts: Record<string, number> }
export const api = {
  versions: async () => (await fetch('/api/versions')).json() as Promise<VersionInfo[]>,
  save: async (label: string) => fetch('/api/versions', { method: 'POST', body: JSON.stringify({ label }) }),
  restore: async (id: string) => fetch('/api/versions/restore', { method: 'POST', body: JSON.stringify({ id }) }),
}
