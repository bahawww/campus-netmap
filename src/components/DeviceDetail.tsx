import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Cable, Check, CircleAlert, Copy, Focus, PencilRuler, Route, X } from '../icons'
import type { Data } from '../dataStore'
import { buildGraph, impactOf, shortestPath, useAnalysis } from '../analysis'
import { canEdit, useMe } from '../collab'
import { linkMeta } from '../links'
import { effStatus, fmtAgo, history, useLive, useLiveFull, useReplay, type HourStat } from '../live'
import { deviceTelemetryStatus, useTelemetry } from '../telemetry'
import { useMapStore } from '../store'
import type { DeviceProps, DeviceType } from '../types'
import { ListRow, Meta } from './Row'
import PortGrid from './PortGrid'
import { LazyRackElevation } from './RackSection'
import StatusSwitch from './StatusSwitch'
import { formatRackSummary, rackName } from '../rack'
import { refocus } from './refocus'
import { Fold } from './editor/kit/Fold'
import DeviceIcon from './DeviceIcon'
import { Button, IconButton, Selector, ToggleButton } from '../ui'
import { DeviceStatus } from './DeviceStatus'
import { toast } from '../toast'
import { floorLabel as floorLabelOf, floorName } from '../dataUtil'
import { devicePath, onLinkClick } from '../router'
import { dateTime, pct, time, unit } from '../format'
import { LINK_KIND_LABEL } from '../labels'
import { cn } from '../ui/cn'
import { durations, easings, prefersReducedMotion } from '../formwork/motionTokens'

const TYPE_LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', ap: 'Access point', server: 'Server', ups: 'UPS', patch: 'Patch panel' }

interface DeviceDetailProps {
  device: DeviceProps
  data: Data
  onBack: () => void
  onEdit?: (id: string) => void
  onPreloadEditor?: () => void
  compact?: boolean // lembar ponsel: pita lalu Jalur, Dampak, Detail (hi-fi twin-m); sisanya di bawah
}

