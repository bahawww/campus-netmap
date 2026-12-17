'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { CASES, type Kit } from './cases'

// Kerangka bersama dua rute: palet + kelas .dark dari src/theme (sama dengan App), lalu semua kasus dalam kolom 432 px.
export function Frame({ kit, wrap }: { kit: Kit; wrap: (children: ReactNode, dark: boolean) => ReactNode }) {
  const [dark, setDark] = useState<boolean | null>(null)
  useEffect(() => { import('../../../src/theme').then(({ useTheme }) => { setDark(useTheme.getState().dark); useTheme.subscribe((s) => setDark(s.dark)) }) }, [])
  if (dark === null) return null
  const only = new URLSearchParams(location.search).get('only') // satu kasus per halaman: tanpa gulir, popup tidak bergeser
  return wrap(
    <div style={{ padding: 16, width: 432, display: 'flex', flexDirection: 'column', gap: 24, background: 'var(--color-background-body)' }}>
      {CASES.filter((c) => !only || c.id === only).map((c) => <div key={c.id} data-case={c.id}>{c.render(kit)}</div>)}
    </div>,
    dark,
  )
}
