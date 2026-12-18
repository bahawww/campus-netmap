import type { ReactNode } from 'react'
import { ShellClient } from '../../src/routes/ShellClient'

// Dinamis, bukan prerender per jalur: tiap /perangkat/:id dan sejenisnya tidak ditulis ke .next/server (cache tumbuh tanpa batas di container)
export const dynamic = 'force-dynamic'

// Shell (sidebar, topbar, palette, navbar bawah) dipasang sekali di sini dan tidak remount antarhalaman
export default function ShellLayout({ children }: { children: ReactNode }) {
  return <ShellClient>{children}</ShellClient>
}
