import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { ChevronLeft, Layers, PanelLeftClose, PencilRuler, Search, X } from '../icons'
import type { Data } from '../dataStore'
import { canEdit, useMe } from '../collab'
import { countStatus, effStatus, fmtAgo, useLive, useLiveDevices } from '../live'
import { useAnalysis } from '../analysis'
import { useMapStore } from '../store'
import DeviceDetail from './DeviceDetail'
import { MapDisplay } from './Insights'
import { Fold } from './editor/kit/Fold'
import PinsSection from './PinsSection'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { t as tx, fw, u, withClass } from '../styles/ui'
import { kit } from '../styles/kit'
import DeviceIcon from './DeviceIcon'
import type { Building, DeviceProps, DeviceType, Devices, RoomProps } from '../types'
import { webmcpFormProps, webmcpParamProps } from '../webmcp'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { EmptyState as AstryxEmptyState } from '@astryxdesign/core/EmptyState'
import { Button as AstryxButton } from '@astryxdesign/core/Button'
import { EmptyFigure } from './EmptyFigure'
import { DeviceStatus } from './DeviceStatus'
import { List, ListItem } from '@astryxdesign/core/List'
import { floorLabel, floorName as floorNameOf } from '../dataUtil'
import { TWIN_FOCUS, refocus } from './refocus'

const TR = 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke'
const focusRing = { default: null, ':focus-visible': 'solid' } as const