export default function DeviceDetail({ device, data, onBack, onEdit, onPreloadEditor, compact = false }: DeviceDetailProps) {
  const live = useLiveFull()
  const tel = useTelemetry()
  const replayOn = useReplay((s) => s.on && s.t !== null)
  const replayAt = useReplay((s) => s.t)
  const simOn = useAnalysis((s) => s.sim)
  const enabled = useLive((s) => s.enabled) && !replayOn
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

  const [copied, setCopied] = useState<'ip' | 'mac' | null>(null)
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
  const copyText = async (kind: 'ip' | 'mac', text: string) => {
    if (!(await writeClip(text))) { toast.error('Gagal menyalin ke clipboard.'); return }
    setCopied(kind)
    toast.success(`${kind.toUpperCase()} disalin ke clipboard.`)
    clearTimeout(copyTimer.current)
    copyTimer.current = setTimeout(() => setCopied((cur) => (cur === kind ? null : cur)), 1500)
  }

  const building = data.buildings.find((b) => b.id === device.building)
  const locationText = `${building?.name ?? device.building}, ${floorName(building, device.level)}${device.room ? `, ${device.room}` : ''}`

  const st = effStatus(device, live)
  const telSt = deviceTelemetryStatus(device, live, tel)
  const statusTone = telSt === 'warn' ? 'warning' : telSt === 'none' ? 'unknown' : telSt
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

  // Uplink = tetangga pertama berupa switch/router (jalur ke inti); port di sisi tetangga
  const uplink = neighbors.find((n) => n.peer.type === 'switch' || n.peer.type === 'router')
  const editable = canEdit(role) && !!onEdit

  const syncAt = useLive((s) => s.at)
  const statusNote = replayOn && replayAt !== null
    ? `Putar ulang: ${dateTime(replayAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}`
    : device.sim
      ? '(simulasi)'
      : liveEntry
        ? [liveEntry.status === 'up' && liveEntry.rtt !== undefined && unit(liveEntry.rtt, 'ms', 1), liveEntry.status === 'down' && `sejak ${fmtAgo(liveEntry.since)}`, syncAt && `dicek ${fmtAgo(syncAt)} lalu`].filter(Boolean).join(', ')
        : 'belum ada hasil ping'
  const vitals = useVitals(device.id, enabled)
  const focus3d = () => { requestFocus3d(device.id); refocus('[aria-label="Tampilan gedung 3D"]', '[aria-label="Kontrol 3D"]') }
  const editHere = () => { onEdit!(device.id) }
  const pathBtn = <ToggleButton className="w-full aria-pressed:bg-surface-selected aria-pressed:text-interactive" label="Jalur" tooltip={simOn ? 'Nonaktifkan mode simulasi dulu' : 'Jalur kabel dari perangkat ini'} isDisabled={simOn} isPressed={pathOpen} size={compact ? 'md' : 'sm'} icon={<Route aria-hidden="true" size={16} className="shrink-0" />} onPressedChange={togglePath} />
  const impactBtn = <Button label="Dampak" tooltip={simOn ? 'Nonaktifkan mode simulasi dulu' : 'Cek dampak bila perangkat ini mati'} isDisabled={simOn} variant="secondary" size={compact ? 'md' : 'sm'} className="w-full" icon={<CircleAlert aria-hidden="true" size={16} className="shrink-0" />} onClick={runImpact} />

  // Pindah perangkat: kartu diam, hanya isinya memudar (tanpa remount). Dari 0,4, bukan 0, supaya tidak berkedip kosong.
  const root = useRef<HTMLDivElement>(null)
  const shownId = useRef(device.id)
  useLayoutEffect(() => {
    if (shownId.current === device.id) return
    shownId.current = device.id
    if (prefersReducedMotion() || typeof root.current?.animate !== 'function') return
    const a = root.current.animate({ opacity: [0.4, 1] }, { duration: parseInt(durations.swap), easing: easings.out })
    return () => a.cancel()
  }, [device.id])

  return (
    <div ref={root} className="text-body">
      {/* Kepala kartu (hi-fi .dh): ubin ikon 40, nama 16/500 + jenis 13, lokasi 12; menu lainnya dan tutup di kanan */}
      <section aria-label="Ringkasan perangkat" className="not-last:mb-3">
        <div className="flex items-start gap-3 px-4 pt-4">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-panel bg-surface-selected text-interactive">
            <DeviceIcon type={device.type} label={false} className="size-5 text-interactive" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-baseline gap-2">
              <h2 data-insp-title tabIndex={-1} className="min-w-0 truncate text-body font-emphasis text-fg outline-none" title={device.name}>{device.name}</h2>
              <span className="shrink-0 text-caption text-fg-muted">{TYPE_LABEL[device.type]}</span>
            </div>
            <p className="truncate text-caption text-fg-muted" title={locationText}>{locationText}</p>
          </div>
          <div className="-mt-1 -mr-2 flex shrink-0 items-center">
            {!compact && editable && (
              <IconButton label="Edit di peta" tooltip="Edit di peta" variant="ghost" size="sm" icon={<PencilRuler aria-hidden="true" size={16} className="shrink-0" />} onPointerEnter={onPreloadEditor} onFocus={onPreloadEditor} onClick={editHere} />
            )}
            <IconButton label="Tutup detail" tooltip="Tutup (Esc)" variant="ghost" size="sm" icon={<X aria-hidden="true" size={16} className="shrink-0" />} onClick={onBack} />
          </div>
        </div>

        {/* Status (hi-fi .dst): titik + kata status 13/500, lalu latensi dan waktu cek terakhir */}
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3 tabular-nums text-caption">
          {st === 'none'
            ? <DeviceStatus tone="unknown" label="Tidak dipantau" />
            : <DeviceStatus tone={statusTone} className={cn('font-emphasis', statusTone === 'down' ? 'text-status-danger' : statusTone === 'warning' ? 'text-status-warn' : undefined)} />}
          <span className="text-fg-muted">{statusNote}</span>
        </div>
      </section>

      {/* Pita 3 angka (hanya bila status ping dipakai) */}
      {enabled && <VitalsBand v={vitals} />}

      {compact && (
        // Lembar ponsel (hi-fi twin-m): aksi utama tepat di bawah pita, Detail tinta membuka halaman perangkat
        <section aria-label="Aksi perangkat" className="grid grid-cols-3 gap-2 px-4 pt-1 pb-4 not-last:mb-0">
          {pathBtn}
          {impactBtn}
          <Button href={devicePath(device.id)} label="Detail" variant="primary" size="md" width="100%" onClick={(e) => onLinkClick(e)} />
        </section>
      )}

      {/* Identitas (hi-fi .kv): label 72 px abu, nilai 13; IP dan MAC dengan tombol salin */}
      <section aria-label="Identitas perangkat" className="px-4 text-caption not-last:mb-3">
        <dl className="flex flex-col gap-2">
          <div className="flex min-h-5 items-center gap-3">
            <dt className="w-18 shrink-0 text-fg-muted">IP</dt>
            <dd className="flex min-w-0 items-center gap-1">
              <span className="truncate text-fg tabular-nums slashed-zero">{device.ip || '—'}</span>
              {device.ip && (
                <IconButton label="Salin IP" variant="ghost" size="sm" className="-my-2 text-fg-subtle" icon={copied === 'ip' ? <Check aria-hidden="true" size={16} className="shrink-0 text-status-ok" /> : <Copy aria-hidden="true" size={16} className="shrink-0" />} onClick={() => copyText('ip', device.ip)} />
              )}
            </dd>
          </div>
          {device.mac && (
            <div className="flex min-h-5 items-center gap-3">
              <dt className="w-18 shrink-0 text-fg-muted">MAC</dt>
              <dd className="flex min-w-0 items-center gap-1">
                <span className="truncate text-fg tabular-nums slashed-zero">{device.mac}</span>
                <IconButton label="Salin MAC" variant="ghost" size="sm" className="-my-2 text-fg-subtle" icon={copied === 'mac' ? <Check aria-hidden="true" size={16} className="shrink-0 text-status-ok" /> : <Copy aria-hidden="true" size={16} className="shrink-0" />} onClick={() => copyText('mac', device.mac!)} />
              </dd>
            </div>
          )}
          {uplink && (
            <div className="flex min-h-5 items-center gap-3">
              <dt className="w-18 shrink-0 text-fg-muted">Uplink</dt>
              <dd className="min-w-0 truncate text-fg tabular-nums">{uplink.peer.name}{uplink.peerPort ? `, port ${uplink.peerPort}` : ''}</dd>
            </div>
          )}
          {device.model && (
            <div className="flex min-h-5 items-center gap-3">
              <dt className="w-18 shrink-0 text-fg-muted">Model</dt>
              <dd className="min-w-0 truncate text-fg" title={device.model}>{device.model}</dd>
            </div>
          )}
          {rackName(device) && (
            <div className="flex min-h-5 items-center gap-3">
              <dt className="w-18 shrink-0 text-fg-muted">Rak</dt>
              <dd className="min-w-0 truncate text-fg tabular-nums">{formatRackSummary(device)}</dd>
            </div>
          )}
          {device.type === 'ap' && device.txPower !== undefined && (
            <div className="flex min-h-5 items-center gap-3">
              <dt className="w-18 shrink-0 text-fg-muted">Daya pancar</dt>
              <dd className="text-fg tabular-nums">{device.txPower} dBm</dd>
            </div>
          )}
          {device.poeDrawW !== undefined && (
            <div className="flex min-h-5 items-center gap-3">
              <dt className="w-18 shrink-0 text-fg-muted">Daya PoE</dt>
              <dd className="text-fg tabular-nums">{device.poeDrawW} W</dd>
            </div>
          )}
          {device.notes && <div className="text-fg-muted">{device.notes}</div>}
        </dl>
      </section>

      {/* Garis 24 jam (hi-fi .spark) di bawah identitas */}
      {enabled && <VitalsSpark v={vitals} />}

      {/* Aksi analisis (Jalur, Dampak, Fokus) lalu satu tombol utama tinta. Ponsel: Jalur dan Dampak sudah di atas */}
      <section aria-label={compact ? 'Aksi lain' : 'Aksi perangkat'} className="px-4 pb-4 not-last:mb-0">
        {compact ? (
          <div className="flex flex-wrap gap-2">
            <Button label="Fokus" tooltip="Fokus di tampilan 3D" variant="secondary" size="sm" icon={<Focus aria-hidden="true" size={16} className="shrink-0" />} onClick={focus3d} />
            {editable && <Button label="Edit di peta" variant="secondary" size="sm" icon={<PencilRuler aria-hidden="true" size={16} className="shrink-0" />} onPointerEnter={onPreloadEditor} onFocus={onPreloadEditor} onClick={editHere} />}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {pathBtn}
            {impactBtn}
            <Button label="Fokus" tooltip="Fokus di tampilan 3D" variant="secondary" size="sm" className="w-full" icon={<Focus aria-hidden="true" size={16} className="shrink-0" />} onClick={focus3d} />
          </div>
        )}
        {hl?.kind === 'impact' && hl.source === device.id && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-panel border border-line bg-surface-subtle px-3 py-2 text-caption text-fg tabular-nums">
            <span className="flex min-w-0 items-center gap-2">
              <CircleAlert aria-hidden="true" size={16} className="shrink-0 text-status-danger" />
              <span>Memutus {Math.max(0, hl.devices.length - 1)} perangkat, {hl.links.length} kabel</span>
            </span>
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
              ? <p className="mt-2 text-caption leading-relaxed text-fg-muted tabular-nums"><strong className="font-emphasis text-fg">{unit(path.meters, 'm', 1)}</strong>, {path.links.length} kabel, {path.nodes.map(nameOf).join(', ')}</p>
              : <p className="mt-2 text-caption leading-relaxed text-fg-muted">Tidak ada jalur kabel antara keduanya.</p>)}
          </div>
        )}
        {!compact && (
          <Button
            href={devicePath(device.id)}
            label="Buka halaman perangkat"
            variant="primary"
            size="md"
            width="100%"
            className="mt-3"
            onClick={(e) => onLinkClick(e)}
          />
        )}
      </section>

      {/* Rincian lain (simulasi status, port, rak, tetangga) terlipat di bawah: kartu tetap seringkas hi-fi, fitur tetap ada */}
      <div className="px-2 pb-2 rule-t">
        <Fold icon={Cable} label={`Port dan koneksi (${neighbors.length})`}>
          <div className="flex flex-col gap-3 px-2 pb-2">
            {canEdit(role) && !replayOn && (
              <section aria-label="Simulasi status">
                <div className="text-caption font-emphasis text-fg-muted">Simulasi status</div>
                <StatusSwitch dev={device} />
              </section>
            )}

            {(device.ports || neighbors.length > 0) && <PortGrid dev={device} links={data.links} names={names} devices={data.devices.features} />}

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
              <h3 className="mb-2 text-fg-muted tabular-nums text-caption font-emphasis">Tersambung ({neighbors.length})</h3>
              {neighbors.length === 0 ? (
                <p className="text-caption leading-relaxed text-fg-muted">Belum tersambung ke perangkat lain.</p>
              ) : (
                <div className={cn('nm-divide-rule', 'mx-0')}>
                  {neighbors.map(({ link, peer, myPort, peerPort, meta }) => {
                    const peerDown = effStatus(peer, live) === 'down'
                    const where = meta && meta.scope !== 'floor' ? `${meta.scope === 'backbone' ? 'Backbone' : 'Antar lantai'}, ${floorLabel(peer)}` : ''
                    return (
                      <ListRow
                        key={link.id}
                        // native: baris daftar berupa tombol (ListRow)
                        as="button"
                        type="button"
                        className="w-full cursor-pointer px-0 py-3 text-left transition-colors duration-fast ease-out hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive"
                        onClick={() => select(peer.id, peer.level, peer.building)}
                        lead={<DeviceIcon type={peer.type} />}
                        title={peer.name}
                        meta={<Meta items={[LINK_KIND_LABEL[link.kind], (myPort || peerPort) && `${myPort || '?'} ke ${peerPort || '?'}`, where]} />}
                        trail={peerDown ? <DeviceStatus tone="down" /> : meta ? unit(meta.meters, 'm', 1) : undefined}
                        trailSub={peerDown && meta ? unit(meta.meters, 'm', 1) : undefined}
                      />
                    )
                  })}
                </div>
              )}
            </section>
          </div>
        </Fold>
      </div>
    </div>
  )
}

