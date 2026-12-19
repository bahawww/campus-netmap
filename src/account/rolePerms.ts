import { PERMS, ROLES, type Role } from './roles'

// Izin yang mulai di peran ini (tidak dimiliki peran di bawahnya). Viewer = dasar. Dipakai pemilih peran dan tab Peran di Akses.
export function ownPerms(r: Role) {
  const below = ROLES[ROLES.indexOf(r) - 1]
  return PERMS.filter((p) => p.roles.includes(r) && (!below || !p.roles.includes(below)))
}

// Ringkasan peran sekali baca (hi-fi Akses 18 Des): kop detail pengguna "Viewer · lihat saja" dan baris pemilih peran di ponsel
// ("+ ..." = yang ditambah dari peran di bawahnya). Isi mengikuti PERMS, bukan data cerita mockup.
export const ROLE_GIST: Record<Role, string> = {
  viewer: 'lihat saja',
  editor: 'tangani alarm dan edit peta',
  admin: 'kelola akun, versi, dan log audit',
}
export const ROLE_STEP: Record<Role, string> = {
  viewer: 'Lihat saja',
  editor: '+ konfirmasi alarm, edit peta',
  admin: '+ kelola akun, pulihkan versi, log audit',
}

// Kolom "Bagian" matriks izin: kelompok tiap izin menurut area aplikasi. Izin tanpa kelompok terdaftar jatuh ke "Lainnya".
const GROUP: Record<string, string> = {
  'Lihat peta, dashboard, dan laporan': 'Pantau',
  'Konfirmasi alarm dan atur pemeliharaan': 'Alarm',
  'Edit peta dan simpan versi': 'Peta',
  'Pulihkan versi peta': 'Peta',
  'Kelola akun pengguna': 'Akses',
  'Baca log audit keamanan': 'Akses',
}
export const permGroup = (label: string) => GROUP[label] ?? 'Lainnya'
