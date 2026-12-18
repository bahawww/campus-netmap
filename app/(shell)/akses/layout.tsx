import type { ReactNode } from 'react'
import { AccessRoute } from '../../../src/routes/routes'

// Halaman dipasang di layout segmen, bukan di [[...user]]/page.tsx: App Router me-remount page tiap nilai param berganti, sedangkan
// layout bertahan, jadi daftar panel terbelah (scroll, filter) tetap saat akses/:user berganti. Id dibaca dari usePathname().
export default function Layout({ children }: { children: ReactNode }) {
  return <><AccessRoute />{children}</>
}
