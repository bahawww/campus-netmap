'use client'

import dynamic from 'next/dynamic'
import { StrictMode } from 'react'

// Sama dengan src/main.tsx: theme (kelas .dark + variabel palet) harus terpasang sebelum App dirender.
// Diunduh paralel, bukan berurutan: App sendiri mengimpor theme, jadi theme tetap dievaluasi sebelum App; impor terpisah ini hanya penjamin.
// Geist Mono dimuat sejak awal supaya swap font tidak menggeser baris daftar (CLS).
const App = dynamic(async () => {
  document.fonts?.load('1em "Geist Mono Variable"').catch(() => undefined)
  const [, app] = await Promise.all([import('../../src/theme'), import('../../src/App')])
  return app
}, { ssr: false })

export function ClientOnly() {
  return <StrictMode><App /></StrictMode>
}
