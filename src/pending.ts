import { create } from 'zustand'
import { useSync } from './collab'
import { uid } from './uid'

// Aksi optimistic: UI langsung berubah, request jalan di belakang. Server tetap penentu; overlay hanya tampilan.
export interface PendingOp<P = unknown> {
  id: string // juga Idempotency-Key: retry memakai id yang sama supaya server tidak menulis dua kali
  kind: string
  target: string
  domain?: string
  patch: P
  status: 'pending' | 'failed' // pending = terkirim atau antre, belum termuat di state server
  error?: string
  at: number
  sent: boolean // false = menunggu koneksi (antrean memori, hilang saat reload)
  retry: () => void
}

export interface RunOptions<P, S> {
  kind: string
  target: string
  domain?: string
  patch: P
  send: (idemKey: string) => Promise<Response>
  landed: (serverState: S) => boolean
}

const TIMEOUT = 60_000
interface Runner { domain?: string; send: (k: string) => Promise<Response>; landed: (s: unknown) => boolean; acked: boolean; timer?: ReturnType<typeof setTimeout> }
// Fungsi tidak masuk store (tidak serial); dipisah supaya store tetap berisi data murni
const runners = new Map<string, Runner>()

export const usePending = create<{ ops: PendingOp[] }>(() => ({ ops: [] }))

const patchOp = (id: string, p: Partial<PendingOp>) => usePending.setState((s) => ({ ops: s.ops.map((o) => (o.id === id ? { ...o, ...p } : o)) }))
const drop = (id: string) => {
  clearTimeout(runners.get(id)?.timer)
  runners.delete(id)
  usePending.setState((s) => ({ ops: s.ops.filter((o) => o.id !== id) }))
}

export function runOptimistic<P, S>({ kind, target, domain, patch, send, landed }: RunOptions<P, S>): string {
  const id = uid('op')
  runners.set(id, { domain, send, landed: landed as Runner['landed'], acked: false })
  const op: PendingOp<P> = { id, kind, target, ...(domain !== undefined ? { domain } : {}), patch, status: 'pending', at: Date.now(), sent: false, retry: () => retry(id) }
  usePending.setState((s) => ({ ops: [...s.ops, op as PendingOp] }))
  void flush()
  return id
}

function retry(id: string) {
  if (!runners.has(id)) return
  patchOp(id, { status: 'pending', error: undefined, sent: false })
  void flush()
}

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false
const next = () => usePending.getState().ops.find((o) => !o.sent && o.status === 'pending')
let flushing = false
// Berurutan: satu request selesai dulu baru yang berikutnya, supaya urutan aksi di server sama dengan urutan klik
async function flush() {
  if (flushing) return
  flushing = true
  try {
    while (!offline()) {
      const op = next()
      if (!op) break
      await sendOne(op)
    }
  } finally { flushing = false }
}

async function sendOne(op: PendingOp) {
  const r = runners.get(op.id)
  if (!r) return
  patchOp(op.id, { sent: true })
  clearTimeout(r.timer)
  r.timer = setTimeout(() => {
    const cur = usePending.getState().ops.find((o) => o.id === op.id)
    if (cur?.status === 'pending') drop(op.id) // macet: server dianggap benar
  }, TIMEOUT)
  let res: Response
  // Request yang tak pernah selesai tidak boleh menahan antrean: kalah balapan dengan batas waktu = gagal (bisa Coba lagi)
  let stallT: ReturnType<typeof setTimeout> | undefined
  const stall = new Promise<never>((_, no) => { stallT = setTimeout(() => no(new Error('Server tidak menjawab')), TIMEOUT) })
  try { res = await Promise.race([r.send(op.id), stall]) } catch (e) {
    // Browser offline: aksi kembali ke antrean dan dikirim saat tersambung lagi, bukan gagal
    if (offline()) { clearTimeout(r.timer); return patchOp(op.id, { sent: false }) }
    return patchOp(op.id, { status: 'failed', error: e instanceof Error ? e.message : 'Jaringan terputus' })
  }
  finally { clearTimeout(stallT) }
  if (!res.ok) return patchOp(op.id, { status: 'failed', error: await errorText(res) })
  r.acked = true // 2xx: tetap di overlay sampai poll memuat perubahannya (observe)
}

async function errorText(res: Response) {
  const t = await res.text().catch(() => '')
  try { const j = JSON.parse(t) as { message?: string; error?: string }; return j.message ?? j.error ?? (t || res.statusText) } catch { return t || res.statusText || `HTTP ${res.status}` }
}

// Dipanggil setiap poll dengan state server terbaru: op 2xx yang domain-nya cocok dan perubahannya sudah termuat dilepas
export function observe(serverState: unknown, domain?: string) {
  for (const op of usePending.getState().ops) {
    const r = runners.get(op.id)
    if (!r?.acked || op.status !== 'pending') continue
    if (r.domain !== domain) continue
    try {
      if (r.landed(serverState)) drop(op.id)
    } catch {
      // Abaikan error callback agar op lain tetap dievaluasi
    }
  }
}

// Daftar server + patch op yang masih pending; op failed tidak ikut (kembali ke keadaan server)
export function overlay<T>(server: T[], ops: PendingOp[], apply: (list: T[], op: PendingOp) => T[]): T[] {
  return ops.reduce((list, op) => (op.status === 'pending' ? apply(list, op) : list), server)
}

export const pendingCount = (s: { ops: PendingOp[] } = usePending.getState()) => s.ops.filter((o) => o.status === 'pending').length

// Antrean offline: kirim begitu tersambung lagi; peringatan keluar hanya selama ada yang belum terkirim
useSync.subscribe((s, prev) => { if (s.status === 'online' && prev.status !== 'online') void flush() })
if (typeof window !== 'undefined') window.addEventListener('online', () => void flush())
const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
let warning = false
usePending.subscribe((s) => {
  if (typeof window === 'undefined') return
  const want = s.ops.some((o) => !o.sent)
  if (want && !warning) window.addEventListener('beforeunload', warn)
  if (!want && warning) window.removeEventListener('beforeunload', warn)
  warning = want
})
