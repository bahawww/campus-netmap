'use client'

import { useEffect, useState } from 'react'
import { AstryxRoot, astryxKit } from '../../../src/devParity/astryxKit'
import { Scenario, type Kit } from './scenarios'

const SCENARIOS = ['popover-end', 'popover-start', 'popover-nonmodal', 'menu-end', 'menu-start', 'tooltip', 'toast', 'toast-phone', 'sheet-62', 'sheet-90', 'palette']

export function Parity({ scenario, lib }: { scenario: string; lib: 'astryx' | 'ui' }) {
  const [kit, setKit] = useState<Kit | null>(lib === 'astryx' ? (astryxKit as unknown as Kit) : null)
  useEffect(() => {
    if (lib === 'ui') void import('./uikit').then((m) => setKit(m.uiKit))
  }, [lib])
  if (scenario === 'index') {
    return <ul className="p-4">{SCENARIOS.flatMap((s) => (['astryx', 'ui'] as const).map((l) => <li key={s + l}><a href={`?s=${s}&lib=${l}`}>{s} / {l}</a></li>))}</ul>
  }
  if (!kit) return null
  return <AstryxRoot><Scenario id={scenario} kit={kit} /></AstryxRoot>
}
