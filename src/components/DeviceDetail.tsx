import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Check, Copy, Focus, PencilRuler, QrCode, Route, ZapOff } from '../icons'
import type { Data } from '../dataStore'
import { buildGraph, impactOf, shortestPath, useAnalysis } from '../analysis'
import { canEdit, useMe } from '../collab'
import { linkMeta } from '../links'
import { effStatus, fmtAgo, useLive, useLiveFull } from '../live'
import { useMapStore } from '../store'
import type { DeviceProps, DeviceType } from '../types'
import { DeviceHistory, rowBtn } from './Insights'
import { ListRow, Meta } from './Row'
import PortGrid from './PortGrid'
import { LazyRackElevation } from './RackSection'
import StatusSwitch from './StatusSwitch'
import { formatRackSummary, rackName } from '../rack'
import { cx, hint, label, select as selectCls } from '../ui'
import DeviceIcon from './DeviceIcon'
import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { DeviceStatus } from './DeviceStatus'
import { toast } from '../toast'
import { floorLabel as floorLabelOf, floorName } from '../dataUtil'
import { devicePath, onLinkClick } from '../router'
import { unit } from '../format'

const TYPE_LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', ap: 'Access point', server: 'Server' }

interface DeviceDetailProps {
  device: DeviceProps
  data: Data
  onBack: () => void
  onEdit?: (id: string) => void
  onPreloadEditor?: () => void
}