const styles = stylex.create({
  mark: { borderRadius: r.chip, backgroundColor: c.surfaceWarning, paddingInline: '0.125rem', color: c.fg },
  // space-y-N Tailwind: margin bawah di semua anak kecuali yang terakhir
  gap1: { marginBlockEnd: { default: '0.25rem', ':nth-last-child(1)': 0 } },
  gapHalf: { marginBlockEnd: { default: '0.125rem', ':nth-last-child(1)': 0 } },
  rowBtn: { display: 'block', width: '100%', textAlign: 'left' },
  kbdOn: { backgroundColor: c.surfaceAccent, boxShadow: '0 0 0 2px var(--color-accent)' },
  kbdOnIdle: { backgroundColor: { default: c.surfaceAccent, ':hover': { default: null, [bp.hover]: c.surface } }, boxShadow: '0 0 0 2px var(--color-accent)' },
  rowTop: { display: 'flex', alignItems: 'center', gap: '0.5rem' },
  rowName: { minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  // Meta (IP · gedung · lantai) membungkus ke baris kedua, tidak memotong kata
  rowSub: { marginLeft: '1.5rem', overflowWrap: 'anywhere' },
  mono: { fontFamily: 'var(--font-mono)' },
  muted: { color: c.muted },
  num: { fontVariantNumeric: 'tabular-nums' },
  root: { display: 'flex', minHeight: 0, flex: 1, flexDirection: 'column', backgroundColor: 'transparent', color: c.fg },
  top: { flex: 'none', paddingInline: '1rem', paddingTop: '1rem', paddingBottom: '0.75rem' },
  topHidden: { display: 'none' },
  searchRow: { display: 'flex', alignItems: 'center', gap: '0.5rem' },
  form: { position: 'relative', minWidth: 0, flex: 1 },
  searchIcon: { pointerEvents: 'none', position: 'absolute', top: '50%', left: '0.625rem', width: '1rem', height: '1rem', translate: '0 -50%', color: c.subtle },
  searchInput: { paddingInline: '2rem', '::-webkit-search-cancel-button': { appearance: 'none' } },
  clear: {
    position: 'absolute',
    top: '50%',
    right: { default: '0.5rem', [bp.coarse]: 0 },
    display: 'flex',
    width: { default: '1.5rem', [bp.coarse]: '2.75rem' },
    height: { default: '1.5rem', [bp.coarse]: '2.75rem' },
    translate: '0 -50%',
    cursor: 'pointer',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: r.pill,
    color: { default: c.muted, ':hover': { default: null, [bp.hover]: c.fg } },
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } },
    transitionProperty: TR,
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    outlineStyle: focusRing,
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  kbd: { display: { default: null, '@media (pointer: coarse)': 'none' }, pointerEvents: 'none', position: 'absolute', top: '50%', right: '0.5rem', translate: '0 -50%' },
  collapse: { display: { default: 'inline-flex', '@media (width < 700px)': 'none' } },
  summary: { marginTop: '0.75rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', color: c.muted, fontVariantNumeric: 'tabular-nums' },
  down: {
    display: 'inline-flex',
    cursor: 'pointer',
    alignItems: 'center',
    gap: '0.5rem',
    borderRadius: r.pill,
    borderWidth: 1,
    borderStyle: 'solid',
    paddingInline: '0.75rem',
    paddingBlock: '0.25rem',
    transitionProperty: TR,
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    outlineStyle: focusRing,
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
    outlineOffset: { default: null, ':focus-visible': 2 },
    minHeight: { default: null, [bp.coarse]: '2.75rem' },
  },
  downOn: { borderColor: 'var(--color-border-error)', backgroundColor: c.surfaceError, color: c.error },
  downOff: { borderColor: c.border, color: c.fg, backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } } },
  dot: { width: '0.5rem', height: '0.5rem', borderRadius: r.pill },
  dotOn: { backgroundColor: c.errorFill },
  dotOff: { backgroundColor: c.neutral },
  banner: { marginTop: '0.5rem', borderRadius: r.tile, borderWidth: 1, borderStyle: 'solid', paddingInline: '0.75rem', paddingBlock: '0.5rem' },
  bannerErr: { borderColor: 'var(--color-border-error)', backgroundColor: c.surfaceError, color: c.error },
  bannerWarn: { borderColor: 'var(--color-border-warning)', backgroundColor: c.surfaceWarning, color: c.warning },
  tools: { display: 'flex', flex: 'none', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', backgroundColor: c.surface, paddingInline: '1rem', paddingBlock: '0.5rem' },
  tag: { display: 'inline-flex', alignItems: 'center', gap: '0.25rem', borderRadius: r.pill, borderWidth: 1, borderStyle: 'solid', borderColor: c.border, backgroundColor: c.bg, paddingInline: '0.5rem', paddingBlock: '0.125rem', color: c.fg, fontVariantNumeric: 'tabular-nums' },
  tagX: { cursor: 'pointer', borderRadius: r.pill, padding: '0.125rem', color: c.accent, backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surfaceAccent } } },
  icon: { width: '1rem', height: '1rem', flexShrink: 0 },
  body: { minHeight: 0, flex: 1, overflowX: 'hidden', overflowY: 'auto', padding: '1rem' },
  types: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem' },
  // Chip saring = pil (sama dengan chip '14 mati' dan Spotlight); cincin fokus dari checkbox tersembunyi
  chip: { borderRadius: r.pill, outline: { default: null, ':has(:focus-visible)': '2px solid var(--color-accent)' }, outlineOffset: '2px' },
  typesTight: { marginBottom: '0.75rem' },
  typesLoose: { marginBlock: '0.75rem' },
  dim: { opacity: 0.3 },
  hintTop: { marginBottom: '0.5rem' },
  hintSec: { marginTop: '1rem', marginBottom: '0.5rem' },
  more: { display: 'inline-flex', marginTop: '0.5rem' },
  h2: { marginBottom: '0.5rem', color: c.fg },
  attn: { marginBottom: '1rem' },
  buildings: { overflow: 'hidden', borderRadius: r.tile, borderWidth: 1, borderStyle: 'solid', borderColor: c.hairline },
  block: { display: 'block' },
  trunc: { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  barTrack: { marginTop: '0.5rem', display: 'flex', height: '0.25rem', overflow: 'hidden', borderRadius: r.pill, backgroundColor: c.surface2 },
  bar: { height: '100%', backgroundColor: c.error },
  back: {
    marginLeft: '-0.25rem',
    display: 'flex',
    width: '100%',
    cursor: 'pointer',
    alignItems: 'center',
    gap: '0.25rem',
    borderRadius: r.pill,
    paddingInline: '0.25rem',
    paddingBlock: '0.25rem',
    textAlign: 'left',
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } },
    transitionProperty: TR,
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    outlineStyle: focusRing,
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  backName: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  backFloor: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: c.muted },
  layers: { maxHeight: '45%', flex: 'none', overflowY: 'auto', paddingInline: '0.75rem', paddingBlock: '0.25rem' },
  edit: { flex: 'none', paddingInline: '1rem', paddingBlock: '0.75rem' },
  // Lembar ponsel: Lapisan + Edit peta ikut digulir bersama daftar, supaya lembar setengah memberi ruang ke isi
  footInline: { marginInline: '-1rem', maxHeight: 'none', overflowY: 'visible' },
  footTop: { marginTop: '1rem' },
})

const LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', ap: 'Access point', server: 'Server' }
const TYPES = Object.keys(LABEL) as DeviceType[]

type SearchHit = { kind: 'device'; d: DeviceProps } | { kind: 'room'; r: RoomProps }

