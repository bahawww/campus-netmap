import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Check, Copy, Focus, PencilRuler, QrCode, Route, ZapOff } from '../icons'
import type { Data } from '../dataStore'
import { buildGraph, impactOf, shortestPath, useAnalysis } from '../analysis'
import { canEdit, useMe } from '../collab'
import { linkMeta } from '../links'
import { effStatus, fmtAgo, useLive, useLiveFull } from '../live'
import { useMapStore } from '../store'
import type { DeviceProps, DeviceType } from '../types'
import { DeviceHistory } from './Insights'
import { ListRow, Meta } from './Row'
import PortGrid from './PortGrid'
import { LazyRackElevation } from './RackSection'
import StatusSwitch from './StatusSwitch'
import { formatRackSummary, rackName } from '../rack'
import * as stylex from '@stylexjs/stylex'
import { refocus } from './refocus'
import { bp, c, motion, r } from '../styles/app.stylex'
import { kit } from '../styles/kit'
import { t, u, withClass } from '../styles/ui'
import DeviceIcon from './DeviceIcon'
import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { Selector } from '@astryxdesign/core/Selector'
import { DeviceStatus } from './DeviceStatus'
import { toast } from '../toast'
import { floorLabel as floorLabelOf, floorName } from '../dataUtil'
import { devicePath, onLinkClick } from '../router'
import { unit } from '../format'
import { LINK_KIND_LABEL } from '../labels'
import { cn } from '../ui/cn'

