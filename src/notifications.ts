import { create } from 'zustand'
import { useAlarms } from './alarms'
import { authed } from './live'

// Lonceng topbar. Diambil ulang tiap poll alarm selesai, jadi tidak ada timer kedua.
// Bentuk sama dengan Notif di server/notifications.ts (file itu memakai API Node, tidak bisa diimpor aplikasi)
export interface Notif {
  id: number; t: number; kind: 'alarm' | 'mention' | 'system'; title: string; body: string | null; device: string | null; alarm_id: number | null
  read: boolean; snoozed: number | null; state: 'open' | 'ack' | 'resolved' | null; critical: boolean; affected: number; where: string | null
}
export interface Channels { telegram: boolean; email: boolean; quiet: string | null }
export const useNotifications = create<{ items: Notif[]; channels: Channels | null }>(() => ({ items: [], channels: null }))

export async function refreshNotifications() {
  try {
    const r = authed(await fetch('/api/notifications'))
    if (!r.ok) return
    const v = (await r.json()) as { items?: unknown; channels?: Channels }
    if (Array.isArray(v.items)) useNotifications.setState({ items: v.items as Notif[], channels: v.channels ?? null })
  } catch { /* jaringan putus: daftar lama tetap tampil, dicoba lagi di poll berikutnya */ }
}

const patch = (ids: number[] | 'all', p: Partial<Notif>) =>
  useNotifications.setState((s) => ({ items: s.items.map((n) => (ids === 'all' || ids.includes(n.id) ? { ...n, ...p } : n)) }))
const post = async (url: string, body: object) => {
  try { authed(await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })) } catch { /* poll berikutnya menampilkan keadaan server */ }
  await refreshNotifications()
}

export function markRead(ids: number[] | 'all') {
  patch(ids, { read: true })
  void post('/api/notifications/read', ids === 'all' ? { all: true } : { ids })
}
export function snooze(id: number) {
  patch([id], { snoozed: Date.now() + 3_600_000 })
  void post(`/api/notifications/${id}/snooze`, {})
}

let started = false
export function startNotifications() {
  if (started) return
  started = true
  void refreshNotifications()
  // Poll alarm pertama (at 0 -> t) sudah tercakup fetch awal di atas; hanya poll berikutnya yang menyegarkan
  useAlarms.subscribe((s, prev) => { if (prev.at !== 0 && s.at !== prev.at) void refreshNotifications() })
}

/** Perlu tindakan: alarm yang belum ditangani siapa pun dan tidak sedang ditunda. Status alarm memakai yang sudah optimistis. */
/** Judul tampilan: 'Router 14 mati' dibaca seperti '14 router mati'; nama perangkat dipisah dari kata status ('Router 14: Mati'). */
export const notifTitle = (n: Pick<Notif, 'kind' | 'title'>) =>
  n.kind === 'alarm' ? n.title.replace(/ (mati|pulih)$/, (_, w: string) => (w === 'mati' ? ': Mati' : ': Pulih')) : n.title

export const needsAction = (n: Notif, active: { id: number; state: string }[]) =>
  n.kind === 'alarm' && n.snoozed === null && (active.find((a) => a.id === n.alarm_id)?.state ?? n.state) === 'open'
