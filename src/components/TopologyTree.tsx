// Topologi R: pohon per gedung. Router di inti kampus, switch bertingkat, AP diringkas; perangkat mati dan yang ikut
// terputus terlihat. Ponsel memakai komponen yang sama (kartu gedung bisa dilipat, detail di bottom sheet).
// Grafik lama (ring, pola, simulasi kabel) tetap ada di balik "Lihat grafik".
import { useMemo, useRef, useState } from 'react'
import { BottomSheet } from '@astryxdesign/core/BottomSheet'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Selector } from '@astryxdesign/core/Selector'
import { TextInput } from '@astryxdesign/core/TextInput'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { colorVars, radiusVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useAlarms } from '../alarms'
import { buildGraph, impactOf, shortestPath, useAnalysis } from '../analysis'
import type { Data } from '../dataStore'
import { floorName } from '../dataUtil'
import { ChevronDown, ChevronRight, Maximize2, Search, X } from '../icons'
import { effStatus, useLiveDevices } from '../live'
import { usePhone } from '../shell/phone'
import { useMapStore } from '../store'
import { mq } from '../styles/app.stylex'
import { buildTree, type ApLeaf, type TreeNode } from '../topology/tree'
import type { DeviceProps, Link } from '../types'
import DeviceIcon from './DeviceIcon'
import { StatusIcon } from './StatusIcon'

const KIND = { fiber: 'Fiber', utp: 'UTP', wireless: 'Wireless' } as const
const TYPE = { router: 'Router', switch: 'Switch', server: 'Server', ap: 'Access point' } as const

