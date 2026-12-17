'use client'

import dynamic from 'next/dynamic'
import { StrictMode } from 'react'

// Sama dengan src/main.tsx: theme (kelas .dark + variabel palet) harus terpasang sebelum App dirender.
// Geist Mono dimuat sejak awal supaya swap font tidak menggeser baris daftar (CLS).
const App = dynamic(async () => {
  await import('../../src/theme')
  document.fonts?.load('1em "Geist Mono Variable"').catch(() => undefined)
  return import('../../src/App')
}, { ssr: false })

export function ClientOnly() {
  return <StrictMode><App /></StrictMode>
}
