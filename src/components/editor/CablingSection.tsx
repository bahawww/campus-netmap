import { useState } from 'react'
import { planUplinks, fillPorts, portNo, type SkipReason } from '../../autoConnect'
import { fillLinkPorts, runAutoConnect, setLinksKind } from '../../cablingActions'
import { runAutoRoute } from '../../cableRouteActions'
import { useDataStore } from '../../dataStore'
import type { LinkKind } from '../../types'
import { Cable, Waypoints } from '../../icons'
import { Button } from '@astryxdesign/core/Button'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import * as stylex from '@stylexjs/stylex'
import { bp, c } from '../../styles/app.stylex'
import { fw, t } from '../../styles/ui'
import { kit } from '../../styles/kit'
import { type EditorCtx } from './ctx'
import { Fold, SwitchRow } from './kit'

const PREVIEW = 8
const WHY: Record<SkipReason, string> = { linked: 'sudah tersambung', router: 'router (tanpa hulu)', full: 'port perangkat penuh', none: 'tak ada switch/router berport kosong' }
const KIND_OPTS: { value: LinkKind; label: string }[] = [{ value: 'utp', label: 'UTP' }, { value: 'fiber', label: 'Fiber' }, { value: 'wireless', label: 'Nirkabel' }]

// Kabel cepat untuk pilihan: sambung perangkat tanpa uplink ke switch terdekat, dan ubah massal ≥2 kabel terpilih.
// Hanya tampil bila pilihannya cocok; dua-duanya terlipat bawaan supaya Properti tetap ringkas.
export default function CablingSection({ ctx }: { ctx: EditorCtx }) {
  const { data, selectedIds } = ctx
  const routeLinks = useDataStore((s) => s.routeLinks)
  const [route, setRoute] = useState(false)
  const plan = planUplinks(data, selectedIds)
  const wants = plan.items.length > 0 || plan.skipped.some((s) => s.reason === 'full' || s.reason === 'none')
  const sel = new Set(selectedIds)
  const links = data.links.filter((l) => sel.has(l.id))
  const ids = links.map((l) => l.id)
  if (!wants && links.length < 2) return null

  const name = new Map(data.devices.features.map((f) => [f.properties.id, f.properties.name]))
  const why = (Object.keys(WHY) as SkipReason[]).map((r) => [r, plan.skipped.filter((s) => s.reason === r).length] as const).filter(([, n]) => n)
  const kind = links.every((l) => l.kind === links[0]?.kind) ? links[0]?.kind ?? null : null
  const fillN = links.length >= 2 ? fillPorts(data, ids).length : 0

  return (
    <>
      {wants && (
        <Fold icon={Waypoints} label={`Sambung ke switch terdekat (${plan.items.length})`}>
            {plan.items.length > 0 && (
              <ul {...stylex.props(t.caption)} aria-label="Rencana kabel">
                {plan.items.slice(0, PREVIEW).map((i) => (
                  <li key={i.a} {...stylex.props(s.li, s.fg)}>
                    {name.get(i.a)} → <span {...stylex.props(fw.title)}>{name.get(i.b)}</span>{i.portB && ` port ${portNo(i.portB)}`}
                    <small {...stylex.props(s.meters)}>≈{Math.round(i.meters)} m{!i.portB && ' · port belum diketahui'}</small>
                  </li>
                ))}
                {plan.items.length > PREVIEW && <li {...stylex.props(s.li, s.muted)}>+{plan.items.length - PREVIEW} lagi</li>}
              </ul>
            )}
            {why.length > 0 && <p {...stylex.props(kit.hint)}>Dilewati: {why.map(([r, n]) => `${n} ${WHY[r]}`).join(' · ')}</p>}
            {plan.noPortData > 0 && <p {...stylex.props(kit.hint)}>{plan.noPortData} switch/router belum punya jumlah port: kabel dibuat tanpa nomor port. Isi jumlah port di Properti-nya untuk penomoran otomatis.</p>}
            <SwitchRow label="Rutekan lewat koridor" value={route} onChange={setRoute} />
            <Button xstyle={s.coarse} label={`Sambungkan (${plan.items.length})`} variant="primary" size="sm" isDisabled={!plan.items.length} onClick={() => runAutoConnect(plan.items, route)} />
        </Fold>
      )}
      {links.length >= 2 && (
        <Fold icon={Cable} label={`Ubah ${links.length} kabel`}>
            <SegmentedControl className="nm-coarse-kids" label="Jenis semua kabel terpilih" value={kind ?? ''} onChange={(k) => setLinksKind(ids, k as LinkKind)} size="sm" layout="fill">{KIND_OPTS.map((o) => <SegmentedControlItem key={o.value} value={o.value} label={o.label} />)}</SegmentedControl>
            <div {...stylex.props(kit.tools)}>
              <Button xstyle={s.toolsItem} label="Lurus" variant="secondary" size="md" onClick={() => routeLinks(ids, 'straight')} />
              <Button xstyle={s.toolsItem} label="Siku otomatis" variant="secondary" size="md" onClick={() => routeLinks(ids, 'orth')} />
              <Button xstyle={s.toolsItem} label="Lewat koridor" variant="secondary" size="md" onClick={() => runAutoRoute(ids)} />
            </div>
            <Button xstyle={s.coarse} label={`Isi port kosong (${fillN})`} variant="secondary" size="md" isDisabled={!fillN} tooltip="Port bebas terkecil di switch/perangkat yang jumlah portnya diisi" onClick={() => fillLinkPorts(ids)} />
        </Fold>
      )}
    </>
  )
}

const s = stylex.create({
  li: { paddingBlock: '0.125rem' },
  fg: { color: c.fg },
  muted: { color: c.muted },
  meters: { marginLeft: '0.25rem', color: c.muted },
  coarse: { minHeight: { default: null, [bp.coarse]: '2.75rem' } },
  toolsItem: { flex: 1, minHeight: { default: null, [bp.coarse]: '2.75rem' } },
})