const s = stylex.create({
  root: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, backgroundColor: colorVars['--color-background-body'] },
  bar: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: spacingVars['--spacing-2'], padding: spacingVars['--spacing-3'] },
  search: { flexGrow: 1, maxWidth: { default: 260, [mq.phone]: '100%' }, flexBasis: { default: 'auto', [mq.phone]: '100%' } },
  alert: { fontSize: 12, fontWeight: 600, color: colorVars['--color-error'], borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-error'], borderRadius: 999, paddingInline: spacingVars['--spacing-2'], paddingBlock: 2 },
  spacer: { flex: 1 },
  body: { flex: 1, minHeight: 0, display: 'flex' },
  scroll: { flex: 1, minWidth: 0, overflow: 'auto', paddingInline: spacingVars['--spacing-3'], paddingBlockEnd: spacingVars['--spacing-6'] },
  core: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: spacingVars['--spacing-2'], paddingBlockEnd: spacingVars['--spacing-3'], marginBlockEnd: spacingVars['--spacing-3'], borderBottomWidth: 2, borderBottomStyle: 'solid', borderBottomColor: colorVars['--color-border'] },
  eyebrow: { fontSize: 11, fontWeight: 600, letterSpacing: 0.6, color: colorVars['--color-text-secondary'] },
  coreRow: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: spacingVars['--spacing-2'] },
  cols: { display: 'grid', gridTemplateColumns: { default: 'repeat(auto-fill, minmax(250px, 1fr))', [mq.phone]: '1fr' }, gap: spacingVars['--spacing-3'], alignItems: 'start' },
  col: { borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-container'], backgroundColor: colorVars['--color-background-surface'], padding: spacingVars['--spacing-2'] },
  colHead: { display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-2'], width: '100%', minHeight: { default: 32, '@media (pointer: coarse)': 44 }, paddingInline: spacingVars['--spacing-1'], background: 'none', borderWidth: 0, cursor: 'pointer', textAlign: 'start', color: colorVars['--color-text-primary'], fontWeight: 600 },
  downBadge: { fontSize: 11, fontWeight: 600, color: colorVars['--color-error'] },
  muted: { fontSize: 12, fontWeight: 400, color: colorVars['--color-text-secondary'] },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-2'] },
  nested: { marginInlineStart: 14, paddingBlockStart: spacingVars['--spacing-2'] },
  // garis kabel ke induk: warna dan gaya per jenis, merah putus-putus bila putus
  wire: { paddingInlineStart: spacingVars['--spacing-2'], borderInlineStartStyle: 'solid', borderInlineStartWidth: 2, borderInlineStartColor: colorVars['--color-border-emphasized'] },
  fiber: { borderInlineStartWidth: 4, borderInlineStartColor: colorVars['--color-accent'] },
  wireless: { borderInlineStartStyle: 'dashed' },
  broken: { borderInlineStartStyle: 'dashed', borderInlineStartColor: colorVars['--color-error'] },
  wireText: { fontSize: 10.5, color: colorVars['--color-text-secondary'], marginBlockEnd: 2 },
  brokenText: { color: colorVars['--color-error'], fontWeight: 600 },
  node: {
    display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-2'], width: '100%', minHeight: 46, textAlign: 'start', cursor: 'pointer',
    paddingInline: spacingVars['--spacing-2'], paddingBlock: spacingVars['--spacing-1'],
    borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-element'],
    backgroundColor: { default: colorVars['--color-background-surface'], ':hover': colorVars['--color-background-muted'] },
    color: colorVars['--color-text-primary'], outlineColor: colorVars['--color-accent'],
  },
  nodeDown: { borderColor: colorVars['--color-error'] },
  nodeCut: { opacity: 0.55 },
  nodeOn: { outlineStyle: 'solid', outlineWidth: 2, outlineColor: colorVars['--color-accent'] },
  nodeDim: { opacity: 0.25 },
  text: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 },
  name: { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  ip: { fontSize: 11.5, fontFamily: 'var(--font-family-code)', color: colorVars['--color-text-secondary'] },
  tag: { fontSize: 11, fontWeight: 700, color: colorVars['--color-error'] },
  apRow: { display: 'flex', flexWrap: 'wrap', gap: spacingVars['--spacing-1'], marginBlockStart: spacingVars['--spacing-1'], marginInlineStart: 14 },
  pill: { display: 'inline-flex', alignItems: 'center', gap: spacingVars['--spacing-1'], minHeight: { default: 26, '@media (pointer: coarse)': 40 }, paddingInline: spacingVars['--spacing-2'], borderRadius: 999, borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], backgroundColor: 'transparent', fontSize: 12, cursor: 'pointer', color: colorVars['--color-text-primary'], textAlign: 'start' },
  extra: { fontSize: 12, color: colorVars['--color-text-secondary'], paddingBlockStart: spacingVars['--spacing-3'] },
  legend: { display: 'flex', flexWrap: 'wrap', gap: spacingVars['--spacing-3'], paddingInline: spacingVars['--spacing-3'], paddingBlockStart: spacingVars['--spacing-2'], paddingBlockEnd: { default: spacingVars['--spacing-2'], [mq.phone]: 24 }, fontSize: 12, color: colorVars['--color-text-secondary'], borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: colorVars['--color-border'] },
  key: { display: 'inline-flex', alignItems: 'center', gap: spacingVars['--spacing-1'] },
  line: { display: 'inline-block', width: 18, borderTopWidth: 2, borderTopStyle: 'solid', borderTopColor: colorVars['--color-border-emphasized'] },
  lineFiber: { borderTopWidth: 4, borderTopColor: colorVars['--color-accent'] },
  lineWireless: { borderTopStyle: 'dashed' },
  lineBroken: { borderTopStyle: 'dashed', borderTopColor: colorVars['--color-error'] },
  drawer: { width: 340, flexShrink: 0, overflowY: 'auto', borderInlineStartWidth: 1, borderInlineStartStyle: 'solid', borderInlineStartColor: colorVars['--color-border'], backgroundColor: colorVars['--color-background-surface'] },
  detail: { display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-3'], padding: spacingVars['--spacing-4'], color: colorVars['--color-text-primary'] },
  detailHead: { display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-2'] },
  warn: { borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-error'], borderRadius: radiusVars['--radius-element'], padding: spacingVars['--spacing-2'], color: colorVars['--color-error'], fontSize: 13 },
  dl: { display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: spacingVars['--spacing-3'], rowGap: spacingVars['--spacing-1'], margin: 0, fontSize: 13 },
  dt: { color: colorVars['--color-text-secondary'] },
  dd: { margin: 0, textAlign: 'end', minWidth: 0, overflowWrap: 'anywhere' },
  actions: { display: 'flex', gap: spacingVars['--spacing-2'], flexWrap: 'wrap' },
})

interface Ctx {
  status: (p: DeviceProps) => 'up' | 'down' | 'none'
  cut: Set<string>
  match: Set<string> | null
  lit: Set<string>
  sel: string | null
  pick: (id: string) => void
  showAp: boolean
}

const tone = (st: 'up' | 'down' | 'none') => (st === 'none' ? 'unknown' : st)

function Node({ p, c }: { p: DeviceProps; c: Ctx }) {
  const st = c.status(p)
  const cut = st !== 'down' && c.cut.has(p.id)
  return (
    <button
      type="button"
      {...stylex.props(s.node, st === 'down' && s.nodeDown, cut && s.nodeCut, (c.sel === p.id || c.lit.has(p.id)) && s.nodeOn, c.match && !c.match.has(p.id) && s.nodeDim)}
      aria-pressed={c.sel === p.id}
      aria-label={`${p.name}, ${TYPE[p.type]}, ${st === 'down' ? 'Mati' : cut ? 'Terputus' : st === 'up' ? 'Normal' : 'Tak diketahui'}`}
      onClick={() => c.pick(p.id)}
    >
      <DeviceIcon type={p.type} className="size-4 shrink-0" />
      <span {...stylex.props(s.text)}>
        <span {...stylex.props(s.name)}>{p.name}</span>
        <span {...stylex.props(s.ip)}>{p.ip || 'tanpa IP'}</span>
      </span>
      {st === 'down' ? <span {...stylex.props(s.tag)}>Mati</span> : cut && <span {...stylex.props(s.muted)}>Terputus</span>}
      <StatusIcon tone={tone(st)} />
    </button>
  )
}

function Wire({ link, broken }: { link: Link; broken: boolean }) {
  return <p {...stylex.props(s.wireText, broken && s.brokenText)}>{KIND[link.kind]}{link.portA || link.portB ? ` · ${link.portA ?? '?'} ↔ ${link.portB ?? '?'}` : ''}{broken ? ' · putus' : ''}</p>
}

// AP diringkas jadi satu pil ("7 AP · 1 mati"); terbuka bila diminta, atau saat ada yang dicari atau dipilih
function Aps({ aps, parentDown, c }: { aps: ApLeaf[]; parentDown: boolean; c: Ctx }) {
  const [open, setOpen] = useState(false)
  if (!aps.length) return null
  const down = aps.filter((a) => c.status(a.p) === 'down').length
  const expanded = c.showAp || open || aps.some((a) => a.p.id === c.sel || c.lit.has(a.p.id) || c.match?.has(a.p.id))
  return (
    <div {...stylex.props(s.apRow)}>
      {!expanded || !c.showAp ? (
        <button type="button" {...stylex.props(s.pill, parentDown && s.nodeCut)} aria-expanded={expanded} onClick={() => setOpen((v) => !v)}>
          <StatusIcon tone={parentDown || down ? 'down' : 'up'} size={12} />
          {parentDown ? `Terputus: ${aps.map((a) => a.p.name).join(', ')}` : `${aps.length} AP${down ? ` · ${down} mati` : ''}`}
        </button>
      ) : null}
      {expanded && aps.map((a) => (
        <button key={a.p.id} type="button" {...stylex.props(s.pill, (c.status(a.p) !== 'down' && c.cut.has(a.p.id)) && s.nodeCut, (c.sel === a.p.id || c.lit.has(a.p.id)) && s.nodeOn, c.match && !c.match.has(a.p.id) && s.nodeDim)} aria-pressed={c.sel === a.p.id} onClick={() => c.pick(a.p.id)}>
          <StatusIcon tone={tone(c.status(a.p))} size={12} />
          {a.p.name}
        </button>
      ))}
    </div>
  )
}

function Branch({ n, c }: { n: TreeNode; c: Ctx }) {
  const broken = c.status(n.p) === 'down' || c.cut.has(n.p.id)
  return (
    <li {...stylex.props(n.link && s.wire, n.link?.kind === 'fiber' && s.fiber, n.link?.kind === 'wireless' && s.wireless, broken && !!n.link && s.broken)}>
      {n.link ? <Wire link={n.link} broken={broken} /> : <p {...stylex.props(s.wireText)}>Belum tersambung</p>}
      <Node p={n.p} c={c} />
      <Aps aps={n.aps} parentDown={c.status(n.p) === 'down' || c.cut.has(n.p.id)} c={c} />
      {n.kids.length > 0 && (
        <ul {...stylex.props(s.list, s.nested)}>
          {n.kids.map((k) => <Branch key={k.p.id} n={k} c={c} />)}
        </ul>
      )}
    </li>
  )
}

export default function TopologyTree({ data, onGraph }: { data: Data; onGraph: () => void }) {
  const phone = usePhone()
  const live = useLiveDevices()
  const hl = useAnalysis((a) => a.hl)
  const sim = useAnalysis((a) => a.sim)
  const alarms = useAlarms((a) => a.active)
  const [query, setQuery] = useState('')
  const [building, setBuilding] = useState('all')
  const [showAp, setShowAp] = useState(false)
  // Perangkat yang dipilih di tempat lain (peta, palette) juga terpilih di pohon
  const picked = useMapStore((m) => m.selectedId)
  const [sel, setSel] = useState<string | null>(phone ? null : picked) // ponsel: lembar detail tidak membuka sendiri saat masuk
  const [seen, setSeen] = useState(picked)
  if (picked !== seen) { setSeen(picked); setSel(picked) }
  const [folded, setFolded] = useState<Set<string>>(new Set())
  const rootRef = useRef<HTMLDivElement>(null)

  const devices = useMemo(() => data.devices.features.map((f) => f.properties), [data.devices])
  const byId = useMemo(() => new Map(devices.map((p) => [p.id, p])), [devices])
  const tree = useMemo(() => buildTree(devices, data.links), [devices, data.links])
  const graph = useMemo(() => buildGraph(data.devices, data.links), [data.devices, data.links])
  const status = (p: DeviceProps) => effStatus(p, live)
  const downIds = devices.filter((p) => status(p) === 'down').map((p) => p.id)
  const cut = new Set(downIds.length ? impactOf(graph, data.devices, downIds).affected : [])
  const cutAp = [...cut].filter((id) => byId.get(id)?.type === 'ap').length

  const bName = (id: string) => data.buildings.find((b) => b.id === id)?.name.trim() ?? id
  const where = (p: DeviceProps) => `${bName(p.building)} · ${floorName(data.buildings.find((b) => b.id === p.building), p.level)}`
  const kw = query.trim().toLowerCase()
  const match = kw ? new Set(devices.filter((p) => `${p.name} ${p.ip} ${p.room} ${bName(p.building)}`.toLowerCase().includes(kw)).map((p) => p.id)) : null

  const goMap = (id: string) => {
    const p = byId.get(id)
    if (!p) return
    useMapStore.getState().select(p.id, p.level, p.building)
    useMapStore.getState().setView('peta')
  }
  const pick = (id: string) => {
    if (sim) return useAnalysis.getState().toggleSimDevice(id)
    setSel((cur) => (cur === id ? null : id))
  }
  // ponsel: seleksi di peta ikut dilepas, supaya memilih perangkat yang sama lagi membuka lembarnya
  const close = () => { setSel(null); if (phone && picked === sel) useMapStore.getState().select(null) }
  const ctx: Ctx = { status, cut, match, lit: new Set(hl?.devices ?? []), sel, pick, showAp }

  // masalah dulu: gedung dengan perangkat mati naik ke atas
  const problems = (id: string) => devices.filter((p) => p.building === id && (status(p) === 'down' || cut.has(p.id))).length
  const columns = tree.columns
    .filter((col) => building === 'all' || col.id === building)
    .sort((a, b) => problems(b.id) - problems(a.id) || bName(a.id).localeCompare(bName(b.id)))

  const selDev = sel ? byId.get(sel) : undefined
  const detail = selDev && (() => {
    const st = status(selDev)
    const cables = data.links.filter((l) => l.a === selDev.id || l.b === selDev.id)
    const routes = tree.core.flatMap((r) => shortestPath(graph, selDev.id, r.id) ?? []).sort((a, b) => a.meters - b.meters)
    const up = routes[0]
    const upName = up && byId.get(up.nodes[1] ?? '')?.name
    const affected = impactOf(graph, data.devices, [selDev.id]).affected
    const alarm = alarms.find((a) => a.device === selDev.id && a.state !== 'resolved')
    const row = (k: string, v: string) => <><dt {...stylex.props(s.dt)}>{k}</dt><dd {...stylex.props(s.dd)}>{v}</dd></>
    return (
      <div {...stylex.props(s.detail)} role="region" aria-label={`Detail ${selDev.name}`}>
        <div {...stylex.props(s.detailHead)}>
          <StatusIcon tone={tone(st)} size={16} />
          <span {...stylex.props(s.text)}>
            <span {...stylex.props(s.name)}>{selDev.name}</span>
            <span {...stylex.props(s.muted)}>{TYPE[selDev.type]} · {where(selDev)}</span>
          </span>
          <IconButton label="Tutup detail" variant="ghost" size="sm" icon={<X aria-hidden="true" className="size-4" />} onClick={close} />
        </div>
        {st === 'down' && <p {...stylex.props(s.warn)} role="status">Tidak merespons{alarm ? ` sejak ${new Date(alarm.opened).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}.</p>}
        <dl {...stylex.props(s.dl)}>
          {row('IP', selDev.ip || 'tanpa IP')}
          {selDev.mac ? row('MAC', selDev.mac) : null}
          {row('Uplink', upName ?? (selDev.type === 'router' ? 'Inti kampus' : 'Tidak ada jalur'))}
          {row('Kabel', `${cables.length}${selDev.ports ? ` dari ${selDev.ports} port` : ''}`)}
          {selDev.room ? row('Ruang', data.rooms.features.find((r) => r.properties.id === selDev.room)?.properties.name || selDev.room) : null}
        </dl>
        {affected.length > 0 && (
          <div>
            <p {...stylex.props(s.eyebrow)}>{st === 'down' ? 'TERDAMPAK' : 'IKUT PUTUS BILA MATI'} · {affected.length}</p>
            <p {...stylex.props(s.muted)}>{affected.map((id) => byId.get(id)?.name ?? id).join(', ')}</p>
          </div>
        )}
        <div {...stylex.props(s.actions)}>
          <Button size="sm" variant="primary" label="Lihat di peta" onClick={() => goMap(selDev.id)} />
          <Button size="sm" variant="secondary" label="Jalur uplink" isDisabled={!up} onClick={() => up && useAnalysis.getState().set({ kind: 'path', devices: up.nodes, links: up.links })} />
        </div>
      </div>
    )
  })()

  const legend = (label: string, extra?: stylex.StyleXStyles) => <span {...stylex.props(s.key)}><i {...stylex.props(s.line, extra)} />{label}</span>

  return (
    <div ref={rootRef} {...stylex.props(s.root)}>
      <div {...stylex.props(s.bar)}>
        <div {...stylex.props(s.search)}>
          <TextInput type="search" size="sm" label="Cari perangkat di topologi" isLabelHidden placeholder="Cari perangkat, IP, gedung" startIcon={<Search aria-hidden="true" className="size-4" />} value={query} onChange={setQuery} hasClear />
        </div>
        <Selector label="Gedung" isLabelHidden size="sm" value={building} onChange={(v) => setBuilding(v ?? 'all')} options={[{ value: 'all', label: 'Semua gedung' }, ...tree.columns.map((col) => ({ value: col.id, label: bName(col.id) }))]} />
        {downIds.length > 0 && <span {...stylex.props(s.alert)} role="status">{downIds.length} mati{cutAp ? ` · ${cutAp} AP terdampak` : ''}</span>}
        <span {...stylex.props(s.spacer)} />
        {hl && <Button size="sm" variant="secondary" label="Hapus sorotan" onClick={() => useAnalysis.getState().set(null)} />}
        <ToggleButton size="sm" label="Tampilkan AP" isPressed={showAp} onPressedChange={setShowAp} />
        <Button size="sm" variant="ghost" label="Lihat grafik" onClick={onGraph} />
        {!phone && <IconButton size="sm" variant="ghost" label="Layar penuh" tooltip="Layar penuh" icon={<Maximize2 aria-hidden="true" className="size-4" />} onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : rootRef.current?.requestFullscreen?.())} />}
      </div>
      <div {...stylex.props(s.body)}>
        <div {...stylex.props(s.scroll)}>
          {!devices.length && <p {...stylex.props(s.muted)}>Belum ada perangkat untuk digambar. Tambahkan perangkat di mode edit.</p>}
          {tree.core.length > 0 && (
            <div {...stylex.props(s.core)}>
              <p {...stylex.props(s.eyebrow)}>INTI KAMPUS</p>
              <div {...stylex.props(s.coreRow)}>
                {tree.core.map((p) => <div key={p.id}><Node p={p} c={ctx} /></div>)}
              </div>
            </div>
          )}
          <div {...stylex.props(s.cols)}>
            {columns.map((col) => {
              const n = devices.filter((p) => p.building === col.id && p.type !== 'router').length
              const down = devices.filter((p) => p.building === col.id && status(p) === 'down').length
              const shut = folded.has(col.id) && !match
              return (
                <section key={col.id} {...stylex.props(s.col)} aria-label={bName(col.id)}>
                  <button type="button" {...stylex.props(s.colHead)} aria-expanded={!shut} onClick={() => setFolded((f) => { const next = new Set(f); if (!next.delete(col.id)) next.add(col.id); return next })}>
                    {shut ? <ChevronRight aria-hidden="true" className="size-4" /> : <ChevronDown aria-hidden="true" className="size-4" />}
                    <span {...stylex.props(s.name, s.spacer)}>{bName(col.id)}</span>
                    {down > 0 && <span {...stylex.props(s.downBadge)}>{down} mati</span>}
                    <span {...stylex.props(s.muted)}>{n}</span>
                  </button>
                  {!shut && (
                    <ul {...stylex.props(s.list)}>
                      {col.roots.map((r) => (r.p.type === 'ap'
                        ? <li key={r.p.id}>{r.link && <Wire link={r.link} broken={status(r.p) === 'down' || cut.has(r.p.id)} />}<Node p={r.p} c={ctx} /></li>
                        : <Branch key={r.p.id} n={r} c={ctx} />))}
                    </ul>
                  )}
                </section>
              )
            })}
          </div>
          {tree.extra.length > 0 && <p {...stylex.props(s.extra)}>Jalur cadangan: {tree.extra.map((l) => `${byId.get(l.a)?.name} ↔ ${byId.get(l.b)?.name}`).join(', ')}</p>}
        </div>
        {!phone && detail && <aside {...stylex.props(s.drawer)}>{detail}</aside>}
      </div>
      <div {...stylex.props(s.legend)}>
        {legend('Fiber', s.lineFiber)}
        {legend('UTP')}
        {legend('Wireless', s.lineWireless)}
        {legend('Putus', s.lineBroken)}
      </div>
      {phone && (
        <BottomSheet isOpen={!!selDev} onOpenChange={(v) => !v && close()} label="Detail perangkat" height="60dvh">
          {detail}
        </BottomSheet>
      )}
    </div>
  )
}
