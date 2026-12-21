// Tabel rute aplikasi (app/(shell)/**). Rute bertanda detail menerima tepat satu segmen tambahan (/perangkat/:id); segmen lebih
// dari satu, atau segmen pada rute tanpa detail, menampilkan "Halaman tidak ditemukan" seperti router lama.
export const ROUTES = {
  overview: { base: '/', detail: false },
  twin: { base: '/digital-twin', detail: false },
  devices: { base: '/perangkat', detail: true },
  access: { base: '/akses', detail: true },
  account: { base: '/akun', detail: false },
  monitoring: { base: '/pemantauan', detail: false },
  alarms: { base: '/alarm', detail: true },
  reports: { base: '/laporan', detail: true },
} as const
export type RouteName = keyof typeof ROUTES

export const trimPath = (p: string) => p.replace(/\/+$/, '') || '/'

/** Segmen detail mentah (masih tersandi) di bawah base, `null` bila jalur bukan milik base atau segmennya lebih dari satu. */
export function detailSegment(pathname: string, base: string): { raw?: string } | null {
  const path = trimPath(pathname)
  if (path === base) return {}
  if (base === '/' || !path.startsWith(`${base}/`)) return null
  const rest = path.slice(base.length + 1)
  return rest && !rest.includes('/') ? { raw: rest } : null
}

/** Rute yang cocok dengan jalur beserta id terdekode (decodeURIComponent, sama dengan router lama), atau null (tidak ditemukan). */
export function resolveRoute(pathname: string): { name: RouteName; id?: string } | null {
  for (const name of Object.keys(ROUTES) as RouteName[]) {
    const r = ROUTES[name]
    const d = detailSegment(pathname, r.base)
    if (!d || (d.raw !== undefined && !r.detail)) continue
    if (d.raw === undefined) return { name }
    try {
      return { name, id: decodeURIComponent(d.raw) }
    } catch {
      return null
    }
  }
  return null
}
