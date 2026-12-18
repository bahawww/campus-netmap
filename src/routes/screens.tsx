import { lazy, useState, type ComponentType } from 'react'
import { resolveRoute, type RouteName } from './table'

// Halaman dimuat malas lalu di-prefetch saat idle (AppRoot). Halaman yang chunk-nya sudah ada dirender langsung, bukan lewat React.lazy:
// lazy tetap suspend sekali pada render pertamanya, dan fallback (Shell + skeleton) ditahan React ~300 ms, jadi tiap halaman yang
// pertama dibuka berkedip skeleton di tengah transisi walau chunk-nya sudah terunduh.
export function page<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  let Ready: ComponentType<P> | undefined
  const preload = () => load().then((m) => { Ready = m.default; return m })
  const Lazy = lazy(preload)
  // Dipilih sekali per mount: berganti tipe di tengah jalan akan me-remount halaman dan membuang state-nya
  function Page(props: P) {
    const [C] = useState<ComponentType<P>>(() => Ready ?? Lazy)
    return <C {...props} />
  }
  return Object.assign(Page, { preload })
}

export const DigitalTwin = page(() => import('../screens/DigitalTwin'))
export const Overview = page(() => import('../screens/Overview'))
export const Devices = page(() => import('../screens/Devices'))
export const Access = page(() => import('../screens/Access'))
export const Account = page(() => import('../screens/Account'))
export const Monitoring = page(() => import('../screens/Monitoring'))
export const Alarms = page(() => import('../screens/Alarms'))
export const Laporan = page(() => import('../screens/Laporan'))
export const NotFound = page(() => import('./NotFound'))
// Urutan prefetch: yang paling sering dibuka dulu; DigitalTwin (maplibre 1 MB) terakhir supaya tidak berebut dengan render pertama
export const PAGES = [Overview, Devices, Monitoring, Laporan, Alarms, Access, Account, DigitalTwin, NotFound]

const SCREEN: Record<RouteName, { preload: () => Promise<unknown> }> = {
  overview: Overview, twin: DigitalTwin, devices: Devices, access: Access, account: Account, monitoring: Monitoring, alarms: Alarms, reports: Laporan,
}
/** Mulai unduh chunk halaman untuk jalur ini. Dipanggil ShellClient bersamaan dengan chunk AppRoot: tanpa ini urutannya berantai
 * HTML -> AppRoot -> halaman, karena modul rute baru dievaluasi saat AppRoot merender children. */
export function preloadScreen(pathname: string) {
  let r: ReturnType<typeof resolveRoute> = null
  try { r = resolveRoute(pathname) } catch { return } // segmen bersandi rusak: biarkan render biasa yang menanganinya
  void (r ? SCREEN[r.name] : NotFound).preload().catch(() => undefined) // gagal: React.lazy di page() mencoba lagi saat render
}
