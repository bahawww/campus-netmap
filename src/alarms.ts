import { create } from 'zustand'
import { useMe } from './collab'
import { useDataStore } from './dataStore'
import { authed } from './live'
import { observe, overlay, runOptimistic, usePending, type PendingOp } from './pending'
import { toast } from './toast'
import { alarmBucket } from './alarmCounts'

// Alarm aktif (open + ack) dari /api/alarms, dipoll sendiri (bukan lewat /api/status: poll itu berhenti saat sumber metrik dummy)
export type AlarmState = 'open' | 'ack' | 'resolved'
export interface Alarm { id: number; device: string; name: string; kind: string; opened: number; state: AlarmState; ack_by: string | null; ack_at: number | null; resolved_at: number | null; note: string | null; suppressed: number; parent: number | null; escalations: number }
// Window maintenance (server/maintenance.ts): aktif + terjadwal, dan id perangkat yang sedang maintenance (peta tidak memerahkannya)
export interface MaintWindow { id: number; title: string; start: number; end: number; scope: 'device' | 'building' | 'all'; target: string | null; created_by: string | null; created: number }
// useAlarms berisi data server + overlay op tertunda; selector membacanya langsung
export const useAlarms = create<{ active: Alarm[]; ok: boolean; at: number; windows: MaintWindow[]; maint: string[] }>(() => ({ active: [], ok: false, at: 0, windows: [], maint: [] }))
/** Badge dan hitungan: alarm yang diredam maintenance dan alarm anak (terdampak akar, parent terisi) tidak dihitung */
export const isOpen = (a: Pick<Alarm, 'state' | 'suppressed' | 'parent'>) => alarmBucket(a) === 'terbuka'
// at = waktu poll terakhir; dipakai sebagai "sekarang" untuk durasi (render tidak memanggil Date.now)

// Data server terakhir; project() menumpuk op tertunda di atasnya
let srv = { active: [] as Alarm[], windows: [] as MaintWindow[], maint: [] as string[] }
type Landed = { active: Alarm[]; windows: MaintWindow[] }
const same = (a: MaintWindow, b: MaintWindow) => a.title === b.title && a.start === b.start && a.end === b.end
const live = (w: MaintWindow, t: number) => w.start <= t && t < w.end
// Perangkat yang tercakup window, sama dengan server/maintenance.ts (all, device, building)
const devicesOf = (w: Pick<MaintWindow, 'scope' | 'target'>) => {
  const feats = useDataStore.getState().data?.devices.features ?? []
  return w.scope === 'all' ? feats.map((f) => f.properties.id) : w.scope === 'device' ? [w.target ?? ''] : feats.filter((f) => f.properties.building === w.target).map((f) => f.properties.id)
}
const applyAlarm = (list: Alarm[], op: PendingOp): Alarm[] => {
  if (op.kind === 'alarm.ack') { const p = op.patch as { id: number; by: string }; return list.map((a) => (a.id === p.id && a.state === 'open' ? { ...a, state: 'ack', ack_by: p.by } : a)) }
  if (op.kind === 'alarm.note') { const p = op.patch as { id: number; note: string }; return list.map((a) => (a.id === p.id ? { ...a, note: p.note } : a)) }
  return list
}
const applyWindow = (list: MaintWindow[], op: PendingOp): MaintWindow[] => {
  if (op.kind === 'maint.create') { const w = (op.patch as { w: MaintWindow }).w; return list.some((x) => same(x, w)) ? list : [...list, w] }
  if (op.kind === 'maint.remove') { const id = (op.patch as { id: number }).id; return list.filter((w) => w.id !== id) }
  return list
}
// Satu sumber tampilan: setiap poll dan setiap op berubah lewat sini. Maintenance: perangkat window baru langsung dihitung, window yang dihapus lepas kecuali masih ditutupi window lain
function project() {
  const ops = usePending.getState().ops
  const t = Date.now()
  const windows = overlay(srv.windows, ops, applyWindow)
  const maint = new Set(srv.maint)
  for (const op of ops) {
    if (op.status !== 'pending') continue
    if (op.kind === 'maint.create') { const w = (op.patch as { w: MaintWindow }).w; if (live(w, t)) devicesOf(w).forEach((d) => maint.add(d)) }
    if (op.kind === 'maint.remove') {
      const w = srv.windows.find((x) => x.id === (op.patch as { id: number }).id)
      if (w && live(w, t)) for (const d of devicesOf(w)) if (!windows.some((x) => live(x, t) && devicesOf(x).includes(d))) maint.delete(d)
    }
  }
  useAlarms.setState({ active: overlay(srv.active, ops, applyAlarm), windows, maint: [...maint] })
}
usePending.subscribe(project)
useDataStore.subscribe(project)

