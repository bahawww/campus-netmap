import { create } from 'zustand'
import type { DeviceProps } from './types'

export interface LiveState { status: 'up' | 'down'; rtt?: number; since: number; last: number }
export interface StatusEvent { t: number; id: string; name: string; status: 'up' | 'down' }

// Status live dari pemantau ping di server (/api/status), diperbarui tiap 10 detik selama tab terbuka
const saved = (() => { try { return localStorage.getItem('netmap-live') !== '0' } catch { return true } })()
export const useLive = create<{ devices: Record<string, LiveState>; events: StatusEvent[]; ok: boolean; enabled: boolean; setEnabled: (on: boolean) => void }>((set) => ({
  devices: {}, events: [], ok: false, enabled: saved,
  setEnabled: (enabled) => { set({ enabled }); try { localStorage.setItem('netmap-live', enabled ? '1' : '0') } catch { /* abaikan */ } },
}))
const NONE: Record<string, LiveState> = {}
// Status live yang dipakai tampilan: kosong kalau saklar "pakai status ping" dimatikan (server mungkin tak bisa menjangkau jaringan kampus)
export const useLiveDevices = () => useLive((s) => (s.enabled ? s.devices : NONE))

let timer: ReturnType<typeof setInterval> | undefined
export function startLive() {
  if (timer) return
  const poll = async () => {
    if (document.hidden) return
    try {
      const r = await fetch('/api/status')
      if (!r.ok) throw new Error(String(r.status))
      const j = (await r.json()) as { devices: Record<string, LiveState>; events: StatusEvent[] }
      useLive.setState({ devices: j.devices, events: j.events, ok: true })
    } catch { useLive.setState({ ok: false }) }
  }
  poll()
  timer = setInterval(poll, 10_000)
}

// Status efektif: hasil ping kalau ada, kalau tidak status manual di data
export const effStatus = (d: Pick<DeviceProps, 'id' | 'status'>, live: Record<string, LiveState>): 'up' | 'down' => live[d.id]?.status ?? d.status

export const fmtAgo = (t: number) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000))
  return s < 60 ? `${s} dtk` : s < 3600 ? `${Math.round(s / 60)} mnt` : s < 86400 ? `${Math.round(s / 3600)} jam` : `${Math.round(s / 86400)} hari`
}

// Versi data (snapshot di server)
export interface VersionInfo { id: string; t: number; label: string; auto: boolean; counts: Record<string, number> }
export const api = {
  versions: async () => (await fetch('/api/versions')).json() as Promise<VersionInfo[]>,
  save: async (label: string) => fetch('/api/versions', { method: 'POST', body: JSON.stringify({ label }) }),
  restore: async (id: string) => fetch('/api/versions/restore', { method: 'POST', body: JSON.stringify({ id }) }),
}
