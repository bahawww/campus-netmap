import type { ReactNode } from 'react'
import { LaporanRoute } from '../../../src/routes/routes'

// Halaman dipasang di layout segmen, bukan di [[...building]]/page.tsx: App Router me-remount page tiap nilai param berganti, sedangkan
// layout bertahan, jadi daftar panel terbelah (scroll, filter) tetap saat laporan/:building berganti. Id dibaca dari usePathname().
export default function Layout({ children }: { children: ReactNode }) {
  return <><LaporanRoute />{children}</>
}