export const fetchAlarms = async (q: string) => {
  const r = authed(await fetch(`/api/alarms?${q}`))
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()) as Alarm[]
}
export async function refreshAlarms() {
  try {
    const [active, m] = await Promise.all([fetchAlarms('state=open,ack&limit=500'), fetch('/api/maintenance').then(authed).then((r) => (r.ok ? r.json() : null)) as Promise<{ windows: MaintWindow[]; devices: string[] } | null>])
    srv = { active, windows: m?.windows ?? srv.windows, maint: m?.devices ?? srv.maint }
    observe({ active, windows: srv.windows } satisfies Landed)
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

let tmpId = 0 // id sementara window buatan klien: negatif, tidak bentrok dengan id server
// Buat (body) atau hapus (id) window maintenance. Langsung tampil; kembalikan id op
export function maintAction(op: { create: Omit<MaintWindow, 'id' | 'created_by' | 'created'> } | { remove: number }) {
  if ('create' in op) {
    const w: MaintWindow = { ...op.create, id: --tmpId, created_by: useMe.getState().name, created: Date.now() }
    const id = runOptimistic({
      kind: 'maint.create', target: `maint:${w.id}`, patch: { w },
      send: async (key) => {
        const r = authed(await fetch('/api/maintenance', { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(op.create) }))
        void refreshAlarms()
        return r
      },
      landed: (s: Landed) => s.windows.some((x) => same(x, w)),
    })
    watch(id, 'Gagal menjadwalkan maintenance')
    return id
  }
  const { remove } = op
  const id = runOptimistic({
    kind: 'maint.remove', target: `maint:${remove}`, patch: { id: remove },
    send: async (key) => {
      const r = authed(await fetch(`/api/maintenance/${remove}`, { method: 'DELETE', headers: { 'Idempotency-Key': key } }))
      void refreshAlarms()
      return r.status === 404 ? new Response(null, { status: 204 }) : r // sudah hilang = sudah terhapus
    },
    landed: (s: Landed) => !s.windows.some((w) => w.id === remove),
  })
  watch(id, 'Gagal menghapus window')
  return id
}
// Aksi editor: langsung tampil (ack ditandai dengan nama saya), request menyusul. Kembalikan id op
export function alarmAction(id: number, op: 'ack' | 'note', body: { note?: string } = {}) {
  const opId = runOptimistic({
    kind: `alarm.${op}`, target: `alarm:${id}`,
    patch: op === 'ack' ? { id, by: useMe.getState().name } : { id, note: body.note ?? '' },
    send: async (key) => {
      const r = authed(await fetch(`/api/alarms/${id}/${op}`, { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(body) }))
      void refreshAlarms()
      // Ack ulang: alarm sudah di-ack, anggap berhasil
      return op === 'ack' && r.status === 409 && /sudah (di-)?ack/.test(await r.clone().text()) ? new Response(null, { status: 204 }) : r
    },
    landed: (s: Landed) => {
      const a = s.active.find((x) => x.id === id)
      return op === 'ack' ? !a || a.state !== 'open' : !a || a.note === body.note
    },
  })
  watch(opId, op === 'ack' ? 'Gagal menandai ditangani' : 'Gagal menyimpan catatan')
  return opId
}

let timer: ReturnType<typeof setInterval> | undefined
export function startAlarms() {
  if (timer) return
  void refreshAlarms()
  timer = setInterval(() => { if (!document.hidden) void refreshAlarms() }, 20_000)
}