type Vitals = { rows: HourStat[] | null; now: number }

// Riwayat per jam dari /api/history (uptime & latensi), satu permintaan untuk pita dan garis
function useVitals(id: string, enabled: boolean): Vitals {
  const [res, setRes] = useState<{ id: string; rows: HourStat[]; now: number } | null>(null)
  useEffect(() => {
    if (!enabled) return
    let on = true
    history(id).then((rows) => { if (on) setRes({ id, rows, now: Date.now() }) }, () => { if (on) setRes({ id, rows: [], now: Date.now() }) })
    return () => { on = false }
  }, [id, enabled])
  return { rows: res?.id === id ? res.rows : null, now: res?.now ?? 0 }
}

const last24 = ({ rows, now }: Vitals) => (rows ? rows.filter((r) => r.t > now - 24 * 3_600_000) : [])

// Ringkasan 3 angka sebaris tanpa kotak/garis KPI: uptime 24 jam, uptime 7 hari, latensi 24 jam.
function VitalsBand({ v }: { v: Vitals }) {
  const { rows } = v
  const h24 = last24(v)
  const uptime = (rs: HourStat[]) => { const n = rs.reduce((s, r) => s + r.n, 0); return n ? pct((100 * rs.reduce((s, r) => s + r.up, 0)) / n, 1) : '—' }
  // rata-rata berbobot jumlah sampel per jam, bukan rata-rata dari rata-rata
  const rttAvg = (rs: HourStat[]) => { const ok = rs.filter((r) => r.avg !== null && r.n > 0); const n = ok.reduce((s, r) => s + r.n, 0); return n ? unit(ok.reduce((s, r) => s + r.avg! * r.n, 0) / n, 'ms', 1) : '—' }
  const band: [string, string][] = [['Uptime 24 jam', rows ? uptime(h24) : '—'], ['Uptime 7 hari', rows ? uptime(rows) : '—'], ['Latensi 24 jam', rows ? rttAvg(h24) : '—']]
  return (
    <section aria-label="Kinerja perangkat" aria-busy={!rows || undefined} className="mt-3 not-last:mb-3 px-4">
      <dl className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
        {band.map(([k, val]) => (
          <div key={k} className="flex min-w-0 items-baseline gap-2">
            <dt className="truncate text-caption text-fg-muted">{k}</dt>
            <dd className="truncate text-body font-emphasis text-fg tabular-nums">{val}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

// Garis latensi per jam 24 jam (hi-fi .spark): judul dan puncak 12 abu, isi tint aksen, garis aksen 1,5
function VitalsSpark({ v }: { v: Vitals }) {
  const pts = last24(v).filter((r) => r.avg !== null).sort((x, y) => x.t - y.t)
  if (pts.length < 2) return null
  const peak = pts.reduce<HourStat | null>((m, r) => (!m || (r.avg ?? 0) > (m.avg ?? 0) ? r : m), null)
  const max = Math.max(1, ...pts.map((r) => r.avg ?? 0))
  const W = 300, H = 40
  const xy = pts.map((r) => [((r.t - (v.now - 24 * 3_600_000)) / (24 * 3_600_000)) * W, H - 2 - ((r.avg ?? 0) / max) * (H - 6)] as const)
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
  return (
    <figure className="px-4 not-last:mb-3">
      <figcaption className="mb-1 flex justify-between gap-2 text-caption text-fg-muted tabular-nums">
        <span>Latensi 24 jam</span>
        {peak && <span>puncak {unit(peak.avg ?? 0, 'ms', 1)}, {time(peak.t)}</span>}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Grafik latensi 24 jam, puncak ${peak ? unit(peak.avg ?? 0, 'ms', 1) : '—'}`} className="block h-10 w-full overflow-visible">
        <path d={`${line}L${xy[xy.length - 1][0].toFixed(1)},${H}L${xy[0][0].toFixed(1)},${H}Z`} className="fill-surface-selected stroke-none" />
        <path d={line} vectorEffect="non-scaling-stroke" className="fill-none stroke-interactive" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      </svg>
    </figure>
  )
}
