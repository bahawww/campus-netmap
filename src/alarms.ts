import { create } from 'zustand'
import { authed } from './live'

// Alarm aktif (open + ack) dari /api/alarms, dipoll sendiri (bukan lewat /api/status: poll itu berhenti saat sumber metrik dummy)
export type AlarmState = 'open' | 'ack' | 'resolved'
export interface Alarm { id: number; device: string; name: string; kind: string; opened: number; state: AlarmState; ack_by: string | null; ack_at: number | null; resolved_at: number | null; note: string | null; suppressed: number; parent: number | null; escalations: number }
// Window maintenance (server/maintenance.ts): aktif + terjadwal, dan id perangkat yang sedang maintenance (peta tidak memerahkannya)
export interface MaintWindow { id: number; title: string; start: number; end: number; scope: 'device' | 'building' | 'all'; target: string | null; created_by: string | null; created: number }
export const useAlarms = create<{ active: Alarm[]; ok: boolean; at: number; windows: MaintWindow[]; maint: string[] }>(() => ({ active: [], ok: false, at: 0, windows: [], maint: [] }))
/** Badge dan hitungan: alarm yang diredam maintenance dan alarm anak (terdampak akar, parent terisi) tidak dihitung */
export const isOpen = (a: Pick<Alarm, 'state' | 'suppressed' | 'parent'>) => a.state === 'open' && !a.suppressed && !a.parent
// at = waktu poll terakhir; dipakai sebagai "sekarang" untuk durasi (render tidak memanggil Date.now)

export const fetchAlarms = async (q: string) => {
  const r = authed(await fetch(`/api/alarms?${q}`))
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()) as Alarm[]
}
export async function refreshAlarms() {
  try {
    const [active, m] = await Promise.all([fetchAlarms('state=open,ack&limit=500'), fetch('/api/maintenance').then(authed).then((r) => (r.ok ? r.json() : null)) as Promise<{ windows: MaintWindow[]; devices: string[] } | null>])
    useAlarms.setState({ active, ok: true, at: Date.now(), ...(m && { windows: m.windows, maint: m.devices }) })
  } catch { useAlarms.setState({ ok: false }) }
}
// Buat (body) atau hapus (id) window maintenance. { error } bila server menolak
export async function maintAction(op: { create: Omit<MaintWindow, 'id' | 'created_by' | 'created'> } | { remove: number }) {
  const r = authed(await ('create' in op
    ? fetch('/api/maintenance', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(op.create) })
    : fetch(`/api/maintenance/${op.remove}`, { method: 'DELETE' })))
  const j = (await r.json().catch(() => ({}))) as { error?: string }
  void refreshAlarms()
  return r.ok ? null : j.error ?? String(r.status)
}
// Aksi editor: { error } bila server menolak (403 viewer, 409 sudah di-ack, 400 catatan terlalu panjang)
export async function alarmAction(id: number, op: 'ack' | 'note', body: object = {}) {
  const r = authed(await fetch(`/api/alarms/${id}/${op}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }))
  const j = (await r.json().catch(() => ({}))) as { error?: string }
  void refreshAlarms()
  return r.ok ? null : j.error ?? String(r.status)
}

let timer: ReturnType<typeof setInterval> | undefined
export function startAlarms() {
  if (timer) return
  void refreshAlarms()
  timer = setInterval(() => { if (!document.hidden) void refreshAlarms() }, 20_000)
}
