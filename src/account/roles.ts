// Peran akun: label, nada badge, deskripsi, dan izin. Satu sumber untuk Akses, Akun saya, dan sidebar.
import type { Role } from '../collab'
import type { Tone } from '../formwork/styles'

export type { Role }

// Nada lama dipetakan ke varian Badge Astryx (accent = info, biru brand yang dipakai jarang)
export const toneVariant = (t: Tone): 'info' | 'success' | 'warning' | 'error' | 'neutral' => (t === 'accent' ? 'info' : t)

export const ROLES: readonly Role[] = ['viewer', 'editor', 'admin']

export const ROLE: Record<Role, { tone: Tone; label: string; desc: string }> = {
  viewer: { tone: 'neutral', label: 'Viewer', desc: 'Melihat peta, dashboard, dan laporan. Tidak bisa mengubah apa pun.' },
  editor: { tone: 'success', label: 'Editor', desc: 'Menangani alarm, menjadwalkan pemeliharaan, dan mengedit peta.' },
  admin: { tone: 'accent', label: 'Admin', desc: 'Semua izin Editor, ditambah kelola akun, pulihkan versi, dan baca log audit.' },
}

export const PERMS: readonly { label: string; roles: readonly Role[] }[] = [
  { label: 'Lihat peta, dashboard, dan laporan', roles: ['viewer', 'editor', 'admin'] },
  { label: 'Konfirmasi alarm dan atur pemeliharaan', roles: ['editor', 'admin'] },
  { label: 'Edit peta dan simpan versi', roles: ['editor', 'admin'] },
  { label: 'Pulihkan versi peta', roles: ['admin'] },
  { label: 'Kelola akun pengguna', roles: ['admin'] },
  { label: 'Baca log audit keamanan', roles: ['admin'] },
]

// Sandi awal acak 14 karakter tanpa huruf yang mirip (0/O, 1/l/I), dari crypto.getRandomValues.
const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export function randomPassword(len = 14) {
  const buf = new Uint32Array(len)
  crypto.getRandomValues(buf)
  return Array.from(buf, (n) => ALPHABET[n % ALPHABET.length]).join('')
}

// Saran username dari nama tampil: huruf kecil, spasi jadi titik, hanya [a-z0-9._-].
export function usernameFrom(name: string) {
  return name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '').slice(0, 32)
}
