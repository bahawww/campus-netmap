import { create } from 'zustand'
import { useMe } from './collab'
import { authed } from './live'
import { observe, overlay, runOptimistic, usePending, type PendingOp } from './pending'
import { toast } from './toast'
import { alarmBucket } from './alarmCounts'

// Alarm aktif (open + ack) dari /api/alarms, dipoll sendiri (bukan lewat /api/status: poll itu berhenti saat sumber metrik dummy)
export type AlarmState = 'open' | 'ack' | 'resolved'
export interface Alarm { id: number; device: string; name: string; kind: string; opened: number; state: AlarmState; ack_by: string | null; ack_at: number | null; resolved_at: number | null; parent: number | null }
// useAlarms berisi data server + overlay op tertunda; selector membacanya langsung
export const useAlarms = create<{ active: Alarm[]; ok: boolean; at: number }>(() => ({ active: [], ok: false, at: 0 }))
/** Badge dan hitungan: alarm anak (terdampak akar, parent terisi) tidak dihitung */
export const isOpen = (a: Pick<Alarm, 'state' | 'parent'>) => alarmBucket(a) === 'terbuka'
// at = waktu poll terakhir; dipakai sebagai "sekarang" untuk durasi (render tidak memanggil Date.now)

// Data server terakhir; project() menumpuk op tertunda di atasnya
let srv = { active: [] as Alarm[] }
type Landed = { active: Alarm[] }
const applyAlarm = (list: Alarm[], op: PendingOp): Alarm[] => {
  if (op.kind === 'alarm.ack') { const p = op.patch as { id: number; by: string }; return list.map((a) => (a.id === p.id && a.state === 'open' ? { ...a, state: 'ack', ack_by: p.by } : a)) }
  return list
}
// Satu sumber tampilan: setiap poll dan setiap op berubah lewat sini.
function project() {
  const ops = usePending.getState().ops
  useAlarms.setState({ active: overlay(srv.active, ops, applyAlarm) })
}
usePending.subscribe(project)

export const fetchAlarms = async (q: string) => {
  const r = authed(await fetch(`/api/alarms?${q}`))
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()) as Alarm[]
}
export async function refreshAlarms() {
  try {
    const active = await fetchAlarms('state=open,ack&limit=500')
    srv = { active }
    observe({ active } satisfies Landed, 'alarms')
    project()
    useAlarms.setState({ ok: true, at: Date.now() })
  } catch { useAlarms.setState({ ok: false }) }
}

// Gagal: toast dengan Coba lagi. Tampilan sudah kembali ke server; alasannya tampil di halaman
function watch(opId: string, label: string) {
  const off = usePending.subscribe((s) => {
    const op = s.ops.find((o) => o.id === opId)
    if (!op) return off()
    if (op.status !== 'failed') return
    off()
    toast.error(`${label}: ${op.error}`, { action: { label: 'Coba lagi', onClick: () => { op.retry(); watch(opId, label) } } })
  })
}

// Aksi editor: langsung tampil (ack ditandai dengan nama saya), request menyusul. Kembalikan id op
export function alarmAction(id: number, op: 'ack' = 'ack') {
  const opId = runOptimistic({
    domain: 'alarms',
    kind: `alarm.${op}`, target: `alarm:${id}`,
    patch: { id, by: useMe.getState().name },
    send: async (key) => {
      const r = authed(await fetch(`/api/alarms/${id}/ack`, { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': key }, body: '{}' }))
      void refreshAlarms()
      // Ack ulang: alarm sudah di-ack, anggap berhasil
      return r.status === 409 && /sudah (di-)?ack/.test(await r.clone().text()) ? new Response(null, { status: 204 }) : r
    },
    landed: (s: Landed) => {
      if (!Array.isArray(s?.active)) return false
      const a = s.active.find((x) => x.id === id)
      return !a || a.state !== 'open'
    },
  })
  watch(opId, 'Gagal menandai ditangani')
  return opId
}

let timer: ReturnType<typeof setInterval> | undefined
export function startAlarms() {
  if (timer) return
  void refreshAlarms()
  timer = setInterval(() => { if (!document.hidden) void refreshAlarms() }, 20_000)
}
