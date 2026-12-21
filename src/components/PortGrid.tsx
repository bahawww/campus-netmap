import { useState } from 'react'
import { AlertTriangle } from '../icons'
import { useDataStore } from '../dataStore'
import type { DeviceProps, Link } from '../types'
import { portConflict } from '../links'
import { poeUsage } from '../poe'
import { portNum, portUsage } from '../ports'
import { Selector, TextInput } from '../ui'
import { pct, unit } from '../format'
import { cn } from '../ui/cn'

// Panel port: kotak per port (hijau = terpakai, merah = bentrok/label sama persis, abu = kosong). Klik port untuk lihat/ubah VLAN, catatan, dan memasang kabel.
const MAX_TILES = 96

export default function PortGrid({ dev, links, names, devices, editable }: { dev: DeviceProps; links: Link[]; names: Record<string, string>; devices?: readonly (DeviceProps | { properties: DeviceProps })[]; editable?: boolean }) {
  const updateDevice = useDataStore((s) => s.updateDevice)
  const updateLink = useDataStore((s) => s.updateLink)
  const [sel, setSel] = useState<number | null>(null)
  const [prevDevId, setPrevDevId] = useState(dev.id)
  if (dev.id !== prevDevId) {
    setPrevDevId(dev.id)
    setSel(null)
  }

  const mine = links.filter((l) => l.kind !== 'wireless' && (l.a === dev.id || l.b === dev.id))
  const side = (l: Link) => (l.a === dev.id ? { port: l.portA, peer: l.b } : { port: l.portB, peer: l.a })
  const byPort = new Map<number, Link[]>()
  const loose: Link[] = [] // kabel fisik tanpa nomor port
  for (const l of mine) {
    const n = portNum(side(l).port)
    if (n === null) loose.push(l)
    else byPort.set(n, [...(byPort.get(n) ?? []), l])
  }

  const usage = portUsage(dev, links)
  const portKeys = [...byPort.keys()].sort((a, b) => a - b)
  const hasZero = byPort.has(0) || Boolean(dev.portInfo?.['0']?.vlan || dev.portInfo?.['0']?.note)
  const declared = usage.total ?? 0
  const outlierBound = declared > 0 ? Math.min(Math.max(declared + 16, 48), MAX_TILES) : MAX_TILES
  const reasonableKeys = portKeys.filter((n) => n <= outlierBound)
  const overflowKeys = portKeys.filter((n) => n > outlierBound)
  const maxReasonable = reasonableKeys.length ? reasonableKeys[reasonableKeys.length - 1]! : 0
  const visualMax = Math.min(Math.max(declared, maxReasonable), MAX_TILES)
  const tileNums = !visualMax && !hasZero
    ? []
    : hasZero
      ? Array.from({ length: Math.min(Math.max(declared, maxReasonable + 1), MAX_TILES) }, (_, i) => i)
      : Array.from({ length: visualMax }, (_, i) => i + 1)

  const poe = dev.type === 'switch' && devices ? poeUsage(dev.id, devices, links) : null
  const showPoe = poe !== null && (poe.budget !== null || poe.used > 0)
  if (!tileNums.length && !overflowKeys.length && !loose.length && !showPoe) return null

  const prefix = /^(.*?)\d*\s*$/.exec(side(mine.find((l) => side(l).port) ?? mine[0] ?? ({} as Link)).port ?? '')?.[1] || 'ether'
  const over = usage.over || (usage.total !== null && portKeys.some((n) => n > usage.total!))
  const portClash = (ls: Link[]) => portConflict(ls.map((l) => side(l).port))
  const cur = sel !== null ? byPort.get(sel) ?? [] : []
  const info = sel !== null ? dev.portInfo?.[String(sel)] : undefined
  const setInfo = (patch: { vlan?: string; note?: string }) => updateDevice(dev.id, { portInfo: { ...dev.portInfo, [String(sel)]: { ...info, ...patch } } })
  const hiddenDeclared = declared > MAX_TILES ? declared - MAX_TILES : 0
  const shownOverflow = overflowKeys.length <= 4 ? overflowKeys : overflowKeys.slice(0, 3)
  const hiddenOverflow = overflowKeys.length - shownOverflow.length

  const tileBtn = (n: number, pill = false) => {
    const ls = byPort.get(n) ?? []
    const cls = portClash(ls)
      ? 'border-status-danger bg-status-danger-surface text-status-danger'
      : ls.length
        ? 'border-status-ok/50 bg-status-ok-surface text-status-ok'
        : 'border-line bg-surface text-fg-muted'
    const v = dev.portInfo?.[String(n)]?.vlan
    return (
      <button
        key={n}
        type="button"
        // native: petak port (tile)
        aria-pressed={sel === n}
        className={cn(
          'relative min-h-7 cursor-pointer border text-caption font-emphasis transition-colors duration-fast ease-out hover:brightness-95 focus-visible:outline-2 focus-visible:outline-interactive coarse:min-h-11',
          pill ? 'rounded-pill px-2 py-1 tabular-nums' : 'rounded-control py-1',
          cls,
          sel === n && 'outline-2 outline-interactive',
        )}
        onClick={() => setSel(sel === n ? null : n)}
        title={ls.length ? ls.map((l) => `${side(l).port ? `${side(l).port} ke ` : 'ke '}${names[side(l).peer] ?? side(l).peer} (${(l.a === dev.id ? l.portB : l.portA) || '?'})`).join('\n') : 'kosong'}
      >
        {n}{v ? <i className="block text-caption leading-none text-fg-muted not-italic">{v}</i> : null}
      </button>
    )
  }

  return (
    <div className="my-2 text-caption">
      <div className="flex flex-wrap items-center gap-1">
        <strong className="font-emphasis text-fg">Port</strong>
        <span className="text-fg-muted tabular-nums">
          {usage.total ? `${usage.used}/${usage.total} terpakai` : `${usage.used} terpakai, jumlah port belum diisi`}{usage.loose ? `, ${usage.loose} kabel tanpa nomor port` : ''}
        </span>
        {over && (
          <small className="inline-flex items-center gap-1 text-status-danger">
            <AlertTriangle aria-hidden="true" className="w-4 h-4 shrink-0" />
            melebihi jumlah port
          </small>
        )}
      </div>
      {tileNums.length > 0 && (
        <div className="mt-1 grid gap-1" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(28px,1fr))' }}>
          {tileNums.map((n) => tileBtn(n))}
        </div>
      )}
      {(overflowKeys.length > 0 || hiddenDeclared > 0) && (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {shownOverflow.map((n) => tileBtn(n, true))}
          {hiddenOverflow > 0 && (
            <span className="inline-flex min-h-7 items-center rounded-pill border border-line bg-surface-subtle px-2 py-1 text-caption text-fg-muted tabular-nums">
              +{hiddenOverflow} port lain
            </span>
          )}
          {hiddenDeclared > 0 && (
            <span className="inline-flex min-h-7 items-center rounded-pill border border-line bg-surface-subtle px-2 py-1 text-caption text-fg-muted tabular-nums">
              +{hiddenDeclared} port tersembunyi
            </span>
          )}
        </div>
      )}
      {sel !== null && (
        <div className="enter mt-2 flex flex-col gap-2 rounded-control border border-line bg-surface-subtle p-3">
          <div><strong className="font-emphasis text-fg">Port {sel}</strong> {cur.length === 0 && <small className="text-fg-muted">kosong</small>}</div>
          {cur.map((l) => {
            const s = side(l)
            const peerPort = l.a === dev.id ? l.portB : l.portA
            return (
              <div key={l.id}>
                {s.port ? `${s.port} ke ` : 'ke '}{names[s.peer] ?? s.peer}{' '}
                <small className="text-fg-muted">port {peerPort || '?'}, {l.kind}{portClash(cur) ? ', bentrok' : ''}</small>
              </div>
            )
          })}
          {editable ? (
            <>
              <TextInput label="VLAN" size="sm" value={info?.vlan ?? ''} placeholder="mis. 10" onChange={(v) => setInfo({ vlan: v })} />
              <TextInput label="Catatan" size="sm" value={info?.note ?? ''} placeholder="mis. uplink ke gedung B" onChange={(v) => setInfo({ note: v })} />
              {cur.length === 0 && loose.length > 0 && (
                <Selector
                  label="Pasang kabel ke port ini"
                  size="sm"
                  placeholder="Pasang kabel ke port ini…"
                  value={undefined}
                  onChange={(v) => { const l = mine.find((x) => x.id === v); if (l) updateLink(l.id, l.a === dev.id ? { portA: `${prefix}${sel}` } : { portB: `${prefix}${sel}` }) }}
                  options={loose.map((l) => ({ value: l.id, label: `${names[side(l).peer] ?? side(l).peer} (${l.kind})` }))}
                />
              )}
            </>
          ) : (info?.vlan || info?.note) && <div><small className="text-fg-muted">{info.vlan ? `VLAN ${info.vlan}` : ''}{info.vlan && info.note ? ', ' : ''}{info.note ?? ''}</small></div>}
        </div>
      )}
      {showPoe && poe && (
        <div className="mt-2 border-t border-line pt-2">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <strong className="font-emphasis text-fg">PoE</strong>
            <small className={cn('tabular-nums', poe.over && 'text-status-danger', !poe.over && poe.warn && 'text-status-warn', !poe.over && !poe.warn && 'text-fg-muted')}>
              {poe.budget !== null
                ? `${unit(poe.used, 'W', 1)} / ${unit(poe.budget, 'W')} (${pct(poe.pct ?? 0, 0)})${poe.over ? ', melebihi anggaran' : poe.warn ? ', hampir penuh' : ''}`
                : `${unit(poe.used, 'W', 1)} terpakai`}
            </small>
          </div>
          {poe.budget !== null && (
            <div className="mt-1 h-2 w-full overflow-hidden rounded-pill bg-meter-track" role="progressbar" aria-label="Pemakaian PoE" aria-valuenow={Math.round(poe.used)} aria-valuemin={0} aria-valuemax={poe.budget}>
              <div
                className={cn('h-full w-full origin-left rounded-pill transition-transform duration-fast ease-out motion-reduce:transition-none', poe.over ? 'bg-status-danger' : poe.warn ? 'bg-status-warn' : 'bg-status-ok')}
                style={{ transform: `scaleX(${Math.min(100, poe.pct ?? 0) / 100})` }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
