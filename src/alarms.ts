import { create } from 'zustand'
import { authed } from './live'

// Alarm aktif (open + ack) dari /api/alarms, dipoll sendiri (bukan lewat /api/status: poll itu berhenti saat sumber metrik dummy)
export type AlarmState = 'open' | 'ack' | 'resolved'
export interface Alarm { id: number; device: string; name: string; kind: string; opened: number; state: AlarmState; ack_by: string | null; ack_at: number | null; resolved_at: number | null; note: string | null }
export const useAlarms = create<{ active: Alarm[]; ok: boolean; at: number }>(() => ({ active: [], ok: false, at: 0 }))
// at = waktu poll terakhir; dipakai sebagai "sekarang" untuk durasi (render tidak memanggil Date.now)

export const fetchAlarms = async (q: string) => {
  const r = authed(await fetch(`/api/alarms?${q}`))
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()) as Alarm[]
}
export async function refreshAlarms() {
  try { useAlarms.setState({ active: await fetchAlarms('state=open,ack&limit=500'), ok: true, at: Date.now() }) } catch { useAlarms.setState({ ok: false }) }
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
