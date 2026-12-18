'use client'

import { usePathname } from 'next/navigation'
import { Access, Account, Alarms, Devices, DigitalTwin, Laporan, Monitoring, NotFound, Overview } from './screens'
import { resolveRoute, trimPath, type RouteName } from './table'

// Komponen rute untuk app/(shell)/**. Jalur dibaca dari usePathname() (bukan store useRoute), jadi setelah popstate halaman dan
// id yang tampil selalu sama dengan URL. Modul ini hanya mengimpor halaman secara malas: aman dievaluasi di server.
function useMatch(name: RouteName) {
  const pathname = usePathname() ?? '/'
  const m = resolveRoute(pathname)
  return { pathname: trimPath(pathname), match: m?.name === name ? m : null }
}

export function NotFoundRoute() {
  const pathname = usePathname() ?? '/'
  return <NotFound path={trimPath(pathname)} />
}

export function OverviewRoute() {
  const { pathname, match } = useMatch('overview')
  return match ? <Overview /> : <NotFound path={pathname} />
}
export function DigitalTwinRoute() {
  const { pathname, match } = useMatch('twin')
  return match ? <DigitalTwin /> : <NotFound path={pathname} />
}
export function AccountRoute() {
  const { pathname, match } = useMatch('account')
  return match ? <Account /> : <NotFound path={pathname} />
}
export function MonitoringRoute() {
  const { pathname, match } = useMatch('monitoring')
  return match ? <Monitoring /> : <NotFound path={pathname} />
}
// Panel terbelah: daftar dan detail satu halaman; /perangkat -> /perangkat/:id tidak me-remount halaman (dipasang di layout segmen)
export function DevicesRoute() {
  const { pathname, match } = useMatch('devices')
  return match ? <Devices id={match.id} /> : <NotFound path={pathname} />
}
export function AccessRoute() {
  const { pathname, match } = useMatch('access')
  return match ? <Access user={match.id} /> : <NotFound path={pathname} />
}
export function AlarmsRoute() {
  const { pathname, match } = useMatch('alarms')
  return match ? <Alarms id={match.id} /> : <NotFound path={pathname} />
}
export function LaporanRoute() {
  const { pathname, match } = useMatch('reports')
  return match ? <Laporan building={match.id} /> : <NotFound path={pathname} />
}
