'use client'

import dynamic from 'next/dynamic'
import { StrictMode, type ReactNode } from 'react'
import { preloadScreen } from './screens'

// Theme (kelas .dark + variabel palet) harus terpasang sebelum AppRoot dirender. Keduanya diunduh bersamaan (Shell juga mengimpor
// theme, jadi urutan evaluasi tetap theme dulu); AppRoot dirender setelah keduanya siap. Chunk halaman jalur ini ikut diunduh sekarang.
// Satu typeface (Inter Variable) dimuat sejak awal supaya swap font tidak menggeser tata letak (CLS).
const AppRoot = dynamic(async () => {
  preloadScreen(location.pathname)
  const root = import('./AppRoot')
  await import('../theme')
  document.fonts?.load('1em "Inter Variable"').catch(() => undefined)
  return root
}, { ssr: false })

export function ShellClient({ children }: { children: ReactNode }) {
  return <StrictMode><AppRoot>{children}</AppRoot></StrictMode>
}
