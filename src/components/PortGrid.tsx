import { useState } from 'react'
import { AlertTriangle } from '../icons'
import { useDataStore } from '../dataStore'
import type { DeviceProps, Link } from '../types'
import { portConflict } from '../links'
import { poeUsage } from '../poe'
import { Selector } from '@astryxdesign/core/Selector'
import { TextInput } from '@astryxdesign/core/TextInput'
import { cx } from '../ui'
import { pct, unit } from '../format'

// Panel port: kotak per port (hijau = terpakai, merah = bentrok/lebih dari satu kabel, abu = kosong). Klik port untuk lihat/ubah VLAN, catatan, dan memasang kabel.
const num = (s?: string) => { const m = /(\d+)\s*$/.exec(s ?? ''); return m ? Number(m[1]) : null }
export default function PortGrid({ dev, links, names, devices, editable }: { dev: DeviceProps; links: Link[]; names: Record<string, string>; devices?: readonly (DeviceProps | { properties: DeviceProps })[]; editable?: boolean }) {
  const updateDevice = useDataStore((s) => s.updateDevice)
  const updateLink = useDataStore((s) => s.updateLink)
  const [sel, setSel] = useState<number | null>(null)
  const mine = links.filter((l) => l.a === dev.id || l.b === dev.id)
  const side = (l: Link) => (l.a === dev.id ? { port: l.portA, peer: l.b } : { port: l.portB, peer: l.a })
  const byPort = new Map<number, Link[]>()
  const loose: Link[] = [] // kabel tanpa nomor port
  for (const l of mine) { const n = num(side(l).port); if (n === null) loose.push(l); else byPort.set(n, [...(byPort.get(n) ?? []), l]) }
  const total = Math.max(dev.ports ?? 0, ...byPort.keys(), 0)
  const poe = dev.type === 'switch' && devices ? poeUsage(dev.id, devices, links) : null
  const showPoe = poe !== null && (poe.budget !== null || poe.used > 0)
  if (!total && !loose.length && !showPoe) return null
  const prefix = /^(.*?)\d*\s*$/.exec(side(mine.find((l) => side(l).port) ?? mine[0] ?? ({} as Link)).port ?? '')?.[1] || 'ether'
  const used = [...byPort.values()].filter((v) => v.length).length
  const over = !!dev.ports && [...byPort.keys()].some((n) => n > dev.ports!)
  const clash = (ls: Link[]) => portConflict(ls.map((l) => side(l).port))
  const cur = sel !== null ? byPort.get(sel) ?? [] : []
  const info = sel !== null ? dev.portInfo?.[String(sel)] : undefined
  const setInfo = (patch: { vlan?: string; note?: string }) => updateDevice(dev.id, { portInfo: { ...dev.portInfo, [String(sel)]: { ...info, ...patch } } })

  return (
    <div className="my-2 text-caption">
      <div className="flex flex-wrap items-center gap-1">
        <strong className="font-title text-(--color-fg)">Port</strong>
        <small className="text-(--color-muted) tabular-nums">
          {used}/{total || '?'} terpakai{loose.length ? ` · ${loose.length} kabel tanpa nomor port` : ''}
        </small>
        {over && (
          <small className="inline-flex items-center gap-1 text-(--color-error)">
            <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
            melebihi jumlah port
          </small>
        )}
      </div>
      <div className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(28px,1fr))] gap-1">
        {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
          const ls = byPort.get(n) ?? []
          const cls = clash(ls)
            ? 'border-(--color-error) bg-(--color-surface-error) text-(--color-error)'
            : ls.length
              ? 'border-(--color-success)/50 bg-(--color-surface-success) text-(--color-success)'
              : 'border-(--color-border) bg-(--color-surface) text-(--color-muted)'
          const v = dev.portInfo?.[String(n)]?.vlan
          return (
            <button
              key={n}
              type="button"
              aria-pressed={sel === n}
              className={cx(
                'relative min-h-7 cursor-pointer rounded-ctl border py-1 text-micro font-title transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:brightness-95 focus-visible:outline-2 focus-visible:outline-(--color-accent) pointer-coarse:min-h-11',
                cls,
                sel === n && 'outline-2 outline-(--color-accent)',
              )}
              onClick={() => setSel(sel === n ? null : n)}
              title={ls.length ? ls.map((l) => `→ ${names[side(l).peer] ?? side(l).peer} (${(l.a === dev.id ? l.portB : l.portA) || '?'})`).join('\n') : 'kosong'}
            >
              {n}{v ? <i className="block text-micro leading-none text-(--color-muted) not-italic">{v}</i> : null}
            </button>
          )
        })}
      </div>
      {sel !== null && (
        <div className="enter mt-2 flex flex-col gap-2 rounded-ctl bg-(--color-surface) p-3">
          <div><strong className="font-title text-(--color-fg)">Port {sel}</strong> {cur.length === 0 && <small className="text-(--color-muted)">kosong</small>}</div>
          {cur.map((l) => <div key={l.id}>→ {names[side(l).peer] ?? side(l).peer} <small className="text-(--color-muted)">port {(l.a === dev.id ? l.portB : l.portA) || '?'} · {l.kind}{cur.length > 1 ? ' · bentrok' : ''}</small></div>)}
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
          ) : (info?.vlan || info?.note) && <div><small className="text-(--color-muted)">{info.vlan ? `VLAN ${info.vlan}` : ''}{info.vlan && info.note ? ' · ' : ''}{info.note ?? ''}</small></div>}
        </div>
      )}
      {showPoe && poe && (
        <div className="mt-2 border-t border-(--color-border) pt-2">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <strong className="font-title text-(--color-fg)">PoE</strong>
            <small className={cx('tabular-nums', poe.over ? 'text-(--color-error)' : poe.warn ? 'text-(--color-warning)' : 'text-(--color-muted)')}>
              {poe.budget !== null
                ? `${unit(poe.used, 'W', 1)} / ${unit(poe.budget, 'W')} (${pct(poe.pct ?? 0, 0)})${poe.over ? ' · melebihi anggaran' : poe.warn ? ' · hampir penuh' : ''}`
                : `${unit(poe.used, 'W', 1)} terpakai`}
            </small>
          </div>
          {poe.budget !== null && (
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-(--color-surface)" role="progressbar" aria-label="Pemakaian PoE" aria-valuenow={Math.round(poe.used)} aria-valuemin={0} aria-valuemax={poe.budget}>
              <div
                className={cx('h-full rounded-full transition-[width] duration-(--motion-dur-fast) ease-(--motion-ease-out)', poe.over ? 'bg-(--color-error-fill)' : poe.warn ? 'bg-(--color-warning-fill)' : 'bg-(--color-success-fill)')}
                style={{ width: `${Math.min(100, poe.pct ?? 0)}%` }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
