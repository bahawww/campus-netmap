import type { ReactNode } from 'react'
import { DevicesRoute } from '../../../src/routes/routes'

// Halaman dipasang di layout segmen, bukan di [[...id]]/page.tsx: App Router me-remount page tiap nilai param berganti, sedangkan
// layout bertahan, jadi daftar panel terbelah (scroll, filter) tetap saat perangkat/:id berganti. Id dibaca dari usePathname().
export default function Layout({ children }: { children: ReactNode }) {
  return <><DevicesRoute />{children}</>
}
