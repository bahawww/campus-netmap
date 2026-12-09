import { useState } from 'react'
import { planUplinks, fillPorts, portNo, type SkipReason } from '../../autoConnect'
import { fillLinkPorts, runAutoConnect, setLinksKind } from '../../cablingActions'
import { runAutoRoute } from '../../cableRouteActions'
import { useDataStore } from '../../dataStore'
import type { LinkKind } from '../../types'
import { Cable, Waypoints } from '../../icons'
import { hint, tools } from '../../ui'
import { Button } from './controls'
import { Segmented } from './controls'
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
                  <li key={i.a} className="py-0.5 text-(--color-fg)">
                    {name.get(i.a)} → <span className="font-title">{name.get(i.b)}</span>{i.portB && ` port ${portNo(i.portB)}`}
                    <small className="ml-1 text-(--color-muted)">≈{Math.round(i.meters)} m{!i.portB && ' · port belum diketahui'}</small>
                  </li>
                ))}
                {plan.items.length > PREVIEW && <li className="py-0.5 text-(--color-muted)">+{plan.items.length - PREVIEW} lagi</li>}
              </ul>
            )}
            {why.length > 0 && <p className={hint}>Dilewati: {why.map(([r, n]) => `${n} ${WHY[r]}`).join(' · ')}</p>}
            {plan.noPortData > 0 && <p className={hint}>{plan.noPortData} switch/router belum punya jumlah port: kabel dibuat tanpa nomor port. Isi jumlah port di Properti-nya untuk penomoran otomatis.</p>}
            <SwitchRow label="Rutekan lewat koridor" value={route} onChange={setRoute} />
            <Button variant="primary" size="sm" disabled={!plan.items.length} onClick={() => runAutoConnect(plan.items, route)}>Sambungkan ({plan.items.length})</Button>
        </Fold>
      )}
      {links.length >= 2 && (
        <Fold icon={Cable} label={`Ubah ${links.length} kabel`}>
            <Segmented label="Jenis semua kabel terpilih" value={kind} onChange={(k) => setLinksKind(ids, k)} size="sm" block options={KIND_OPTS} />
            <div className={tools}>
              <Button variant="secondary" size="md" onClick={() => routeLinks(ids, 'straight')}>Lurus</Button>
              <Button variant="secondary" size="md" onClick={() => routeLinks(ids, 'orth')}>Siku otomatis</Button>
              <Button variant="secondary" size="md" onClick={() => runAutoRoute(ids)}>Lewat koridor</Button>
            </div>
            <Button variant="secondary" size="md" disabled={!fillN} title="Port bebas terkecil di switch/perangkat yang jumlah portnya diisi" onClick={() => fillLinkPorts(ids)}>Isi port kosong ({fillN})</Button>
        </Fold>
      )}
    </>
  )
}
