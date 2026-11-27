import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, Copy, PencilRuler, QrCode, Route, ZapOff } from 'lucide-react'
import type { Data } from '../dataStore'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import { canEdit, useMe } from '../collab'
import { linkMeta } from '../links'
import { effStatus, fmtAgo, useLive, useLiveFull } from '../live'
import { useMapStore } from '../store'
import type { DeviceProps, DeviceType } from '../types'
import { DeviceHistory } from './Insights'
import PortGrid from './PortGrid'
import StatusSwitch from './StatusSwitch'
import { btn, cx, dot, hint, item, stDown, sub } from '../ui'
import { StatusBadge } from './ui/StatusBadge'
import { toast } from './ui/Toast'

const TYPE_LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', ap: 'Access Point', server: 'Server' }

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
  const setSideTab = useMapStore((s) => s.setSideTab)
  const hl = useAnalysis((s) => s.hl)
  const setHl = useAnalysis((s) => s.set)
  const setPathFrom = useAnalysis((s) => s.setPathFrom)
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
  const floor = building?.floors.find((f) => f.level === device.level)
  const locationText = `${building?.name ?? device.building} · ${floor?.name.trim() ?? device.level}${device.room ? ` · ${device.room}` : ''}`

  const st = effStatus(device, live)
  const liveEntry = device.sim ? undefined : live[device.id]
  const names = useMemo(() => Object.fromEntries(data.devices.features.map((f) => [f.properties.id, f.properties.name])), [data.devices])

  const devMap = useMemo(() => new Map(data.devices.features.map((f) => [f.properties.id, f])), [data.devices])
  const devFeature = devMap.get(device.id)
  const floorLabel = (p: { building: string; level: number }) => {
    const b = data.buildings.find((x) => x.id === p.building)
    return `${data.buildings.length > 1 ? `${b?.name} · ` : ''}${b?.floors.find((f) => f.level === p.level)?.name.trim() ?? p.level}`
  }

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

  const runPathFromHere = () => {
    setPathFrom(device.id)
    setSideTab('alat')
  }

  const qrUrl = `${location.origin}/d/${encodeURIComponent(device.id)}`

  return (
    <div className="space-y-3 text-[13px]">
      <div className="flex items-center justify-between gap-2">
        <button type="button" className={cx(btn('ghost', 'sm'), '-ml-1.5 px-2 text-slate-700')} onClick={onBack}>
          <ArrowLeft className="size-3.5" /> Kembali
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={btn('default', 'sm')}
            title="Salin tautan QR perangkat"
            aria-label="Salin tautan QR perangkat"
            onClick={() => copyText('qr', qrUrl)}
          >
            {copied === 'qr' ? <Check className="size-3.5 text-emerald-600" /> : <QrCode className="size-3.5" />}
            <span>{copied === 'qr' ? 'Tersalin' : 'QR'}</span>
          </button>
          {canEdit(role) && onEdit && (
            <button
              type="button"
              className={btn('default', 'sm')}
              onPointerEnter={onPreloadEditor}
              onFocus={onPreloadEditor}
              onClick={() => onEdit(device.id)}
            >
              <PencilRuler className="size-3.5" /> Edit
            </button>
          )}
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div className="flex items-start gap-2">
          <span className={cx(dot(device.type), 'mt-1.5')} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="min-w-0 truncate text-sm font-semibold text-slate-900">{device.name}</h2>
              <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600">
                {TYPE_LABEL[device.type]}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{locationText}</p>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs tabular-nums">
          {st === 'none' ? <span className="text-slate-500">Tidak dipantau</span> : <StatusBadge status={st} />}
          <span className="text-slate-600">
            {device.sim
              ? '(simulasi)'
              : liveEntry
                ? `${liveEntry.status === 'up' && liveEntry.rtt !== undefined ? `${liveEntry.rtt} ms · ` : ''}sejak ${fmtAgo(liveEntry.since)}`
                : 'belum ada hasil ping'}
          </span>
        </div>

        {enabled && <DeviceHistory id={device.id} name={device.name} layout="grid" />}

        {canEdit(role) && (
          <div className="mt-2.5 border-t border-slate-200/80 pt-2">
            <div className="text-[11px] font-medium text-slate-500">Simulasi status</div>
            <StatusSwitch dev={device} />
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
        <dl className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-400">IP</dt>
            <dd className="flex min-w-0 items-center gap-1">
              <code className="truncate font-mono text-slate-800">{device.ip || '–'}</code>
              {device.ip && (
                <button type="button" className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-700 pointer-coarse:size-11" title="Salin IP" aria-label="Salin IP" onClick={() => copyText('ip', device.ip)}>
                  {copied === 'ip' ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                </button>
              )}
            </dd>
          </div>
          {device.mac && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-400">MAC</dt>
              <dd className="flex min-w-0 items-center gap-1">
                <code className="truncate font-mono text-slate-800">{device.mac}</code>
                <button type="button" className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-700 pointer-coarse:size-11" title="Salin MAC" aria-label="Salin MAC" onClick={() => copyText('mac', device.mac!)}>
                  {copied === 'mac' ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                </button>
              </dd>
            </div>
          )}
          {device.model && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-400">Model</dt>
              <dd className="truncate text-right text-slate-800">{device.model}</dd>
            </div>
          )}
          {device.type === 'ap' && device.txPower !== undefined && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-400">Daya pancar</dt>
              <dd className="tabular-nums text-slate-800">{device.txPower} dBm</dd>
            </div>
          )}
          {device.notes && (
            <div className="border-t border-slate-100 pt-1.5 text-slate-600">{device.notes}</div>
          )}
        </dl>
      </section>

      <section className="space-y-1.5">
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" className={btn('default', 'sm')} onClick={runPathFromHere}>
            <Route className="size-3.5" /> Jalur dari sini
          </button>
          <button type="button" className={btn('default', 'sm')} onClick={runImpact}>
            <ZapOff className="size-3.5" /> Cek dampak mati
          </button>
        </div>
        {hl?.kind === 'impact' && hl.source === device.id && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-800 tabular-nums">
            <span>Memutus {Math.max(0, hl.devices.length - 1)} perangkat · {hl.links.length} kabel</span>
            <button type="button" className={cx(btn('ghost', 'sm'), 'h-auto px-1.5 py-0.5 text-red-700 hover:bg-red-100')} onClick={() => setHl(null)}>Hapus</button>
          </div>
        )}
      </section>

      <PortGrid dev={device} links={data.links} names={names} />

      <section className="border-t border-slate-200 pt-3">
        <h3 className="mb-1.5 text-[11px] font-medium text-slate-500 tabular-nums">Tersambung ({neighbors.length})</h3>
        {neighbors.length === 0 ? (
          <p className={hint}>Belum tersambung ke perangkat lain.</p>
        ) : (
          <div className="space-y-0.5">
            {neighbors.map(({ link, peer, myPort, peerPort, meta }) => {
              const peerDown = effStatus(peer, live) === 'down'
              return (
                <button key={link.id} type="button" className={cx(item(), 'block w-full text-left')} onClick={() => select(peer.id, peer.level, peer.building)}>
                  <span className="flex items-center gap-2 font-medium">
                    <span className={dot(peer.type)} />
                    <span className="min-w-0 flex-1 truncate">{peer.name}</span>
                    {peerDown && <span className={cx(stDown, 'shrink-0 text-[11px]')}>DOWN</span>}
                  </span>
                  <small className={cx(sub, 'ml-4.5 truncate tabular-nums')}>
                    {link.kind}
                    {meta ? ` · ${meta.meters.toFixed(1)} m` : ''}
                    {myPort || peerPort ? ` · ${myPort || '?'} → ${peerPort || '?'}` : ''}
                    {meta && meta.scope !== 'floor' ? ` · ${meta.scope === 'backbone' ? 'Backbone' : 'Antar lantai'} · ${floorLabel(peer)}` : ''}
                  </small>
                </button>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
