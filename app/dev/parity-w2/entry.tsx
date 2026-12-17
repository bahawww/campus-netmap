'use client'

import dynamic from 'next/dynamic'

// src/theme.ts menyentuh document saat dimuat: hanya klien.
const Parity = dynamic(() => import('./client').then((m) => m.Parity), { ssr: false })

export function ParityEntry() {
  return <Parity />
}
