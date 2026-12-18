import { useState } from 'react'
import { planUplinks, fillPorts, portNo, type SkipReason } from '../../autoConnect'
import { fillLinkPorts, runAutoConnect, setLinksKind } from '../../cablingActions'
import { runAutoRoute } from '../../cableRouteActions'
import { useDataStore } from '../../dataStore'
import type { LinkKind } from '../../types'
import { Cable, Waypoints } from '../../icons'
import { Button, SegmentedControl, SegmentedControlItem } from '../../ui'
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
              <ul className="text-caption" aria-label="Rencana kabel">
                {plan.items.slice(0, PREVIEW).map((i) => (
                  <li key={i.a} className="text-fg" style={{ paddingBlock: 2 }}>
                    {name.get(i.a)} → <span className="font-title">{name.get(i.b)}</span>{i.portB && ` port ${portNo(i.portB)}`}
                    <small className="ml-1 text-muted">≈{Math.round(i.meters)} m{!i.portB && ' · port belum diketahui'}</small>
                  </li>
                ))}
                {plan.items.length > PREVIEW && <li className="text-muted" style={{ paddingBlock: 2 }}>+{plan.items.length - PREVIEW} lagi</li>}
              </ul>
            )}
            {why.length > 0 && <p className="text-caption leading-relaxed text-muted">Dilewati: {why.map(([r, n]) => `${n} ${WHY[r]}`).join(' · ')}</p>}
            {plan.noPortData > 0 && <p className="text-caption leading-relaxed text-muted">{plan.noPortData} switch/router belum punya jumlah port: kabel dibuat tanpa nomor port. Isi jumlah port di Properti-nya untuk penomoran otomatis.</p>}
            <SwitchRow label="Rutekan lewat koridor" value={route} onChange={setRoute} />
            <Button className="coarse:min-h-11" label={`Sambungkan (${plan.items.length})`} variant="primary" size="sm" isDisabled={!plan.items.length} onClick={() => runAutoConnect(plan.items, route)} />
        </Fold>
      )}
      {links.length >= 2 && (
        <Fold icon={Cable} label={`Ubah ${links.length} kabel`}>
            <SegmentedControl label="Jenis semua kabel terpilih" value={kind ?? ''} onChange={(k) => setLinksKind(ids, k as LinkKind)} size="sm" layout="fill">{KIND_OPTS.map((o) => <SegmentedControlItem key={o.value} value={o.value} label={o.label} />)}</SegmentedControl>
            <div className="my-2 flex flex-wrap gap-2">
              <Button className="min-w-0 flex-1 coarse:min-h-11" label="Lurus" variant="secondary" size="sm" onClick={() => routeLinks(ids, 'straight')} />
              <Button className="min-w-0 flex-1 coarse:min-h-11" label="Siku otomatis" variant="secondary" size="sm" onClick={() => routeLinks(ids, 'orth')} />
              <Button className="min-w-0 flex-1 coarse:min-h-11" label="Lewat koridor" variant="secondary" size="sm" onClick={() => runAutoRoute(ids)} />
            </div>
            <Button className="coarse:min-h-11" label={`Isi port kosong (${fillN})`} variant="secondary" size="sm" isDisabled={!fillN} tooltip="Port bebas terkecil di switch/perangkat yang jumlah portnya diisi" onClick={() => fillLinkPorts(ids)} />
        </Fold>
      )}
    </>
  )
}