function highlightText(text: string, q: string): ReactNode {
  if (!q || !text) return text
  const idx = text.toLowerCase().indexOf(q)
  if (idx === -1) return text
  return (
    <>
      {text.slice(0, idx)}
      <mark {...stylex.props(styles.mark)}>{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  )
}

function extraMatch(d: DeviceProps, q: string): { field: 'MAC' | 'Model' | 'Ruang' | 'Catatan'; value: string } | null {
  if (!q) return null
  if (d.name.toLowerCase().includes(q) || d.ip.toLowerCase().includes(q)) return null
  if (d.mac?.toLowerCase().includes(q)) return { field: 'MAC', value: d.mac }
  if (d.model?.toLowerCase().includes(q)) return { field: 'Model', value: d.model }
  if (d.room.toLowerCase().includes(q)) return { field: 'Ruang', value: d.room }
  if (d.notes?.toLowerCase().includes(q)) return { field: 'Catatan', value: d.notes }
  return null
}

interface DevicePanelProps {
  buildings: Building[]
  devices: Devices
  data: Data
  onCollapse?: () => void
  onEnterEdit?: () => void
  onEditDevice?: (id: string) => void
  onPreloadEditor?: () => void
  externalDetail?: boolean // detail perangkat tampil di kartu inspektor kanan (desktop), bukan di panel ini
}

// Baris perangkat di daftar pencarian, daftar lantai, dan ringkasan "down". id/kbdActive hanya dipakai hasil pencarian (navigasi keyboard).
function DeviceRow({ d, id, selected, kbdActive, down, name, line2, extra, gap, onSelect }: { d: DeviceProps; id?: string; selected: boolean; kbdActive?: boolean; down: boolean; name: ReactNode; line2: ReactNode; extra?: ReactNode; gap: 'gap1' | 'gapHalf'; onSelect: () => void }) {
  return (
    <button id={id} type="button" data-dev-row={d.id} /* native: baris daftar */ {...stylex.props(kit.item, selected ? kit.itemOn : kit.itemOff, styles.rowBtn, kbdActive && (selected ? styles.kbdOn : styles.kbdOnIdle), styles[gap])} onClick={() => { onSelect(); refocus(TWIN_FOCUS.row(d.id), '[data-insp-title]') }}>
      <span {...stylex.props(styles.rowTop, fw.title)}>
        <DeviceIcon type={d.type} />
        <span {...stylex.props(styles.rowName)}>{name}</span>
        {down && <DeviceStatus tone="down" />}
      </span>
      <small {...stylex.props(kit.sub, styles.rowSub)}>{line2}</small>
      {extra}
    </button>
  )
}

export default function DevicePanel({ buildings, devices, data, onCollapse, onEnterEdit, onEditDevice, onPreloadEditor, externalDetail }: DevicePanelProps) {
  const live = useLiveDevices()
  const ok = useLive((s) => s.ok)
  const enabled = useLive((s) => s.enabled)
  const stale = useLive((s) => s.stale)
  const source = useLive((s) => s.source)
  const seen = useLive((s) => s.seen)
  const hl = useAnalysis((s) => s.hl)
  const setHl = useAnalysis((s) => s.set)
  const role = useMe((s) => s.role)
  const { view, setView, closeInspector, inspecting: inspectingRaw, searchFocusTick, level, buildingId, types, statusFilter, setStatusFilter, toggleDownOnly, query, selectedId, toggleType, setQuery, select, setBuilding, setLevel, showCoverage, wallDb, setCoverage } = useMapStore(useShallow((s) => ({ view: s.view, setView: s.setView, closeInspector: s.closeInspector, inspecting: s.inspecting, searchFocusTick: s.searchFocusTick, level: s.level, buildingId: s.buildingId, types: s.types, statusFilter: s.statusFilter, setStatusFilter: s.setStatusFilter, toggleDownOnly: s.toggleDownOnly, query: s.query, selectedId: s.selectedId, toggleType: s.toggleType, setQuery: s.setQuery, select: s.select, setBuilding: s.setBuilding, setLevel: s.setLevel, showCoverage: s.showCoverage, wallDb: s.wallDb, setCoverage: s.setCoverage })))

  const searchRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [activeIdx, setActiveIdx] = useState(0)
  const [showAll, setShowAll] = useState(false)

  // Ganti gedung/lantai/saringan = isi baru: mulai dari atas, bukan posisi gulir daftar sebelumnya
  useEffect(() => { bodyRef.current?.scrollTo({ top: 0 }) }, [buildingId, level, statusFilter])

  useEffect(() => {
    if (searchFocusTick > 0) requestAnimationFrame(() => { searchRef.current?.focus(); searchRef.current?.select() })
  }, [searchFocusTick])

  const allProps = useMemo(() => devices.features.map((f) => f.properties), [devices])
  const isDown = (d: { id: string; status: 'up' | 'down'; sim?: boolean }) => effStatus(d, live) === 'down'
  const counts = useMemo(() => countStatus(allProps, live), [allProps, live])
  const downCount = counts.down
  const toolsActive = (view === 'peta' && showCoverage) || !!hl

  const building = buildings.find((b) => b.id === buildingId) ?? buildings[0]
  const overview = !buildingId
  const q = query.trim().toLowerCase()
  const inspecting = inspectingRaw && !externalDetail
  const selectedDevice = selectedId ? devices.features.find((f) => f.properties.id === selectedId)?.properties : undefined

  const searchMatchedAll = useMemo(() => {
    if (!q) return []
    return allProps.filter((d) => `${d.name} ${d.ip} ${d.room} ${d.mac ?? ''} ${d.model ?? ''} ${d.notes ?? ''}`.toLowerCase().includes(q))
  }, [allProps, q])

  const searchTypeCounts = useMemo(() => {
    const counts: Record<DeviceType, number> = { router: 0, switch: 0, ap: 0, server: 0 }
    for (const d of searchMatchedAll) {
      if (statusFilter === 'all' || effStatus(d, live) === 'down') counts[d.type]++
    }
    return counts
  }, [searchMatchedAll, statusFilter, live])

  const floorDevicesAll = useMemo(
    () => allProps.filter((d) => d.building === building.id && d.level === level),
    [allProps, building.id, level],
  )

  const floorCounts = useMemo(() => {
    const counts: Record<DeviceType, number> = { router: 0, switch: 0, ap: 0, server: 0 }
    for (const d of floorDevicesAll) {
      if (statusFilter === 'all' || effStatus(d, live) === 'down') counts[d.type]++
    }
    return counts
  }, [floorDevicesAll, statusFilter, live])

  const overviewDownList = useMemo(() => {
    if (q || !overview) return []
    return allProps.filter((d) => types[d.type] && effStatus(d, live) === 'down')
  }, [q, overview, allProps, types, live])

  const list = useMemo(() => {
    const base = q ? searchMatchedAll : floorDevicesAll
    return base.filter((d) => types[d.type] && (statusFilter === 'all' || effStatus(d, live) === 'down'))
  }, [q, searchMatchedAll, floorDevicesAll, types, statusFilter, live])

  const floorName = (d: { building: string; level: number }) => floorLabel(buildings, d, true)

  const rooms = useMemo(() => {
    if (!q || statusFilter === 'down') return []
    return data.rooms.features.map((f) => f.properties).filter((r) => r.kind !== 'stair' && `${r.name} ${r.code ?? ''} ${r.use ?? ''}`.toLowerCase().includes(q)).slice(0, 30)
  }, [q, statusFilter, data.rooms])

  const searchHits: SearchHit[] = useMemo(() => {
    if (!q) return []
    return [...list.map((d) => ({ kind: 'device' as const, d })), ...rooms.map((r) => ({ kind: 'room' as const, r }))]
  }, [q, list, rooms])

  const clampedIdx = searchHits.length ? Math.min(activeIdx, searchHits.length - 1) : -1

  useEffect(() => {
    if (q && clampedIdx >= 0 && !inspecting) {
      document.getElementById(`search-hit-${clampedIdx}`)?.scrollIntoView({ block: 'nearest' })
    }
  }, [q, clampedIdx, inspecting])

  const activateHit = (hit: SearchHit) => {
    if (hit.kind === 'device') select(hit.d.id, hit.d.level, hit.d.building)
    else {
      setBuilding(hit.r.building)
      setLevel(hit.r.level)
      if (view !== 'peta') setView('peta')
    }
  }

  const activeFloorLabel = floorNameOf(building, level)
  // Lembar ponsel (detail tidak di kartu kanan): footer masuk ke area gulir
  const sheet = !externalDetail
  const footer = (
    <>
      {/* Lapisan, pewarnaan, sumber status: dilipat supaya daftar tetap jadi isi utama */}
      <div {...stylex.props(styles.layers, u.ruleT, sheet && [styles.footInline, styles.footTop])}>
        <Fold icon={Layers} label="Lapisan peta">
          <MapDisplay data={data} />
        </Fold>
      </div>
      {canEdit(role) && onEnterEdit && (
        <div data-twin="edit" {...stylex.props(styles.edit, u.ruleT, sheet && styles.footInline)}>
          <Button label="Edit peta" variant="secondary" size="sm" icon={<PencilRuler aria-hidden="true" {...stylex.props(styles.icon)} />} onPointerEnter={onPreloadEditor} onFocus={onPreloadEditor} onClick={onEnterEdit} width="100%" />
        </div>
      )}
    </>
  )

  return (
    <aside aria-label="Panel perangkat dan eksplorasi" {...stylex.props(styles.root)}>
      {/* Lembar ponsel + inspektor: cari dan ringkasan disembunyikan supaya detail dapat seluruh tinggi lembar (Kembali memunculkannya lagi) */}
      <div {...stylex.props(u.ruleB, styles.top, inspecting && styles.topHidden)}>
        <div {...stylex.props(styles.searchRow)}>
          <form
            {...stylex.props(styles.form)}
            onSubmit={(e) => {
              e.preventDefault()
              const fd = new FormData(e.currentTarget)
              const v = String(fd.get('query') ?? '')
              setQuery(v)
              setActiveIdx(0)
              if (inspecting) closeInspector()
            }}
            {...webmcpFormProps({
              name: 'search_device',
              description: 'Search campus network devices by name, IP address, MAC address, or room.',
              autoSubmit: true,
            })}
          >
            <Search {...stylex.props(styles.searchIcon)} aria-hidden="true" />
            <input
              // native: pencarian dengan petunjuk /, navigasi panah, dan parameter WebMCP
              ref={searchRef}
              name="query"
              aria-label="Cari perangkat, IP, MAC, atau ruangan"
              {...webmcpParamProps('Search query matching device name, IP, MAC address, or room name.')}
              {...stylex.props(kit.field, kit.input, kit.search, styles.searchInput)}
              type="search"
              placeholder="Cari perangkat, IP"
              aria-activedescendant={q && !inspecting && clampedIdx >= 0 ? `search-hit-${clampedIdx}` : undefined}
              value={query}
              onChange={(e) => {
                const v = e.target.value
                setQuery(v)
                setActiveIdx(0)
                if (inspecting) closeInspector()
              }}
              onKeyDown={(e) => {
                if (q && !inspecting && searchHits.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    setActiveIdx((i) => (i + 1) % searchHits.length)
                    return
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    setActiveIdx((i) => (i - 1 + searchHits.length) % searchHits.length)
                    return
                  }
                  if (e.key === 'Enter' && clampedIdx >= 0) {
                    e.preventDefault()
                    activateHit(searchHits[clampedIdx])
                    return
                  }
                }
                if (e.key === 'Escape') {
                  if (query) {
                    e.stopPropagation()
                    setQuery('')
                    setActiveIdx(0)
                  } else {
                    e.currentTarget.blur()
                  }
                }
              }}
            />
            {query ? (
              <button
                type="button"
                // native: tombol hapus di dalam kolom pencarian
                {...stylex.props(styles.clear)}
                title="Bersihkan pencarian"
                aria-label="Bersihkan pencarian"
                onClick={() => { setQuery(''); setActiveIdx(0); if (inspecting) closeInspector() }}
              >
                <X aria-hidden="true" {...stylex.props(styles.icon)} />
              </button>
            ) : (
              <kbd {...stylex.props(kit.kbd, styles.kbd)}>/</kbd>
            )}
          </form>
          {onCollapse && (
            <span data-twin="panel-close" {...stylex.props(styles.collapse)}><IconButton label="Sembunyikan panel" tooltip="Sembunyikan panel (Ctrl+\)" variant="ghost" size="sm" icon={<PanelLeftClose aria-hidden="true" {...stylex.props(styles.icon)} />} onClick={onCollapse} /></span>
          )}
        </div>

        {/* Declarative WebMCP forms for status filter & device detail lookup (sr-only, synced with UI state).
            tabIndex -1: tak terlihat, jadi di luar urutan Tab; agen tetap mengirimnya lewat WebMCP */}
        <form
          {...stylex.props(u.srOnly)}
          onSubmit={(e) => {
            e.preventDefault()
            const st = String(new FormData(e.currentTarget).get('status') ?? 'all')
            setStatusFilter(st === 'down' ? 'down' : 'all')
            closeInspector()
          }}
          {...webmcpFormProps({
            name: 'filter_devices_by_status',
            description: 'Filter the campus device list and map by operational status (all or down).',
            autoSubmit: true,
          })}
        >
          <select
            name="status"
            aria-label="Filter status perangkat"
            tabIndex={-1}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value === 'down' ? 'down' : 'all')}
            {...webmcpParamProps('Status filter: "down" to show only DOWN devices, or "all" to show all devices.')}
          >
            <option value="all">Semua status</option>
            <option value="down">DOWN saja</option>
          </select>
          <button type="submit" tabIndex={-1}>Terapkan filter status</button>
        </form>

        <form
          {...stylex.props(u.srOnly)}
          onSubmit={(e) => {
            e.preventDefault()
            const id = String(new FormData(e.currentTarget).get('deviceId') ?? '')
            const feat = devices.features.find((f) => f.properties.id === id)
            if (feat) select(feat.properties.id, feat.properties.level, feat.properties.building)
          }}
          {...webmcpFormProps({
            name: 'get_device_detail',
            description: 'Open the detail panel for a specific network device and focus it on the map.',
            autoSubmit: true,
          })}
        >
          <select
            name="deviceId"
            aria-label="Pilih perangkat untuk detail"
            tabIndex={-1}
            value={selectedId ?? ''}
            onChange={(e) => {
              const feat = devices.features.find((f) => f.properties.id === e.target.value)
              if (feat) select(feat.properties.id, feat.properties.level, feat.properties.building)
            }}
            {...webmcpParamProps('Device ID to inspect.')}
          >
            <option value="">Pilih perangkat…</option>
            {devices.features.map((f) => (
              <option key={f.properties.id} value={f.properties.id}>
                {f.properties.name} ({f.properties.ip || 'tanpa IP'})
              </option>
            ))}
          </select>
          <button type="submit" tabIndex={-1}>Buka detail perangkat</button>
        </form>

        {/* Ringkasan status satu baris; chip "mati" menyaring daftar (dan peta) ke perangkat mati */}
        <div {...stylex.props(styles.summary, tx.caption)}>
          <span>{enabled ? `${counts.up}/${counts.total} merespons` : `${counts.total} perangkat · ping dimatikan`}</span>
          <button
            type="button"
            // native: chip saring bergaya pil (toggle), bukan tombol aksi
            aria-pressed={statusFilter === 'down'}
            title={statusFilter === 'down' ? 'Tampilkan semua perangkat' : 'Tampilkan hanya perangkat mati'}
            onClick={() => { if (inspecting) closeInspector(); toggleDownOnly() }}
            {...stylex.props(styles.down, fw.title, statusFilter === 'down' ? styles.downOn : styles.downOff)}
          >
            <span aria-hidden="true" {...stylex.props(styles.dot, downCount > 0 ? styles.dotOn : styles.dotOff)} />
            {downCount} mati
          </button>
        </div>
        {!ok ? (
          <p {...stylex.props(styles.banner, styles.bannerErr, tx.caption)}>Server pemantau tidak merespons.</p>
        ) : enabled && stale && (
          <p {...stylex.props(styles.banner, styles.bannerWarn, tx.caption)}>
            {source === 'librenms' ? 'LibreNMS tidak bisa diakses' : 'Probe kampus tidak melapor'}{seen ? ` sejak ${fmtAgo(seen)} lalu` : ''}. Status yang tampil adalah status terakhir yang diterima.
          </p>
        )}
      </div>

      {toolsActive && (
        <div {...stylex.props(styles.tools, u.ruleB, tx.caption)}>
          {view === 'peta' && showCoverage && (
            <span {...stylex.props(styles.tag, fw.title)}>
              <span>Coverage WiFi · {wallDb} dB</span>
              <button type="button" /* native: bagian chip */ {...stylex.props(styles.tagX)} title="Tutup coverage WiFi" aria-label="Tutup coverage WiFi" onClick={() => setCoverage(false)}>
                <X aria-hidden="true" {...stylex.props(styles.icon)} />
              </button>
            </span>
          )}
          {hl && (
            <span {...stylex.props(styles.tag, fw.title)}>
              <span>{hl.kind === 'path' ? 'Jalur' : 'Dampak'} ({hl.devices.length})</span>
              <button type="button" {...stylex.props(styles.tagX)} title="Hapus sorotan" aria-label="Hapus sorotan" onClick={() => setHl(null)}>
                <X aria-hidden="true" {...stylex.props(styles.icon)} />
              </button>
            </span>
          )}
        </div>
      )}

      {/* Detail perangkat tanpa pudar tepi: tombol utama 'Buka halaman perangkat' tidak boleh tampil bergradien di tepi bawah */}
      <div ref={bodyRef} {...withClass(inspecting && selectedDevice ? undefined : 'nm-scroll-fade-y', stylex.props(styles.body))}>
        {inspecting && selectedDevice ? (
          <DeviceDetail
            device={selectedDevice}
            data={data}
            onBack={() => { const id = selectedId; select(null); if (id) refocus(TWIN_FOCUS.row(id), TWIN_FOCUS.search) }}
            onEdit={onEditDevice}
            onPreloadEditor={onPreloadEditor}
          />
        ) : (
          <>
              {q ? (
                <>
                  {/* Chip tipe hanya bila ada yang bisa disaring: di ponsel sentuh 2 baris 44px mendorong judul kosong keluar lembar setengah (126px). Sama di tampilan mati dan lantai */}
                  {TYPES.some((t) => searchTypeCounts[t] > 0) && <div {...stylex.props(styles.types, styles.typesTight)}>
                    {TYPES.filter((t) => searchTypeCounts[t] > 0 || !types[t]).map((t) => (
                      <label key={t} {...stylex.props(kit.chip, styles.chip, styles.num)}>
                        <input type="checkbox" {...stylex.props(u.srOnly)} checked={types[t]} onChange={() => toggleType(t)} />
                        <DeviceIcon type={t} label={false} xstyle={!types[t] ? styles.dim : undefined} /> {LABEL[t]} <span {...stylex.props(styles.muted)}>{searchTypeCounts[t]}</span>
                      </label>
                    ))}
                  </div>}

                  {!list.length && !rooms.length ? (
                    <AstryxEmptyState icon={<EmptyFigure name="Sieve" label="Sieve: filter tanpa hasil" wideOnly />}
                      isCompact
                      title="Tidak ada perangkat atau ruangan yang cocok"
                      description="Coba ubah kata kunci pencarian atau reset filter status."
                      actions={(
                        <AstryxButton
                          size="sm"
                          variant="secondary"
                          label={statusFilter === 'down' ? 'Tampilkan semua status' : 'Reset pencarian'}
                          onClick={() => {
                            if (statusFilter === 'down') setStatusFilter('all')
                            else { setQuery(''); setActiveIdx(0) }
                          }}
                        />
                      )}
                    />
                  ) : (
                    <>
                      {list.length > 0 && (
                        <>
                          <p {...stylex.props(kit.hint, styles.hintTop, styles.num)}>Perangkat ({list.length})</p>
                          <div>
                            {(showAll ? list : list.slice(0, 100)).map((d, i) => {
                              const extra = extraMatch(d, q)
                              const kbdActive = i === clampedIdx
                              return (
                                <DeviceRow
                                  key={d.id}
                                  d={d}
                                  id={`search-hit-${i}`}
                                  selected={d.id === selectedId}
                                  kbdActive={kbdActive}
                                  down={isDown(d)}
                                  gap="gap1"
                                  name={highlightText(d.name, q)}
                                  line2={<><span {...stylex.props(styles.mono)}>{d.ip ? highlightText(d.ip, q) : '—'}</span> · {floorName(d)}</>}
                                  extra={extra && (
                                    <small {...stylex.props(kit.sub, styles.rowSub, styles.muted)}>
                                      {extra.field}: {highlightText(extra.value, q)}
                                    </small>
                                  )}
                                  onSelect={() => select(d.id, d.level, d.building)}
                                />
                              )
                            })}
                          </div>
                          {!showAll && list.length > 100 && (
                            <span {...stylex.props(styles.more)}><Button label={`Tampilkan semua (${list.length})`} variant="secondary" size="sm" onClick={() => setShowAll(true)} width="100%" /></span>
                          )}
                        </>
                      )}
                      {rooms.length > 0 && (
                        <>
                          <p {...stylex.props(kit.hint, styles.hintSec, styles.num)}>Ruangan ({rooms.length})</p>
                          <div>
                            {rooms.map((r, j) => {
                              const hitIdx = list.length + j
                              const kbdActive = hitIdx === clampedIdx
                              return (
                                <button
                                  key={r.id}
                                  id={`search-hit-${hitIdx}`}
                                  type="button"
                                  {...stylex.props(kit.item, kit.itemOff, styles.rowBtn, kbdActive && styles.kbdOnIdle, styles.gap1)}
                                  onClick={() => { setBuilding(r.building); setLevel(r.level); if (view !== 'peta') setView('peta') }}
                                >
                                  <span {...stylex.props(styles.trunc, fw.title)}>
                                    {r.code ? <>{highlightText(r.code, q)} · </> : null}
                                    {r.name ? highlightText(r.name, q) : '(tanpa nama)'}
                                  </span>
                                  <small {...stylex.props(kit.sub, styles.trunc)}>{floorName(r)}{r.use ? <> · {highlightText(r.use, q)}</> : null}</small>
                                </button>
                              )
                            })}
                          </div>
                        </>
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  <form
                    {...stylex.props(u.srOnly)}
                    onSubmit={(e) => {
                      e.preventDefault()
                      const bId = String(new FormData(e.currentTarget).get('buildingId') ?? '')
                      setBuilding(bId)
                    }}
                    {...webmcpFormProps({
                      name: 'filter_by_building',
                      description: 'Filter the campus map and device list to a specific building, or empty for all buildings.',
                      autoSubmit: true,
                    })}
                  >
                    <select
                      name="buildingId"
                      {...stylex.props(kit.field, kit.input, kit.select, tx.body, fw.title)}
                      value={buildingId}
                      onChange={(e) => setBuilding(e.target.value)}
                      aria-label="Pilih gedung"
                      tabIndex={-1}
                      {...webmcpParamProps('Building ID to focus on, or empty string for all buildings.')}
                    >
                      <option value="">Semua gedung</option>
                      {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  </form>

                  {overview ? (
                    <>
                      {statusFilter === 'down' ? (
                        <>
                          {downCount > 0 && <div {...stylex.props(styles.types, styles.typesLoose)}>
                            {TYPES.map((t) => (
                              <label key={t} {...stylex.props(kit.chip, styles.chip)}>
                                <input type="checkbox" {...stylex.props(u.srOnly)} checked={types[t]} onChange={() => toggleType(t)} />
                                <DeviceIcon type={t} label={false} xstyle={!types[t] ? styles.dim : undefined} /> {LABEL[t]}
                              </label>
                            ))}
                          </div>}
                          {overviewDownList.length === 0 ? (
                            <AstryxEmptyState icon={<EmptyFigure name="Hub" label="Hub: tidak ada perangkat mati" wideOnly />}
                              isCompact
                              title={downCount === 0 ? 'Tidak ada perangkat mati' : 'Tidak ada perangkat mati untuk filter ini'}
                              actions={<AstryxButton size="sm" variant="secondary" label="Tampilkan semua" onClick={() => setStatusFilter('all')} />}
                            />
                          ) : (
                            <div>
                              {overviewDownList.map((d) => (
                                <DeviceRow key={d.id} d={d} selected={d.id === selectedId} down gap="gapHalf" name={d.name} line2={<><span {...stylex.props(styles.mono)}>{d.ip || '—'}</span> · {floorName(d)}</>} onSelect={() => select(d.id, d.level, d.building)} />
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          {overviewDownList.length > 0 && (
                            <>
                              <h2 {...stylex.props(styles.h2, tx.caption, fw.title)}>Perlu perhatian</h2>
                              <div {...stylex.props(styles.attn)}>
                                {overviewDownList.slice(0, 8).map((d) => (
                                  <DeviceRow key={d.id} d={d} selected={d.id === selectedId} down gap="gapHalf" name={d.name} line2={<><span {...stylex.props(styles.mono)}>{d.ip || '—'}</span> · {floorName(d)}</>} onSelect={() => select(d.id, d.level, d.building)} />
                                ))}
                              </div>
                            </>
                          )}
                          <h2 {...stylex.props(styles.h2, tx.caption, fw.title)}>Gedung</h2>
                          {/* Baris dipisah garis tipis (hasDividers); bar status hanya untuk gedung yang punya perangkat mati */}
                          <div {...stylex.props(styles.buildings)}>
                            <List hasDividers edge="padded">
                              {buildings.map((b) => {
                                const ds = allProps.filter((d) => d.building === b.id)
                                const { down, none, total } = countStatus(ds, live)
                                return (
                                  <ListItem
                                    key={b.id}
                                    label={<span {...stylex.props(styles.trunc, fw.title)}>{b.name}</span>}
                                    onClick={() => setBuilding(b.id)}
                                    endContent={down > 0 ? <DeviceStatus tone="down" label={`${down} mati`} /> : undefined}
                                    description={
                                      <span {...stylex.props(styles.block)}>
                                        <span {...stylex.props(styles.block, tx.caption, styles.muted, styles.num)}>{b.floors.length} lantai, {total} perangkat{none > 0 ? `, ${none} tidak dipantau` : ''}</span>
                                        {down > 0 && (
                                          <span {...stylex.props(styles.barTrack)} role="img" aria-label={`${down} mati dari ${total} perangkat`}>
                                            <span {...stylex.props(styles.bar)} style={{ width: `${(down / total) * 100}%` }} />
                                          </span>
                                        )}
                                      </span>
                                    }
                                  />
                                )
                              })}
                            </List>
                          </div>
                          <p {...stylex.props(kit.hint, styles.hintSec)} id="jenis-peta">Jenis perangkat di peta</p>
                          <div {...stylex.props(styles.types)} role="group" aria-labelledby="jenis-peta">
                            {TYPES.map((t) => (
                              <label key={t} {...stylex.props(kit.chip, styles.chip, styles.num)}>
                                <input type="checkbox" {...stylex.props(u.srOnly)} checked={types[t]} onChange={() => toggleType(t)} />
                                <DeviceIcon type={t} label={false} xstyle={!types[t] ? styles.dim : undefined} /> {LABEL[t]} <span {...stylex.props(styles.muted)}>{allProps.filter((d) => d.type === t).length}</span>
                              </label>
                            ))}
                          </div>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      {/* Lantai dipilih lewat rail di peta; di sini cukup gedung aktif dan jalan kembali */}
                      <button
                        type="button"
                        // native: baris gedung aktif (ikon + dua teks terpotong), bukan tombol aksi
                        {...stylex.props(styles.back)}
                        title="Kembali ke semua gedung"
                        onClick={() => setBuilding('')}
                      >
                        <ChevronLeft aria-hidden="true" {...stylex.props(styles.icon, styles.muted)} />
                        <span {...stylex.props(styles.backName, fw.title)}>{building.name}</span>
                        <span {...stylex.props(styles.backFloor, tx.caption)}>· {activeFloorLabel}</span>
                      </button>

                      {TYPES.some((t) => floorCounts[t] > 0) && <div {...stylex.props(styles.types, styles.typesLoose)}>
                        {TYPES.filter((t) => floorCounts[t] > 0 || !types[t]).map((t) => (
                          <label key={t} {...stylex.props(kit.chip, styles.chip, styles.num)}>
                            <input type="checkbox" {...stylex.props(u.srOnly)} checked={types[t]} onChange={() => toggleType(t)} />
                            <DeviceIcon type={t} label={false} xstyle={!types[t] ? styles.dim : undefined} /> {LABEL[t]} <span {...stylex.props(styles.muted)}>{floorCounts[t]}</span>
                          </label>
                        ))}
                      </div>}

                      <p {...stylex.props(kit.hint, styles.hintTop, styles.num)}>Perangkat di {activeFloorLabel} ({list.length})</p>
                      {list.length === 0 ? (
                        <AstryxEmptyState
                          isCompact
                          icon={<EmptyFigure name="Elevator" label="Elevator: lantai ini kosong" surface="var(--color-bg)" wideOnly />}
                          title="Tidak ada perangkat di lantai ini"
                          description="Tidak ada perangkat yang cocok dengan filter di lantai ini."
                          actions={<Button label="Tampilkan semua" variant="secondary" size="sm" onClick={() => { setStatusFilter('all'); TYPES.forEach((t) => { if (!types[t]) toggleType(t) }) }} />}
                        />
                      ) : (
                        <div>
                          {(showAll ? list : list.slice(0, 100)).map((d) => (
                            <DeviceRow key={d.id} d={d} selected={d.id === selectedId} down={isDown(d)} gap="gapHalf" name={d.name} line2={<><span {...stylex.props(styles.mono)}>{d.ip || '—'}</span>{d.room ? ` · ${d.room}` : ''}</>} onSelect={() => select(d.id, d.level, d.building)} />
                          ))}
                          {!showAll && list.length > 100 && (
                            <span {...stylex.props(styles.more)}><Button label={`Tampilkan semua (${list.length})`} variant="secondary" size="sm" onClick={() => setShowAll(true)} width="100%" /></span>
                          )}
                        </div>
                      )}
                    </>
                  )}
                  <PinsSection data={data} />
                </>
              )}
          </>
        )}
        {sheet && !(inspecting && selectedDevice) && footer}
      </div>

      {!sheet && footer}
    </aside>
  )
}
