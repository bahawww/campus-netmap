import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Focus, MoreHorizontal, PencilRuler, QrCode, Route, X, ZapOff } from '../icons'
import type { Data } from '../dataStore'
import { buildGraph, impactOf, shortestPath, useAnalysis } from '../analysis'
import { canEdit, useMe } from '../collab'
import { linkMeta } from '../links'
import { effStatus, fmtAgo, history, useLive, useLiveFull, type HourStat } from '../live'
import { useMapStore } from '../store'
import type { DeviceProps, DeviceType } from '../types'
import { ListRow, Meta } from './Row'
import PortGrid from './PortGrid'
import { LazyRackElevation } from './RackSection'
import StatusSwitch from './StatusSwitch'
import { formatRackSummary, rackName } from '../rack'
import { refocus } from './refocus'
import DeviceIcon from './DeviceIcon'
import { Button, IconButton, Popover, Selector, ToggleButton } from '../ui'
import { DeviceStatus } from './DeviceStatus'
import { toast } from '../toast'
import { floorLabel as floorLabelOf, floorName } from '../dataUtil'
import { devicePath, onLinkClick } from '../router'
import { pct, time, unit } from '../format'
import { LINK_KIND_LABEL } from '../labels'
import { cn } from '../ui/cn'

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
  // Uplink = tetangga pertama berupa switch/router (jalur ke inti); port di sisi tetangga
  const uplink = neighbors.find((n) => n.peer.type === 'switch' || n.peer.type === 'router')
  const editable = canEdit(role) && !!onEdit
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="text-body">
      {/* Kepala kartu: ubin ikon 40, nama + jenis, lokasi; menu lainnya dan tutup di kanan */}
      <section aria-label="Ringkasan perangkat" className="not-last:mb-3">
        <div className="flex items-start gap-3 px-4 pt-4">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-tile bg-surface-accent text-accent">
            <DeviceIcon type={device.type} label={false} className="size-5 text-accent" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-baseline gap-2">
              <h2 data-insp-title tabIndex={-1} className="min-w-0 truncate text-title font-title text-fg outline-none" title={device.name}>{device.name}</h2>
              <span className="shrink-0 text-caption text-muted">{TYPE_LABEL[device.type]}</span>
            </div>
            <p className="truncate text-caption text-muted" title={locationText}>{locationText}</p>
          </div>
          <div className="-mt-1 -mr-2 flex shrink-0 items-center">
            <Popover
              label="Aksi perangkat lainnya"
              placement="below"
              alignment="end"
              width={240}
              isOpen={menuOpen}
              onOpenChange={setMenuOpen}
              content={(
                <div className="flex flex-col gap-1">
                  <Button label={copied === 'qr' ? 'Tautan QR tersalin' : 'Salin tautan QR'} variant="ghost" size="sm" className="justify-start" icon={copied === 'qr' ? <Check aria-hidden="true" size={16} className="shrink-0 text-success" /> : <QrCode aria-hidden="true" size={16} className="shrink-0" />} onClick={() => { void copyText('qr', qrUrl); setMenuOpen(false) }} />
                  {editable && (
                    <Button label="Edit di peta" variant="ghost" size="sm" className="justify-start" icon={<PencilRuler aria-hidden="true" size={16} className="shrink-0" />} onPointerEnter={onPreloadEditor} onFocus={onPreloadEditor} onClick={() => { setMenuOpen(false); onEdit!(device.id) }} />
                  )}
                </div>
              )}
            >
              <span className="inline-flex">
                <IconButton label="Aksi perangkat lainnya" variant="ghost" size="sm" icon={<MoreHorizontal aria-hidden="true" size={16} className="shrink-0" />} />
              </span>
            </Popover>
            <IconButton label="Tutup detail" tooltip="Tutup (Esc)" variant="ghost" size="sm" icon={<X aria-hidden="true" size={16} className="shrink-0" />} onClick={onBack} />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 px-4 tabular-nums text-caption">
          {st === 'none'
            ? <DeviceStatus tone="unknown" label="Tidak dipantau" />
            : <DeviceStatus tone={st} className={st === 'up' ? 'text-success' : st === 'down' ? 'text-error' : undefined} />}
          <span className="text-muted">
            {device.sim
              ? '(simulasi)'
              : liveEntry
                ? `${liveEntry.status === 'up' && liveEntry.rtt !== undefined ? `${unit(liveEntry.rtt, 'ms', 1)} · ` : ''}sejak ${fmtAgo(liveEntry.since)}`
                : 'belum ada hasil ping'}
          </span>
        </div>
      </section>

      {/* Pita 3 angka + grafik latensi 24 jam dari riwayat ping (hanya bila status ping dipakai) */}
      {enabled && <DeviceVitals id={device.id} />}

      <section aria-label="Identitas perangkat" className="px-4 text-caption not-last:mb-3">
        <dl className="flex flex-col gap-2">
          <div className="flex min-h-7 items-center gap-3">
            <dt className="w-18 shrink-0 text-muted">IP</dt>
            <dd className="flex min-w-0 items-center gap-1">
              <span className="truncate text-fg tabular-nums slashed-zero">{device.ip || '—'}</span>
              {device.ip && (
                <IconButton label="Salin IP" variant="ghost" size="sm" icon={copied === 'ip' ? <Check aria-hidden="true" size={16} className="shrink-0 text-success" /> : <Copy aria-hidden="true" size={16} className="shrink-0" />} onClick={() => copyText('ip', device.ip)} />
              )}
            </dd>
          </div>
          {device.mac && (
            <div className="flex min-h-7 items-center gap-3">
              <dt className="w-18 shrink-0 text-muted">MAC</dt>
              <dd className="flex min-w-0 items-center gap-1">
                <span className="truncate text-fg tabular-nums slashed-zero">{device.mac}</span>
                <IconButton label="Salin MAC" variant="ghost" size="sm" icon={copied === 'mac' ? <Check aria-hidden="true" size={16} className="shrink-0 text-success" /> : <Copy aria-hidden="true" size={16} className="shrink-0" />} onClick={() => copyText('mac', device.mac!)} />
              </dd>
            </div>
          )}
          {uplink && (
            <div className="flex min-h-7 items-center gap-3">
              <dt className="w-18 shrink-0 text-muted">Uplink</dt>
              <dd className="min-w-0 truncate text-fg tabular-nums">{uplink.peer.name}{uplink.peerPort ? ` · port ${uplink.peerPort}` : ''}</dd>
            </div>
          )}
          {device.model && (
            <div className="flex min-h-7 items-center gap-3">
              <dt className="w-18 shrink-0 text-muted">Model</dt>
              <dd className="min-w-0 truncate text-fg" title={device.model}>{device.model}</dd>
            </div>
          )}
          {rackName(device) && (
            <div className="flex min-h-7 items-center gap-3">
              <dt className="w-18 shrink-0 text-muted">Rak</dt>
              <dd className="min-w-0 truncate text-fg tabular-nums">{formatRackSummary(device)}</dd>
            </div>
          )}
          {device.type === 'ap' && device.txPower !== undefined && (
            <div className="flex min-h-7 items-center gap-3">
              <dt className="w-18 shrink-0 text-muted">Daya pancar</dt>
              <dd className="text-fg tabular-nums">{device.txPower} dBm</dd>
            </div>
          )}
          {device.poeDrawW !== undefined && (
            <div className="flex min-h-7 items-center gap-3">
              <dt className="w-18 shrink-0 text-muted">Daya PoE</dt>
              <dd className="text-fg tabular-nums">{device.poeDrawW} W</dd>
            </div>
          )}
          {device.notes && <div className="text-muted">{device.notes}</div>}
        </dl>
      </section>

      {/* Aksi analisis (Jalur, Dampak, Fokus) lalu satu tombol utama */}
      <section aria-label="Aksi perangkat" className="px-4 pb-4 not-last:mb-0">
        <div className="grid grid-cols-3 gap-2">
          <ToggleButton className="w-full aria-pressed:bg-surface-accent aria-pressed:text-accent" label="Jalur" tooltip="Jalur kabel dari perangkat ini" isPressed={pathOpen} size="sm" icon={<Route aria-hidden="true" size={16} className="shrink-0" />} onPressedChange={togglePath} />
          <Button label="Dampak" tooltip="Cek dampak bila perangkat ini mati" variant="secondary" size="sm" className="w-full" icon={<ZapOff aria-hidden="true" size={16} className="shrink-0" />} onClick={runImpact} />
          <Button label="Fokus" tooltip="Fokus di tampilan 3D" variant="secondary" size="sm" className="w-full" icon={<Focus aria-hidden="true" size={16} className="shrink-0" />} onClick={() => { requestFocus3d(device.id); refocus('[aria-label="Tampilan gedung 3D"]', '[aria-label="Kontrol 3D"]') }} />
        </div>
        {hl?.kind === 'impact' && hl.source === device.id && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-tile bg-surface-error px-3 py-2 text-caption text-error tabular-nums">
            <span>Memutus {Math.max(0, hl.devices.length - 1)} perangkat · {hl.links.length} kabel</span>
            <Button label="Hapus" variant="ghost" size="sm" onClick={() => setHl(null)} />
          </div>
        )}
        {pathOpen && (
          <div className="mt-3">
            <Selector
              label="Jalur ke"
              size="sm"
              placeholder="(pilih perangkat tujuan)"
              value={pathTo || undefined}
              onChange={(v) => pickPathTo(v ?? '')}
              options={pathTargets.map((d) => ({ value: d.id, label: d.name }))}
            />
            {pathTo && (path
              ? <p className="mt-2 text-caption leading-relaxed text-muted tabular-nums"><strong className="font-title text-fg">{unit(path.meters, 'm', 1)}</strong> · {path.links.length} kabel · {path.nodes.map(nameOf).join(' → ')}</p>
              : <p className="mt-2 text-caption leading-relaxed text-muted">Tidak ada jalur kabel antara keduanya.</p>)}
          </div>
        )}
        <Button
          href={devicePath(device.id)}
          label="Buka halaman perangkat"
          variant="primary"
          size="md"
          width="100%"
          className="mt-3"
          onClick={(e) => onLinkClick(e)}
        />
      </section>

      <div className="flex flex-col gap-3 px-4 pt-3 pb-4 rule-t empty:hidden">
        {canEdit(role) && (
          <section aria-label="Simulasi status">
            <div className="text-caption font-title text-muted">Simulasi status</div>
            <StatusSwitch dev={device} />
          </section>
        )}

        <PortGrid dev={device} links={data.links} names={names} devices={data.devices.features} />

        {rackName(device) && (
          <section>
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

        <section>
          <h3 className="mb-2 text-muted tabular-nums text-caption font-title">Tersambung ({neighbors.length})</h3>
          {neighbors.length === 0 ? (
            <p className="text-caption leading-relaxed text-muted">Belum tersambung ke perangkat lain.</p>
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
                    className="w-full cursor-pointer px-0 py-3 text-left transition-colors duration-fast ease-out hover:bg-background-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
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
    </div>
  )
}

// Pita 3 angka (uptime 24 jam, uptime 7 hari, latensi 24 jam) dan grafik garis latensi per jam, dari /api/history
function DeviceVitals({ id }: { id: string }) {
  const [res, setRes] = useState<{ id: string; rows: HourStat[]; now: number } | null>(null)
  useEffect(() => {
    let on = true
    history(id).then((rows) => { if (on) setRes({ id, rows, now: Date.now() }) }, () => { if (on) setRes({ id, rows: [], now: Date.now() }) })
    return () => { on = false }
  }, [id])
  const rows = res?.id === id ? res.rows : null
  const now = res?.now ?? 0
  const h24 = rows ? rows.filter((r) => r.t > now - 24 * 3_600_000) : []
  const uptime = (rs: HourStat[]) => { const n = rs.reduce((s, r) => s + r.n, 0); return n ? pct((100 * rs.reduce((s, r) => s + r.up, 0)) / n, 1) : '—' }
  // rata-rata berbobot jumlah sampel per jam, bukan rata-rata dari rata-rata
  const rttAvg = (rs: HourStat[]) => { const v = rs.filter((r) => r.avg !== null && r.n > 0); const n = v.reduce((s, r) => s + r.n, 0); return n ? unit(v.reduce((s, r) => s + r.avg! * r.n, 0) / n, 'ms', 1) : '—' }
  const band: [string, string][] = [['Uptime 24 jam', rows ? uptime(h24) : '—'], ['Uptime 7 hari', rows ? uptime(rows) : '—'], ['Latensi 24 jam', rows ? rttAvg(h24) : '—']]
  const pts = h24.filter((r) => r.avg !== null).sort((x, y) => x.t - y.t)
  const peak = pts.reduce<HourStat | null>((m, r) => (!m || (r.avg ?? 0) > (m.avg ?? 0) ? r : m), null)
  const max = Math.max(1, ...pts.map((r) => r.avg ?? 0))
  const W = 300, H = 40
  const xy = pts.map((r) => [((r.t - (now - 24 * 3_600_000)) / (24 * 3_600_000)) * W, H - 2 - ((r.avg ?? 0) / max) * (H - 6)] as const)
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
  return (
    <section aria-label="Kinerja perangkat" aria-busy={!rows || undefined} className="not-last:mb-3">
      <dl className="grid grid-cols-3 border-y border-hairline">
        {band.map(([k, v], i) => (
          <div key={k} className={cn('min-w-0 px-4 py-3', i > 0 && 'border-l border-hairline')}>
            <dt className="truncate text-caption text-muted">{k}</dt>
            <dd className="mt-1 truncate text-detail font-title text-fg tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {pts.length > 1 && (
        <figure className="px-4 pt-3">
          <figcaption className="mb-1 flex justify-between gap-2 text-caption text-muted tabular-nums">
            <span>Latensi 24 jam</span>
            {peak && <span>puncak {unit(peak.avg ?? 0, 'ms', 1)} · {time(peak.t)}</span>}
          </figcaption>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Grafik latensi 24 jam, puncak ${peak ? unit(peak.avg ?? 0, 'ms', 1) : '—'}`} className="block h-10 w-full overflow-visible">
            <path d={`${line}L${xy[xy.length - 1][0].toFixed(1)},${H}L${xy[0][0].toFixed(1)},${H}Z`} className="fill-surface-accent stroke-none" />
            <path d={line} vectorEffect="non-scaling-stroke" className="fill-none stroke-accent" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
          </svg>
        </figure>
      )}
    </section>
  )
}
