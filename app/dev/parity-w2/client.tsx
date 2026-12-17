'use client'

import { useEffect, useMemo, useState } from 'react'
import { Theme } from '@astryxdesign/core/theme'
import { InternationalizationProvider } from '@astryxdesign/core/i18n'
import { LayerProvider } from '@astryxdesign/core/Layer'
import { idID } from '../../../src/astryx-id'
import { defaultThemeSlug, themes } from '../../../src/astryx-themes'
import { useTheme } from '../../../src/theme'
import { buildCases } from './cases'

// Pasangan Astryx | src/ui per kasus. data-case/data-side dibaca tes Playwright (e2e/parity-w2.spec.ts).
// ?mode=dark memasang kelas .dark (src/ui) dan mode Theme (Astryx) bersamaan, seperti App.tsx.
export function Parity() {
  const mode = useTheme((s) => s.mode)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const m = new URLSearchParams(location.search).get('mode')
    useTheme.getState().setMode(m === 'dark' ? 'dark' : 'light')
    setReady(true)
  }, [])
  const cases = useMemo(buildCases, [])
  if (!ready) return null
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={mode}>
      <InternationalizationProvider locale="id-ID" messages={{ 'id-ID': idID }}>
        <LayerProvider>
          <main data-ready style={{ padding: 16, minHeight: '100vh' }}>
            <h1 className="text-title font-title text-fg">Paritas Astryx vs src/ui (F2-W2)</h1>
            <div style={{ display: 'grid', gridTemplateColumns: 'max-content max-content max-content', columnGap: 24, rowGap: 8, alignItems: 'start' }}>
              {cases.map((c) => (
                <Row key={c.id} {...c} />
              ))}
            </div>
          </main>
        </LayerProvider>
      </InternationalizationProvider>
    </Theme>
  )
}

function Row({ id, states, w, astryx, ui }: ReturnType<typeof buildCases>[number]) {
  const cell = { width: w, padding: 8, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' } as const
  return (
    <>
      <code className="text-micro text-muted" style={{ alignSelf: 'center' }}>{id}</code>
      <div data-case={id} data-side="astryx" data-states={(states ?? []).join(' ')} style={cell}>{astryx}</div>
      <div data-case={id} data-side="ui" style={cell}>{ui}</div>
    </>
  )
}