const s = stylex.create({
  // space-y-3 dulu: margin bawah anak langsung kecuali yang terakhir (bukan flex gap: inline-flex di blok punya garis teks sendiri)
  // TODO(tw): xstyle
  gap3: { marginBlockEnd: { default: null, ':not(:last-child)': '0.75rem' } },
  // TODO(tw): off-grid:marginBlockEnd:0.375rem
  gap15: { marginBlockEnd: { default: null, ':not(:last-child)': '0.375rem' } },
  // TODO(tw): xstyle
  devIcon: { marginTop: '0.25rem', width: '1rem', height: '1rem', flexShrink: 0 },
  // TODO(tw): off-grid:marginTop:0.125rem
  loc: { marginTop: '0.125rem', color: c.muted },
  // TODO(tw): call:entry:value:lineHeight:1.625
  num: { fontVariantNumeric: 'tabular-nums' },
  // TODO(tw): call:entry:off-grid:marginBlockEnd:0.375rem
  actRow: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem' },
  // TODO(tw): xstyle
  grow: { flexGrow: 1 },
  // TODO(tw): call:entry:off-grid:marginBlockEnd:0.375rem
  impact: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', borderRadius: r.card, borderWidth: 1, borderStyle: 'solid', borderColor: 'color-mix(in oklab, var(--color-error) 40%, transparent)', backgroundColor: c.surfaceError, paddingInline: '0.75rem', paddingBlock: '0.5rem', color: c.error, fontVariantNumeric: 'tabular-nums' },
  // TODO(tw): call:entry:value:lineHeight:1.625
  hintGap: { marginBlock: '0.5rem' },
  // garis pemisah selebar isi, tanpa lengkung sudut (daftar inset iOS)
  // Baris tetangga (dulu rowBtn di Insights.tsx): padat, hover 120ms
  // TODO(tw): xstyle
  rowBtn: {
    width: '100%',
    cursor: 'pointer',
    paddingInline: 0,
    paddingBlock: '0.75rem',
    textAlign: 'left',
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } },
    transitionProperty: 'background-color',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
    outlineOffset: { default: null, ':focus-visible': -2 },
  },
})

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
    const prev = document.activeElement as HTMLElement | null // textarea cadangan mencuri fokus; kembalikan ke tombol salin
    const ta = document.createElement('textarea')
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'
    document.body.appendChild(ta); ta.select()
    try { return document.execCommand('copy') } catch { return false } finally { ta.remove(); prev?.focus() }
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
    <div className="text-body">
      <div className="flex items-center justify-between gap-2 not-last:mb-3">
        <span className="inline-flex -ml-2"><Button label="Kembali" variant="ghost" size="sm" icon={<ArrowLeft aria-hidden="true" size={16} className="shrink-0" />} onClick={onBack} /></span>
        <div className="flex items-center gap-1">
          <Button label="Salin tautan QR perangkat" variant="secondary" size="sm" tooltip="Salin tautan QR perangkat" icon={copied === 'qr' ? <Check aria-hidden="true" size={16} className="shrink-0 text-success" /> : <QrCode aria-hidden="true" size={16} />} onClick={() => copyText('qr', qrUrl)}>{copied === 'qr' ? 'Tersalin' : 'QR'}</Button>
          {canEdit(role) && onEdit && (
            <Button label="Edit" variant="secondary" size="sm" icon={<PencilRuler aria-hidden="true" size={16} className="shrink-0" />} onPointerEnter={onPreloadEditor} onFocus={onPreloadEditor} onClick={() => onEdit(device.id)} />
          )}
        </div>
      </div>

      {/* Kepala polos di atas panel (bukan kartu di dalam kartu): satu tepi kiri dengan baris di bawahnya */}
      <section className="not-last:mb-3">
        <div className="flex items-start gap-2">
          <DeviceIcon type={device.type} xstyle={s.devIcon} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 data-insp-title tabIndex={-1} className="min-w-0 text-fg truncate text-title font-title" title={device.name}>{device.name}</h2>
              <Badge variant="neutral" label={TYPE_LABEL[device.type]} />
            </div>
            <p {...stylex.props(s.loc, u.truncate, t.caption)} title={locationText}>{locationText}</p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 tabular-nums text-caption">
          {st === 'none'
            ? <DeviceStatus tone="unknown" label="Tidak dipantau" />
            : <DeviceStatus tone={st} />}
          <span className="text-muted">
            {device.sim
              ? '(simulasi)'
              : liveEntry
                ? `${liveEntry.status === 'up' && liveEntry.rtt !== undefined ? `${unit(liveEntry.rtt, 'ms', 1)} · ` : ''}sejak ${fmtAgo(liveEntry.since)}`
                : 'belum ada hasil ping'}
          </span>
        </div>

        {enabled && <DeviceHistory id={device.id} name={device.name} layout="grid" />}

        {canEdit(role) && (
          <div className="mt-3 pt-2 rule-t">
            <div className="text-caption font-title text-muted">Simulasi status</div>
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
        xstyle={s.gap3}
        endContent={<ArrowUpRight aria-hidden="true" size={16} className="shrink-0" />}
        onClick={(e) => onLinkClick(e)}
      />

      <section className="rule-t pt-3 text-caption not-last:mb-3">
        <dl {...withClass('nm-divide-rule', {})}>
          <div className="flex items-center justify-between gap-2 min-h-8 py-1">
            <dt className="text-muted">IP</dt>
            <dd className="flex min-w-0 items-center gap-1">
              <code className="truncate font-mono text-fg">{device.ip || '—'}</code>
              {device.ip && (
                <IconButton label="Salin IP" variant="ghost" size="sm" icon={copied === 'ip' ? <Check aria-hidden="true" size={16} className="shrink-0 text-success" /> : <Copy aria-hidden="true" size={16} />} onClick={() => copyText('ip', device.ip)} />
              )}
            </dd>
          </div>
          {device.mac && (
            <div className="flex items-center justify-between gap-2 min-h-8 py-1">
              <dt className="text-muted">MAC</dt>
              <dd className="flex min-w-0 items-center gap-1">
                <code className="truncate font-mono text-fg">{device.mac}</code>
                <IconButton label="Salin MAC" variant="ghost" size="sm" icon={copied === 'mac' ? <Check aria-hidden="true" size={16} className="shrink-0 text-success" /> : <Copy aria-hidden="true" size={16} />} onClick={() => copyText('mac', device.mac!)} />
              </dd>
            </div>
          )}
          {device.model && (
            <div className="flex items-center justify-between gap-2 min-h-8 py-1">
              <dt className="text-muted">Model</dt>
              <dd className="truncate text-right text-fg" title={device.model}>{device.model}</dd>
            </div>
          )}
          {rackName(device) && (
            <div className="flex items-center justify-between gap-2 min-h-8 py-1">
              <dt className="text-muted">Rak</dt>
              <dd className="truncate text-right text-fg tabular-nums">{formatRackSummary(device)}</dd>
            </div>
          )}
          {device.type === 'ap' && device.txPower !== undefined && (
            <div className="flex items-center justify-between gap-2 min-h-8 py-1">
              <dt className="text-muted">Daya pancar</dt>
              <dd className="text-fg tabular-nums">{device.txPower} dBm</dd>
            </div>
          )}
          {device.poeDrawW !== undefined && (
            <div className="flex items-center justify-between gap-2 min-h-8 py-1">
              <dt className="text-muted">Daya PoE</dt>
              <dd className="text-fg tabular-nums">{device.poeDrawW} W</dd>
            </div>
          )}
          {device.notes && (
            <div className="min-h-8 py-1 text-muted">{device.notes}</div>
          )}
        </dl>
      </section>

      <section className="rule-t pt-3 not-last:mb-3">
        <div {...stylex.props(s.actRow, s.gap15)}>
          <Button label="Fokus 3D" variant="secondary" size="sm" xstyle={s.grow} icon={<Focus aria-hidden="true" size={16} className="shrink-0" />} onClick={() => { requestFocus3d(device.id); refocus('[aria-label="Tampilan gedung 3D"]', '[aria-label="Kontrol 3D"]') }} />
          <ToggleButton {...withClass('nm-toggle-pill', {})} label="Jalur dari sini" isPressed={pathOpen} size="sm" xstyle={s.grow} icon={<Route aria-hidden="true" size={16} className="shrink-0" />} onPressedChange={togglePath} />
          <Button label="Cek dampak mati" variant="secondary" size="sm" xstyle={s.grow} icon={<ZapOff aria-hidden="true" size={16} className="shrink-0" />} onClick={runImpact} />
        </div>
        {hl?.kind === 'impact' && hl.source === device.id && (
          <div {...stylex.props(s.impact, t.caption, s.gap15)}>
            <span>Memutus {Math.max(0, hl.devices.length - 1)} perangkat · {hl.links.length} kabel</span>
            <Button label="Hapus" variant="ghost" size="sm" onClick={() => setHl(null)} />
          </div>
        )}
        {pathOpen && (
          <div {...stylex.props(s.gap15)}>
            <Selector
              label="Jalur ke"
              size="sm"
              placeholder="(pilih perangkat tujuan)"
              value={pathTo || undefined}
              onChange={(v) => pickPathTo(v ?? '')}
              options={pathTargets.map((d) => ({ value: d.id, label: d.name }))}
            />
            {pathTo && (path
              ? <p {...stylex.props(kit.hint, s.hintGap, s.num)}><strong className="font-title text-fg">{unit(path.meters, 'm', 1)}</strong> · {path.links.length} kabel · {path.nodes.map(nameOf).join(' → ')}</p>
              : <p {...stylex.props(kit.hint, s.hintGap)}>Tidak ada jalur kabel antara keduanya.</p>)}
          </div>
        )}
      </section>

      <PortGrid dev={device} links={data.links} names={names} devices={data.devices.features} />

      {rackName(device) && (
        <section className="rule-t pt-3 not-last:mb-3">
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
        <h3 className="mb-2 text-muted tabular-nums text-caption font-title">Tersambung ({neighbors.length})</h3>
        {neighbors.length === 0 ? (
          <p {...stylex.props(kit.hint)}>Belum tersambung ke perangkat lain.</p>
        ) : (
          <div className={cn('nm-divide-rule', 'mx-0')}>
            {neighbors.map(({ link, peer, myPort, peerPort, meta }) => {
              const peerDown = effStatus(peer, live) === 'down'
              const where = meta && meta.scope !== 'floor' ? `${meta.scope === 'backbone' ? 'Backbone' : 'Antar lantai'} · ${floorLabel(peer)}` : ''
              return (
                <ListRow
                  key={link.id}
                  // native: baris daftar berupa tombol (ListRow)
                  as="button"
                  type="button"
                  xstyle={s.rowBtn}
                  onClick={() => select(peer.id, peer.level, peer.building)}
                  lead={<DeviceIcon type={peer.type} />}
                  title={peer.name}
                  meta={<Meta items={[LINK_KIND_LABEL[link.kind], (myPort || peerPort) && `${myPort || '?'} → ${peerPort || '?'}`, where]} />}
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
