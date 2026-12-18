import { PERMS, ROLES, type Role } from './roles'

// Izin yang mulai di peran ini (tidak dimiliki peran di bawahnya). Viewer = dasar. Dipakai pemilih peran dan tab Peran di Akses.
export function ownPerms(r: Role) {
  const below = ROLES[ROLES.indexOf(r) - 1]
  return PERMS.filter((p) => p.roles.includes(r) && (!below || !p.roles.includes(below)))
}
