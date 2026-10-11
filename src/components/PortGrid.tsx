import { useState } from 'react'
import { useDataStore } from '../dataStore'
import type { DeviceProps, Link } from '../types'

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
  const cur = sel !== null ? byPort.get(sel) ?? [] : []
  const info = sel !== null ? dev.portInfo?.[String(sel)] : undefined
  const setInfo = (patch: { vlan?: string; note?: string }) => updateDevice(dev.id, { portInfo: { ...dev.portInfo, [String(sel)]: { ...info, ...patch } } })

  return (
    <div className="ports">
      <div className="ports-head"><b>Port</b> <small>{used}/{total || '?'} terpakai{loose.length ? ` · ${loose.length} kabel tanpa nomor port` : ''}{over ? ' · ⚠ melebihi jumlah port' : ''}</small></div>
      <div className="port-grid">
        {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
          const ls = byPort.get(n) ?? []
          const cls = ls.length > 1 ? 'bad' : ls.length ? 'used' : ''
          const v = dev.portInfo?.[String(n)]?.vlan
          return (
            <button key={n} className={`port ${cls}${sel === n ? ' sel' : ''}`} onClick={() => setSel(sel === n ? null : n)}
              title={ls.length ? ls.map((l) => `→ ${names[side(l).peer] ?? side(l).peer} (${(l.a === dev.id ? l.portB : l.portA) || '?'})`).join('\n') : 'kosong'}>
              {n}{v ? <i>{v}</i> : null}
            </button>
          )
        })}
      </div>
      {sel !== null && (
        <div className="port-detail">
          <div><b>Port {sel}</b> {cur.length === 0 && <small>kosong</small>}</div>
          {cur.map((l) => <div key={l.id}>→ {names[side(l).peer] ?? side(l).peer} <small>port {(l.a === dev.id ? l.portB : l.portA) || '?'} · {l.kind}{cur.length > 1 ? ' · BENTROK' : ''}</small></div>)}
          {editable ? (
            <>
              <label>VLAN <input value={info?.vlan ?? ''} placeholder="mis. 10" onChange={(e) => setInfo({ vlan: e.target.value })} /></label>
              <label>Catatan <input value={info?.note ?? ''} placeholder="mis. uplink ke gedung B" onChange={(e) => setInfo({ note: e.target.value })} /></label>
              {cur.length === 0 && loose.length > 0 && (
                <select value="" onChange={(e) => { const l = mine.find((x) => x.id === e.target.value); if (l) updateLink(l.id, l.a === dev.id ? { portA: `${prefix}${sel}` } : { portB: `${prefix}${sel}` }) }}>
                  <option value="">Pasang kabel ke port ini…</option>
                  {loose.map((l) => <option key={l.id} value={l.id}>{names[side(l).peer] ?? side(l).peer} ({l.kind})</option>)}
                </select>
              )}
            </>
          ) : (info?.vlan || info?.note) && <div><small>{info.vlan ? `VLAN ${info.vlan}` : ''}{info.vlan && info.note ? ' · ' : ''}{info.note ?? ''}</small></div>}
        </div>
      )}
    </div>
  )
}