export default function DeviceDetail({ device, data, onBack, onEdit, onPreloadEditor }: DeviceDetailProps) {
  const live = useLiveFull()
  const enabled = useLive((s) => s.enabled)
  const role = useMe((s) => s.role)
  const select = useMapStore((s) => s.select)
  const requestFocus3d = useMapStore((s) => s.requestFocus3d)
  const hl = useAnalysis((s) => s.hl)
  const setHl = useAnalysis((s) => s.set)
  const pathFrom = useAnalysis((s) => s.pathFrom)
  const pathTo = useAnalysis((s) => s.pathTo)
  const setPathFrom = useAnalysis((s) => s.setPathFrom)
  const setPathTo = useAnalysis((s) => s.setPathTo)
  const setImpactId = useAnalysis((s) => s.setImpactId)

  const [copied, setCopied] = useState<'ip' | 'mac' | 'qr' | null>(null)
  const copyTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(copyTimer.current), [])

  // writeText hanya ada di konteks aman (https/localhost); di http biasa pakai textarea tersembunyi + execCommand
  const writeClip = async (text: string) => {
    try { await navigator.clipboard.writeText(text); return true } catch { /* coba cadangan */ }
    const ta = document.createElement('textarea')
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'
    document.body.appendChild(ta); ta.select()
    try { return document.execCommand('copy') } catch { return false } finally { ta.remove() }
  }
  const copyText = async (kind: 'ip' | 'mac' | 'qr', text: string) => {
    if (!(await writeClip(text))) { toast.error('Gagal menyalin ke clipboard.'); return }
    setCopied(kind)
    toast.success(`${kind.toUpperCase()} disalin ke clipboard.`)
    clearTimeout(copyTimer.current)
    copyTimer.current = setTimeout(() => setCopied((cur) => (cur === kind ? null : cur)), 1500)
  }

  const building = data.buildings.find((b) => b.id === device.building)
  const locationText = `${building?.name ?? device.building} · ${floorName(building, device.level)}${device.room ? ` · ${device.room}` : ''}`

  const st = effStatus(device, live)
  const liveEntry = device.sim ? undefined : live[device.id]
  const names = useMemo(() => Object.fromEntries(data.devices.features.map((f) => [f.properties.id, f.properties.name])), [data.devices])

  const devMap = useMemo(() => new Map(data.devices.features.map((f) => [f.properties.id, f])), [data.devices])
  const devFeature = devMap.get(device.id)
  const floorLabel = (p: { building: string; level: number }) => floorLabelOf(data.buildings, p, true)

  const neighbors = useMemo(() => {
    return data.links.flatMap((l) => {
      if (l.a !== device.id && l.b !== device.id) return []
      const peerId = l.a === device.id ? l.b : l.a
      const peerFeature = devMap.get(peerId)
      if (!peerFeature) return []
      const myPort = l.a === device.id ? l.portA : l.portB
      const peerPort = l.a === device.id ? l.portB : l.portA
      const meta = devFeature ? linkMeta(l, devFeature, peerFeature) : null
      return [{ link: l, peer: peerFeature.properties, myPort, peerPort, meta }]
    })
  }, [data.links, device.id, devFeature, devMap])

  const runImpact = () => {
    const g = buildGraph(data.devices, data.links)
    const imp = impactOf(g, data.devices, [device.id])
    setImpactId(device.id)
    setHl({ kind: 'impact', devices: [device.id, ...imp.affected], links: imp.lostLinks, source: device.id })
  }

  // Jalur dari perangkat ini: tombol membuka pilihan tujuan di bawahnya, memilih tujuan langsung menyorot jalur
  const pathOpen = pathFrom === device.id
  const togglePath = () => {
    setPathFrom(pathOpen ? '' : device.id)
    setPathTo('')
    if (hl?.kind === 'path') setHl(null)
  }
  const pathTargets = useMemo(() => data.devices.features.map((f) => f.properties).filter((d) => d.id !== device.id).sort((x, y) => x.name.localeCompare(y.name)), [data.devices, device.id])
  const path = useMemo(() => (pathOpen && pathTo ? shortestPath(buildGraph(data.devices, data.links), device.id, pathTo) : null), [pathOpen, pathTo, data.devices, data.links, device.id])
  const pickPathTo = (id: string) => {
    setPathTo(id)
    const p = id ? shortestPath(buildGraph(data.devices, data.links), device.id, id) : null
    setHl(p ? { kind: 'path', devices: p.nodes, links: p.links } : null)
  }
  const nameOf = (id: string) => data.devices.features.find((f) => f.properties.id === id)?.properties.name ?? id

  const qrUrl = `${location.origin}/d/${encodeURIComponent(device.id)}`

  return (
    <div className="space-y-3 text-body">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex -ml-1.5"><Button label="Kembali" variant="ghost" size="sm" icon={<ArrowLeft aria-hidden="true" className="size-4 shrink-0" />} onClick={onBack} /></span>
        <div className="flex items-center gap-1">
          <Button label="Salin tautan QR perangkat" variant="secondary" size="sm" tooltip="Salin tautan QR perangkat" icon={copied === 'qr' ? <Check aria-hidden="true" className="size-4 shrink-0 text-(--color-success)" /> : <QrCode aria-hidden="true" className="size-4" />} onClick={() => copyText('qr', qrUrl)}>{copied === 'qr' ? 'Tersalin' : 'QR'}</Button>
          {canEdit(role) && onEdit && (
            <Button label="Edit" variant="secondary" size="sm" icon={<PencilRuler aria-hidden="true" className="size-4 shrink-0" />} onPointerEnter={onPreloadEditor} onFocus={onPreloadEditor} onClick={() => onEdit(device.id)} />
          )}
        </div>
      </div>

      <section className="rounded-ctl bg-(--color-surface) p-3">
        <div className="flex items-start gap-2">
          <DeviceIcon type={device.type} className="mt-1 size-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="min-w-0 truncate text-title font-title text-(--color-fg)" title={device.name}>{device.name}</h2>
              <Badge variant="neutral" label={TYPE_LABEL[device.type]} />
            </div>
            <p className="mt-0.5 truncate text-caption text-(--color-muted)" title={locationText}>{locationText}</p>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-caption tabular-nums">
          {st === 'none'
            ? <DeviceStatus tone="unknown" label="Tidak dipantau" />
            : <DeviceStatus tone={st} />}
          <span className="text-(--color-muted)">
            {device.sim
              ? '(simulasi)'
              : liveEntry
                ? `${liveEntry.status === 'up' && liveEntry.rtt !== undefined ? `${liveEntry.rtt} ms · ` : ''}sejak ${fmtAgo(liveEntry.since)}`
                : 'belum ada hasil ping'}
          </span>
        </div>

        {enabled && <DeviceHistory id={device.id} name={device.name} layout="grid" />}

        {canEdit(role) && (
          <div className="mt-3 rule-t pt-2">
            <div className="text-micro font-title text-(--color-muted)">Simulasi status</div>
            <StatusSwitch dev={device} />
          </div>
        )}
      </section>

      <Button
        href={devicePath(device.id)}
        label="Buka halaman perangkat"
        variant="primary"
        size="sm"
        width="100%"
        endContent={<ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />}
        onClick={(e) => onLinkClick(e)}
      />

      <section className="rule-t pt-3 text-caption">
        <dl className="divide-rule [&>div]:min-h-8 [&>div]:py-1">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-(--color-muted)">IP</dt>
            <dd className="flex min-w-0 items-center gap-1">
              <code className="truncate font-mono text-(--color-fg)">{device.ip || '–'}</code>
              {device.ip && (
                <IconButton label="Salin IP" variant="ghost" size="sm" icon={copied === 'ip' ? <Check aria-hidden="true" className="size-4 shrink-0 text-(--color-success)" /> : <Copy aria-hidden="true" className="size-4" />} onClick={() => copyText('ip', device.ip)} />
              )}
            </dd>
          </div>
          {device.mac && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-(--color-muted)">MAC</dt>
              <dd className="flex min-w-0 items-center gap-1">
                <code className="truncate font-mono text-(--color-fg)">{device.mac}</code>
                <IconButton label="Salin MAC" variant="ghost" size="sm" icon={copied === 'mac' ? <Check aria-hidden="true" className="size-4 shrink-0 text-(--color-success)" /> : <Copy aria-hidden="true" className="size-4" />} onClick={() => copyText('mac', device.mac!)} />
              </dd>
            </div>
          )}
          {device.model && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-(--color-muted)">Model</dt>
              <dd className="truncate text-right text-(--color-fg)" title={device.model}>{device.model}</dd>
            </div>
          )}
          {rackName(device) && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-(--color-muted)">Rak</dt>
              <dd className="truncate text-right text-(--color-fg) tabular-nums">{formatRackSummary(device)}</dd>
            </div>
          )}
          {device.type === 'ap' && device.txPower !== undefined && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-(--color-muted)">Daya pancar</dt>
              <dd className="text-(--color-fg) tabular-nums">{device.txPower} dBm</dd>
            </div>
          )}
          {device.poeDrawW !== undefined && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-(--color-muted)">Daya PoE</dt>
              <dd className="text-(--color-fg) tabular-nums">{device.poeDrawW} W</dd>
            </div>
          )}
          {device.notes && (
            <div className="text-(--color-muted)">{device.notes}</div>
          )}
        </dl>
      </section>

      <section className="space-y-1.5 rule-t pt-3">
        <div className="flex flex-wrap gap-1.5 [&>*]:grow">
          <Button label="Fokus 3D" variant="secondary" size="sm" icon={<Focus aria-hidden="true" className="size-4 shrink-0" />} onClick={() => requestFocus3d(device.id)} />
          <Button label="Jalur dari sini" variant={pathOpen ? 'primary' : 'secondary'} size="sm" icon={<Route aria-hidden="true" className="size-4 shrink-0" />} onClick={togglePath} />
          <Button label="Cek dampak mati" variant="secondary" size="sm" icon={<ZapOff aria-hidden="true" className="size-4 shrink-0" />} onClick={runImpact} />
        </div>
        {hl?.kind === 'impact' && hl.source === device.id && (
          <div className="flex items-center justify-between gap-2 rounded-card border border-(--color-error)/40 bg-(--color-surface-error) px-2.5 py-1.5 text-caption text-(--color-error) tabular-nums">
            <span>Memutus {Math.max(0, hl.devices.length - 1)} perangkat · {hl.links.length} kabel</span>
            <Button label="Hapus" variant="destructive" size="sm" onClick={() => setHl(null)} />
          </div>
        )}
        {pathOpen && (
          <div>
            <label className={cx(label, 'mt-0')}>Jalur ke
              <select className={selectCls} value={pathTo} onChange={(e) => pickPathTo(e.target.value)}>
                <option value="">(pilih perangkat tujuan)</option>
                {pathTargets.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
            {pathTo && (path
              ? <p className={cx(hint, 'my-1.5 tabular-nums')}><strong className="font-title text-(--color-fg)">{unit(path.meters, 'm', 1)}</strong> · {path.links.length} kabel · {path.nodes.map(nameOf).join(' → ')}</p>
              : <p className={cx(hint, 'my-1.5')}>Tidak ada jalur kabel antara keduanya.</p>)}
          </div>
        )}
      </section>

      <PortGrid dev={device} links={data.links} names={names} devices={data.devices.features} />

      {rackName(device) && (
        <section className="rule-t pt-3">
          <LazyRackElevation
            building={device.building}
            rack={rackName(device)}
            devices={data.devices.features.map((f) => f.properties)}
            links={data.links}
            selectedId={device.id}
            onSelect={(d) => select(d.id, d.level, d.building)}
          />
        </section>
      )}

      <section className="rule-t pt-3">
        <h3 className="mb-1.5 text-micro font-title text-(--color-muted) tabular-nums">Tersambung ({neighbors.length})</h3>
        {neighbors.length === 0 ? (
          <p className={hint}>Belum tersambung ke perangkat lain.</p>
        ) : (
          <div className="-mx-2 divide-rule">
            {neighbors.map(({ link, peer, myPort, peerPort, meta }) => {
              const peerDown = effStatus(peer, live) === 'down'
              const where = meta && meta.scope !== 'floor' ? `${meta.scope === 'backbone' ? 'Backbone' : 'Antar lantai'} · ${floorLabel(peer)}` : ''
              return (
                <ListRow
                  key={link.id}
                  as="button"
                  type="button"
                  className={rowBtn}
                  onClick={() => select(peer.id, peer.level, peer.building)}
                  lead={<DeviceIcon type={peer.type} />}
                  title={peer.name}
                  meta={<Meta items={[link.kind, (myPort || peerPort) && `${myPort || '?'} → ${peerPort || '?'}`, where]} />}
                  trail={peerDown ? <DeviceStatus tone="down" /> : meta ? unit(meta.meters, 'm', 1) : undefined}
                  trailSub={peerDown && meta ? unit(meta.meters, 'm', 1) : undefined}
                />
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
