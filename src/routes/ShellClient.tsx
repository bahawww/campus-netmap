'use client'

import dynamic from 'next/dynamic'
import { StrictMode, type ReactNode } from 'react'

// Theme (kelas .dark + variabel palet) harus terpasang sebelum AppRoot dirender.
// Geist Mono dimuat sejak awal supaya swap font tidak menggeser baris daftar (CLS).
const AppRoot = dynamic(async () => {
  await import('../theme')
  document.fonts?.load('1em "Geist Mono Variable"').catch(() => undefined)
  return import('./AppRoot')
}, { ssr: false })

export function ShellClient({ children }: { children: ReactNode }) {
  return <StrictMode><AppRoot>{children}</AppRoot></StrictMode>
}
