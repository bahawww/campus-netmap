import { useState } from 'react'
import { AlertTriangle } from '../icons'
import { useDataStore } from '../dataStore'
import type { DeviceProps, Link } from '../types'
import { portConflict } from '../links'
import { poeUsage } from '../poe'
import { Selector } from '@astryxdesign/core/Selector'
import { TextInput } from '@astryxdesign/core/TextInput'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { t, fw, u } from '../styles/ui'
import { pct, unit } from '../format'

const styles = stylex.create({
  root: { marginBlock: '0.5rem' },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.25rem' },
  strong: { color: c.fg },
  muted: { color: c.muted },
  num: { fontVariantNumeric: 'tabular-nums' },
  over: { display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: c.error },
  icon: { width: '1rem', height: '1rem', flexShrink: 0 },
  grid: { marginTop: '0.25rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(28px,1fr))', gap: '0.25rem' },
  port: {
    position: 'relative',
    minHeight: { default: '1.75rem', [bp.coarse]: '2.75rem' },
    cursor: 'pointer',
    borderRadius: r.ctl,
    borderWidth: 1,
    borderStyle: 'solid',
    paddingBlock: '0.25rem',
    transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    filter: { default: null, ':hover': { default: null, [bp.hover]: 'brightness(95%)' } },
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  portClash: { borderColor: c.error, backgroundColor: c.surfaceError, color: c.error },
  portUsed: { borderColor: 'color-mix(in oklab, var(--color-success) 50%, transparent)', backgroundColor: c.surfaceSuccess, color: c.success },
  portEmpty: { borderColor: c.border, backgroundColor: c.surface, color: c.muted },
  portSel: { outlineStyle: 'solid', outlineWidth: 2, outlineColor: c.accent },
  vlan: { display: 'block', lineHeight: 1, color: c.muted, fontStyle: 'normal' },
  detail: { marginTop: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', borderRadius: r.ctl, backgroundColor: c.surface, padding: '0.75rem' },
  poe: { marginTop: '0.5rem', borderColor: c.border, borderTopWidth: 1, borderTopStyle: 'solid', paddingTop: '0.5rem' },
  poeHead: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.25rem' },
  poeOver: { color: c.error },
  poeWarn: { color: c.warning },
  track: { marginTop: '0.25rem', height: '0.375rem', width: '100%', overflow: 'hidden', borderRadius: r.pill, backgroundColor: c.surface },
  bar: { height: '100%', borderRadius: r.pill, transitionProperty: 'width', transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
  barOver: { backgroundColor: c.errorFill },
  barWarn: { backgroundColor: c.warningFill },
  barOk: { backgroundColor: c.successFill },
})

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
    <div {...stylex.props(styles.root, t.caption)}>
      <div {...stylex.props(styles.head)}>
        <strong {...stylex.props(fw.title, styles.strong)}>Port</strong>
        <span {...stylex.props(styles.muted, styles.num)}>
          {total ? `${used}/${total} terpakai` : `${used} terpakai · jumlah port belum diisi`}{loose.length ? ` · ${loose.length} kabel tanpa nomor port` : ''}
        </span>
        {over && (
          <small {...stylex.props(styles.over)}>
            <AlertTriangle aria-hidden="true" {...stylex.props(styles.icon)} />
            melebihi jumlah port
          </small>
        )}
      </div>
      <div {...stylex.props(styles.grid)}>
        {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
          const ls = byPort.get(n) ?? []
          const cls = clash(ls) ? styles.portClash : ls.length ? styles.portUsed : styles.portEmpty
          const v = dev.portInfo?.[String(n)]?.vlan
          return (
            <button
              key={n}
              type="button"
              // native: petak port (tile)
              aria-pressed={sel === n}
              {...stylex.props(styles.port, t.micro, fw.title, cls, sel === n && styles.portSel)}
              onClick={() => setSel(sel === n ? null : n)}
              title={ls.length ? ls.map((l) => `→ ${names[side(l).peer] ?? side(l).peer} (${(l.a === dev.id ? l.portB : l.portA) || '?'})`).join('\n') : 'kosong'}
            >
              {n}{v ? <i {...stylex.props(t.micro, styles.vlan)}>{v}</i> : null}
            </button>
          )
        })}
      </div>
      {sel !== null && (
        <div {...stylex.props(u.enter, styles.detail)}>
          <div><strong {...stylex.props(fw.title, styles.strong)}>Port {sel}</strong> {cur.length === 0 && <small {...stylex.props(styles.muted)}>kosong</small>}</div>
          {cur.map((l) => <div key={l.id}>→ {names[side(l).peer] ?? side(l).peer} <small {...stylex.props(styles.muted)}>port {(l.a === dev.id ? l.portB : l.portA) || '?'} · {l.kind}{cur.length > 1 ? ' · bentrok' : ''}</small></div>)}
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
          ) : (info?.vlan || info?.note) && <div><small {...stylex.props(styles.muted)}>{info.vlan ? `VLAN ${info.vlan}` : ''}{info.vlan && info.note ? ' · ' : ''}{info.note ?? ''}</small></div>}
        </div>
      )}
      {showPoe && poe && (
        <div {...stylex.props(styles.poe)}>
          <div {...stylex.props(styles.poeHead)}>
            <strong {...stylex.props(fw.title, styles.strong)}>PoE</strong>
            <small {...stylex.props(styles.num, poe.over ? styles.poeOver : poe.warn ? styles.poeWarn : styles.muted)}>
              {poe.budget !== null
                ? `${unit(poe.used, 'W', 1)} / ${unit(poe.budget, 'W')} (${pct(poe.pct ?? 0, 0)})${poe.over ? ' · melebihi anggaran' : poe.warn ? ' · hampir penuh' : ''}`
                : `${unit(poe.used, 'W', 1)} terpakai`}
            </small>
          </div>
          {poe.budget !== null && (
            <div {...stylex.props(styles.track)} role="progressbar" aria-label="Pemakaian PoE" aria-valuenow={Math.round(poe.used)} aria-valuemin={0} aria-valuemax={poe.budget}>
              <div
                {...stylex.props(styles.bar, poe.over ? styles.barOver : poe.warn ? styles.barWarn : styles.barOk)}
                style={{ width: `${Math.min(100, poe.pct ?? 0)}%` }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
