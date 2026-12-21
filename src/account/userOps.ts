// Overlay optimistic untuk daftar pengguna: baris baru dan role baru tampil sebelum server menjawab. Sandi tidak ada di sini (hanya di closure kirim).
import type { PendingOp } from '../pending'
import type { Role } from './roles'

export interface UserPatch { username: string; name?: string; role: Role }
export interface UserRow { id: number; username: string; name: string; role: Role; disabled: number; created: number; last: number | null }

// id 0 = belum ada di server; key daftar memakai username
export const newUserRow = (p: UserPatch, at: number): UserRow => ({ id: 0, username: p.username, name: p.name ?? p.username, role: p.role, disabled: 0, created: at, last: null })

export function applyUserOp(list: UserRow[], op: PendingOp): UserRow[] {
  if (op.kind === 'peran') {
    const p = op.patch as UserPatch
    return list.map((u) => (u.username === p.username ? { ...u, role: p.role } : u))
  }
  if (op.kind === 'tambah') {
    const p = op.patch as UserPatch
    return list.some((u) => u.username === p.username) ? list : [...list, newUserRow(p, op.at)]
  }
  return list
}
