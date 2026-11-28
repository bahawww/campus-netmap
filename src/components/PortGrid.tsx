import { useState } from 'react'
import { useDataStore } from '../dataStore'
import type { DeviceProps, Link } from '../types'
import { portConflict } from '../links'
import { cx, inputSm, select } from '../ui'

// Panel port: kotak per port (hijau = terpakai, merah = bentrok/lebih dari satu kabel, abu = kosong). Klik port untuk lihat/ubah VLAN, catatan, dan memasang kabel.
const num = (s?: string) => { const m = /(\d+)\s*$/.exec(s ?? ''); return m ? Number(m[1]) : null }
export default function PortGrid({ dev, links, names, editable }: { dev: DeviceProps; links: Link[]; names: Record<string, string>; editable?: boolean }) {
  const updateDevice = useDataStore((s) => s.updateDevice)
  const updateLink = useDataStore((s) => s.updateLink)
  const [sel, setSel] = useState<number | null>(null)
  const mine = links.filter((l) => l.a === dev.id || l.b === dev.id)
  const side = (l: Link) => (l.a === dev.id ? { port: l.portA, peer: l.b } : { port: l.portB, peer: l.a })
  const byPort = new Map<number, Link[]>()
  const loose: Link[] = [] // kabel tanpa nomor port
  for (const l of mine) { const n = num(side(l).port); if (n === null) loose.push(l); else byPort.set(n, [...(byPort.get(n) ?? []), l]) }
  const total = Math.max(dev.ports ?? 0, ...byPort.keys(), 0)
  if (!total && !loose.length) return null
  const prefix = /^(.*?)\d*\s*$/.exec(side(mine.find((l) => side(l).port) ?? mine[0] ?? ({} as Link)).port ?? '')?.[1] || 'ether'
  const used = [...byPort.values()].filter((v) => v.length).length
  const over = !!dev.ports && [...byPort.keys()].some((n) => n > dev.ports!)
  const clash = (ls: Link[]) => portConflict(ls.map((l) => side(l).port))
  const cur = sel !== null ? byPort.get(sel) ?? [] : []
  const info = sel !== null ? dev.portInfo?.[String(sel)] : undefined
  const setInfo = (patch: { vlan?: string; note?: string }) => updateDevice(dev.id, { portInfo: { ...dev.portInfo, [String(sel)]: { ...info, ...patch } } })

  return (
    <div className="my-2 text-xs">
      <div><b className="font-semibold">Port</b> <small className="text-slate-500">{used}/{total || '?'} terpakai{loose.length ? ` · ${loose.length} kabel tanpa nomor port` : ''}{over ? ' · ⚠ melebihi jumlah port' : ''}</small></div>
      <div className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(28px,1fr))] gap-1">
        {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
          const ls = byPort.get(n) ?? []
          const cls = clash(ls) ? 'border-red-500 bg-(--color-surface-error) text-red-900' : ls.length ? 'border-emerald-500 bg-emerald-100 text-emerald-900' : 'border-slate-300 bg-slate-50 text-slate-600'
          const v = dev.portInfo?.[String(n)]?.vlan
          return (
            <button key={n} className={cx('relative cursor-pointer rounded-md border py-1 text-[11px] font-medium transition-colors hover:brightness-95', cls, sel === n && 'outline-2 outline-primary-600')} onClick={() => setSel(sel === n ? null : n)}
              title={ls.length ? ls.map((l) => `→ ${names[side(l).peer] ?? side(l).peer} (${(l.a === dev.id ? l.portB : l.portA) || '?'})`).join('\n') : 'kosong'}>
              {n}{v ? <i className="block text-[8px] not-italic text-slate-500">{v}</i> : null}
            </button>
          )
        })}
      </div>
      {sel !== null && (
        <div className="mt-2 flex flex-col gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2">
          <div><b className="font-semibold">Port {sel}</b> {cur.length === 0 && <small className="text-slate-500">kosong</small>}</div>
          {cur.map((l) => <div key={l.id}>→ {names[side(l).peer] ?? side(l).peer} <small className="text-slate-500">port {(l.a === dev.id ? l.portB : l.portA) || '?'} · {l.kind}{cur.length > 1 ? ' · BENTROK' : ''}</small></div>)}
          {editable ? (
            <>
              <label className="flex items-center gap-1.5">VLAN <input className={inputSm} value={info?.vlan ?? ''} placeholder="mis. 10" onChange={(e) => setInfo({ vlan: e.target.value })} /></label>
              <label className="flex items-center gap-1.5">Catatan <input className={inputSm} value={info?.note ?? ''} placeholder="mis. uplink ke gedung B" onChange={(e) => setInfo({ note: e.target.value })} /></label>
              {cur.length === 0 && loose.length > 0 && (
                <select className={select} value="" onChange={(e) => { const l = mine.find((x) => x.id === e.target.value); if (l) updateLink(l.id, l.a === dev.id ? { portA: `${prefix}${sel}` } : { portB: `${prefix}${sel}` }) }}>
                  <option value="">Pasang kabel ke port ini…</option>
                  {loose.map((l) => <option key={l.id} value={l.id}>{names[side(l).peer] ?? side(l).peer} ({l.kind})</option>)}
                </select>
              )}
            </>
          ) : (info?.vlan || info?.note) && <div><small className="text-slate-500">{info.vlan ? `VLAN ${info.vlan}` : ''}{info.vlan && info.note ? ' · ' : ''}{info.note ?? ''}</small></div>}
        </div>
      )}
    </div>
  )
}
