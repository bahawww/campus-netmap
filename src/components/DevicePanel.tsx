import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Activity, Building2, LogOut, PanelLeftClose, PencilRuler, Search, SlidersHorizontal, Users, X } from 'lucide-react'
import type { Data } from '../dataStore'
import { canEdit, me, useMe } from '../collab'
import { effStatus, SOURCE_NAME, useLive, useLiveDevices } from '../live'
import { useAnalysis } from '../analysis'
import { useMapStore } from '../store'
import DeviceDetail from './DeviceDetail'
import ThemeToggle from './ThemeToggle'
import { LiveTab, ToolsTab } from './Insights'
import { btn, chip, cx, dot, h2, hint, input, item, kbd, select as selectCls, sub } from '../ui'
import type { Building, DeviceProps, DeviceType, Devices, RoomProps } from '../types'
import { webmcpFormProps, webmcpParamProps } from '../webmcp'
import { EmptyState } from './ui/EmptyState'
import { StatusBadge } from './ui/StatusBadge'
import { floorLabel, floorName as floorNameOf } from '../dataUtil'

const LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', ap: 'Access Point', server: 'Server' }
const TYPES = Object.keys(LABEL) as DeviceType[]

type SearchHit = { kind: 'device'; d: DeviceProps } | { kind: 'room'; r: RoomProps }

function highlightText(text: string, q: string): ReactNode {
  if (!q || !text) return text
  const idx = text.toLowerCase().indexOf(q)
  if (idx === -1) return text
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded-xs bg-amber-100 px-0.5 text-slate-900">{text.slice(idx, idx + q.length)}</mark>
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
}

// Baris perangkat di daftar pencarian, daftar lantai, dan ringkasan "down". id/kbdActive hanya dipakai hasil pencarian (navigasi keyboard).
function DeviceRow({ d, id, selected, kbdActive, down, name, line2, extra, onSelect }: { d: DeviceProps; id?: string; selected: boolean; kbdActive?: boolean; down: boolean; name: ReactNode; line2: ReactNode; extra?: ReactNode; onSelect: () => void }) {
  return (
    <button id={id} type="button" className={cx(item(selected), 'block w-full text-left', kbdActive && 'bg-primary-50/70 ring-1 ring-primary-400')} onClick={onSelect}>
      <span className="flex items-center gap-2 font-medium">
        <span className={dot(d.type)} />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {down && <StatusBadge status="down" compact />}
      </span>
      <small className={cx(sub, 'ml-4.5 truncate font-mono')}>{line2}</small>
      {extra}
    </button>
  )
}

export default function DevicePanel({ buildings, devices, data, onCollapse, onEnterEdit, onEditDevice, onPreloadEditor }: DevicePanelProps) {
  const live = useLiveDevices()
  const ok = useLive((s) => s.ok)
  const enabled = useLive((s) => s.enabled)
  const stale = useLive((s) => s.stale)
  const source = useLive((s) => s.source)
  const hl = useAnalysis((s) => s.hl)
  const setHl = useAnalysis((s) => s.set)
  const role = useMe((s) => s.role)
  const myName = useMe((s) => s.name)
  const { view, setView, sideTab, setSideTab, inspecting, searchFocusTick, level, buildingId, types, statusFilter, setStatusFilter, toggleDownOnly, query, selectedId, toggleType, setQuery, select, setBuilding, setLevel, showCoverage, wallDb, setCoverage } = useMapStore(useShallow((s) => ({ view: s.view, setView: s.setView, sideTab: s.sideTab, setSideTab: s.setSideTab, inspecting: s.inspecting, searchFocusTick: s.searchFocusTick, level: s.level, buildingId: s.buildingId, types: s.types, statusFilter: s.statusFilter, setStatusFilter: s.setStatusFilter, toggleDownOnly: s.toggleDownOnly, query: s.query, selectedId: s.selectedId, toggleType: s.toggleType, setQuery: s.setQuery, select: s.select, setBuilding: s.setBuilding, setLevel: s.setLevel, showCoverage: s.showCoverage, wallDb: s.wallDb, setCoverage: s.setCoverage })))

  const searchRef = useRef<HTMLInputElement>(null)
  const [activeIdx, setActiveIdx] = useState(0)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    if (searchFocusTick > 0) requestAnimationFrame(() => { searchRef.current?.focus(); searchRef.current?.select() })
  }, [searchFocusTick])

  const isDown = (d: { id: string; status: 'up' | 'down'; sim?: boolean }) => effStatus(d, live) === 'down'
  const downCount = useMemo(() => devices.features.filter((f) => effStatus(f.properties, live) === 'down').length, [devices, live])
  const liveWarn = !ok || (enabled && stale)
  const toolsActive = (view === 'peta' && showCoverage) || !!hl
  const stripActive = toolsActive || statusFilter === 'down'

  const building = buildings.find((b) => b.id === buildingId) ?? buildings[0]
  const overview = !buildingId
  const q = query.trim().toLowerCase()
  const selectedDevice = selectedId ? devices.features.find((f) => f.properties.id === selectedId)?.properties : undefined

  const allProps = useMemo(() => devices.features.map((f) => f.properties), [devices])

  const searchMatchedAll = useMemo(() => {
    if (!q) return []
    return allProps.filter((d) => `${d.name} ${d.ip} ${d.room} ${d.mac ?? ''} ${d.model ?? ''} ${d.notes ?? ''}`.toLowerCase().includes(q))
  }, [allProps, q])

  const searchDownCount = useMemo(() => searchMatchedAll.filter((d) => effStatus(d, live) === 'down').length, [searchMatchedAll, live])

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

  const floorDownCount = useMemo(() => floorDevicesAll.filter((d) => effStatus(d, live) === 'down').length, [floorDevicesAll, live])

  const floorCounts = useMemo(() => {
    const counts: Record<DeviceType, number> = { router: 0, switch: 0, ap: 0, server: 0 }
    for (const d of floorDevicesAll) {
      if (statusFilter === 'all' || effStatus(d, live) === 'down') counts[d.type]++
    }
    return counts
  }, [floorDevicesAll, statusFilter, live])

  const overviewDownList = useMemo(() => {
    if (q || !overview || statusFilter !== 'down') return []
    return allProps.filter((d) => types[d.type] && effStatus(d, live) === 'down')
  }, [q, overview, statusFilter, allProps, types, live])

  const list = useMemo(() => {
    const base = q ? searchMatchedAll : floorDevicesAll
    return base.filter((d) => types[d.type] && (statusFilter === 'all' || effStatus(d, live) === 'down'))
  }, [q, searchMatchedAll, floorDevicesAll, types, statusFilter, live])

  const floorName = (d: { building: string; level: number }) => floorLabel(buildings, d, true)

  const floorDown = useMemo(() => {
    const set = new Set<number>()
    for (const f of devices.features) {
      if (f.properties.building === building.id && effStatus(f.properties, live) === 'down') set.add(f.properties.level)
    }
    return set
  }, [devices, building.id, live])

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
    if (q && clampedIdx >= 0 && !inspecting && sideTab === 'jelajah') {
      document.getElementById(`search-hit-${clampedIdx}`)?.scrollIntoView({ block: 'nearest' })
    }
  }, [q, clampedIdx, inspecting, sideTab])

  const activateHit = (hit: SearchHit) => {
    if (hit.kind === 'device') select(hit.d.id, hit.d.level, hit.d.building)
    else {
      setBuilding(hit.r.building)
      setLevel(hit.r.level)
      if (view !== 'peta') setView('peta')
    }
  }

  const orderedFloors = useMemo(() => [...building.floors].sort((a, b) => a.level - b.level), [building.floors])
  const activeFloorLabel = floorNameOf(building, level)

  const liveDotCls = !ok || downCount > 0 ? 'bg-red-500' : enabled && stale ? 'bg-amber-500' : enabled ? 'bg-emerald-500' : 'bg-slate-400'
  const liveText = !ok ? 'Pemantau mati' : downCount > 0 ? `${downCount} DOWN` : enabled && stale ? 'Tidak melapor' : enabled ? 'Live' : 'Ping mati' // label teks: warna saja tidak cukup (a11y)
  const liveDotTitle = !ok
    ? 'Server pemantau tidak merespons'
    : downCount > 0
      ? `${downCount} perangkat DOWN (${SOURCE_NAME[source]})`
      : enabled && stale
        ? `${SOURCE_NAME[source]} tidak melapor`
        : enabled
          ? `Live aktif (${SOURCE_NAME[source]})`
          : 'Ping dimatikan (perangkat tidak dipantau)'

  const downPill = (count: number) => (
    <button
      type="button"
      className={cx(
        'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium shadow-xs transition-colors tabular-nums',
        statusFilter === 'down'
          ? 'border-red-300 bg-red-50 font-semibold text-red-700 ring-1 ring-red-200'
          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
      )}
      aria-pressed={statusFilter === 'down'}
      onClick={toggleDownOnly}
    >
      <span className={cx('size-2 rounded-full', count > 0 ? 'bg-red-600' : 'bg-slate-300')} />
      <span>DOWN</span>
      <span className={statusFilter === 'down' ? 'text-red-600' : 'text-slate-400'}>{count}</span>
    </button>
  )

  return (
    <aside className="flex min-h-0 flex-1 flex-col border-r border-slate-200 bg-white text-slate-800 max-[700px]:border-r-0">
      <div className="flex-none border-b border-slate-200 px-3.5 pt-3 pb-2.5">
        <div className="flex items-center gap-2">
          <img src="/favicon.svg" alt="" className="size-7 flex-none" />
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight text-slate-900">Campus Netmap</h1>
          {onCollapse && (
            <button type="button" className={cx(btn('ghost', 'sm'), 'size-7 flex-none px-0 max-[700px]:hidden')} title="Sembunyikan sidebar (Ctrl+\)" aria-label="Sembunyikan sidebar" onClick={onCollapse}>
              <PanelLeftClose className="size-4" />
            </button>
          )}
        </div>

        <form
          className="relative mt-2"
          onSubmit={(e) => {
            e.preventDefault()
            const fd = new FormData(e.currentTarget)
            const v = String(fd.get('query') ?? '')
            setQuery(v)
            setActiveIdx(0)
            if (inspecting || (v.trim() && sideTab !== 'jelajah')) setSideTab('jelajah')
          }}
          {...webmcpFormProps({
            name: 'search_device',
            description: 'Search campus network devices by name, IP address, MAC address, or room.',
            autoSubmit: true,
          })}
        >
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            ref={searchRef}
            name="query"
            aria-label="Cari perangkat, IP, MAC, atau ruangan"
            {...webmcpParamProps('Search query matching device name, IP, MAC address, or room name.')}
            className={cx(input, 'pr-8 pl-8 [&::-webkit-search-cancel-button]:appearance-none')}
            type="search"
            placeholder="Cari perangkat, IP, MAC, ruangan…"
            aria-activedescendant={q && !inspecting && sideTab === 'jelajah' && clampedIdx >= 0 ? `search-hit-${clampedIdx}` : undefined}
            value={query}
            onChange={(e) => {
              const v = e.target.value
              setQuery(v)
              setActiveIdx(0)
              if (inspecting || (v.trim() && sideTab !== 'jelajah')) setSideTab('jelajah')
            }}
            onKeyDown={(e) => {
              if (q && !inspecting && sideTab === 'jelajah' && searchHits.length > 0) {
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
            <button type="button" className="absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700" title="Bersihkan pencarian" aria-label="Bersihkan pencarian" onClick={() => { setQuery(''); setActiveIdx(0); if (inspecting) setSideTab('jelajah') }}>
              <X className="size-3.5" />
            </button>
          ) : (
            <kbd className={cx(kbd, 'pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[10px]')}>/</kbd>
          )}
        </form>

        {/* Declarative WebMCP forms for status filter & device detail lookup (sr-only, synced with UI state) */}
        <form
          className="sr-only"
          onSubmit={(e) => {
            e.preventDefault()
            const st = String(new FormData(e.currentTarget).get('status') ?? 'all')
            setStatusFilter(st === 'down' ? 'down' : 'all')
            setSideTab('jelajah')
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
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value === 'down' ? 'down' : 'all')}
            {...webmcpParamProps('Status filter: "down" to show only DOWN devices, or "all" to show all devices.')}
          >
            <option value="all">Semua status</option>
            <option value="down">DOWN saja</option>
          </select>
          <button type="submit">Terapkan filter status</button>
        </form>

        <form
          className="sr-only"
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
                {f.properties.name} ({f.properties.ip || 'no IP'})
              </option>
            ))}
          </select>
          <button type="submit">Buka detail perangkat</button>
        </form>

        <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Panel navigasi">
          <button type="button" role="tab" aria-selected={!inspecting && sideTab === 'jelajah'} className={cx('flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors', !inspecting && sideTab === 'jelajah' ? 'bg-white text-primary-700 shadow-xs' : 'text-slate-600 hover:bg-white/60 hover:text-slate-900')} onClick={() => setSideTab('jelajah')}>
            <Building2 className="size-3.5 flex-none" />
            <span>Jelajah</span>
          </button>
          <button type="button" role="tab" aria-selected={!inspecting && sideTab === 'live'} className={cx('flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors', !inspecting && sideTab === 'live' ? 'bg-white text-primary-700 shadow-xs' : 'text-slate-600 hover:bg-white/60 hover:text-slate-900')} onClick={() => setSideTab('live')}>
            <Activity className="size-3.5 flex-none" />
            <span>Live</span>
            {downCount > 0 ? (
              <span className="min-w-4 rounded-full bg-red-600 px-1 text-center text-[11px] leading-4 font-bold text-white tabular-nums">{downCount}</span>
            ) : liveWarn ? (
              <span className="flex size-4 items-center justify-center rounded-full bg-amber-500 text-[11px] font-bold text-white" title="Sumber status live bermasalah">!</span>
            ) : enabled ? (
              <span className="size-1.5 rounded-full bg-emerald-500" />
            ) : null}
          </button>
          <button type="button" role="tab" aria-selected={!inspecting && sideTab === 'alat'} className={cx('flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors', !inspecting && sideTab === 'alat' ? 'bg-white text-primary-700 shadow-xs' : 'text-slate-600 hover:bg-white/60 hover:text-slate-900')} onClick={() => setSideTab('alat')}>
            <SlidersHorizontal className="size-3.5 flex-none" />
            <span>Alat</span>
            {toolsActive && <span className="size-1.5 rounded-full bg-primary-600" />}
          </button>
        </div>
      </div>

      {stripActive && (
        <div className="flex flex-none flex-wrap items-center gap-1.5 border-b border-slate-200 bg-primary-50/70 px-3.5 py-1.5 text-xs">
          {statusFilter === 'down' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 font-medium text-red-800 shadow-xs">
              <span>Hanya DOWN</span>
              <button type="button" className="cursor-pointer rounded-full p-0.5 text-red-600 hover:bg-red-100" title="Tampilkan semua status" aria-label="Tampilkan semua status" onClick={() => setStatusFilter('all')}>
                <X className="size-3" />
              </button>
            </span>
          )}
          {view === 'peta' && showCoverage && (
            <span className="inline-flex items-center gap-1 rounded-full border border-primary-200 bg-white px-2 py-0.5 font-medium text-primary-800 shadow-xs tabular-nums">
              <span>Coverage WiFi · {wallDb} dB</span>
              <button type="button" className="cursor-pointer rounded-full p-0.5 text-primary-600 hover:bg-primary-100" title="Tutup coverage WiFi" aria-label="Tutup coverage WiFi" onClick={() => setCoverage(false)}>
                <X className="size-3" />
              </button>
            </span>
          )}
          {hl && (
            <span className="inline-flex items-center gap-1 rounded-full border border-primary-200 bg-white px-2 py-0.5 font-medium text-primary-800 shadow-xs tabular-nums">
              <span>{hl.kind === 'path' ? 'Jalur' : 'Dampak'} ({hl.devices.length})</span>
              <button type="button" className="cursor-pointer rounded-full p-0.5 text-primary-600 hover:bg-primary-100" title="Hapus sorotan" aria-label="Hapus sorotan" onClick={() => setHl(null)}>
                <X className="size-3" />
              </button>
            </span>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3">
        {inspecting && selectedDevice ? (
          <DeviceDetail
            device={selectedDevice}
            data={data}
            onBack={() => select(null)}
            onEdit={onEditDevice}
            onPreloadEditor={onPreloadEditor}
          />
        ) : (
          <>
            {sideTab === 'jelajah' && (
              q ? (
                <>
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {downPill(searchDownCount)}
                    {TYPES.map((t) => (
                      <label key={t} className={cx(chip, 'tabular-nums')}>
                        <input type="checkbox" className="sr-only" checked={types[t]} onChange={() => toggleType(t)} />
                        <span className={cx(dot(t), !types[t] && 'opacity-30')} /> {LABEL[t]} <span className="text-slate-400">{searchTypeCounts[t]}</span>
                      </label>
                    ))}
                  </div>

                  {!list.length && !rooms.length ? (
                    <EmptyState
                      title="Tidak ada perangkat atau ruangan yang cocok"
                      description="Coba ubah kata kunci pencarian atau reset filter status."
                      actionLabel={statusFilter === 'down' ? 'Tampilkan semua status' : 'Reset pencarian'}
                      onAction={() => {
                        if (statusFilter === 'down') setStatusFilter('all')
                        else { setQuery(''); setActiveIdx(0) }
                      }}
                    />
                  ) : (
                    <>
                      {list.length > 0 && (
                        <>
                          <p className={cx(hint, 'mb-1.5 tabular-nums')}>Perangkat ({list.length})</p>
                          <div className="space-y-0.5">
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
                                  name={highlightText(d.name, q)}
                                  line2={<>{d.ip ? highlightText(d.ip, q) : '–'} · {floorName(d)}</>}
                                  extra={extra && (
                                    <small className={cx(sub, 'ml-4.5 truncate text-slate-600')}>
                                      {extra.field}: {highlightText(extra.value, q)}
                                    </small>
                                  )}
                                  onSelect={() => select(d.id, d.level, d.building)}
                                />
                              )
                            })}
                          </div>
                          {!showAll && list.length > 100 && (
                            <button type="button" className={cx(btn('default', 'sm'), 'mt-2 w-full')} onClick={() => setShowAll(true)}>
                              Tampilkan semua ({list.length})
                            </button>
                          )}
                        </>
                      )}
                      {rooms.length > 0 && (
                        <>
                          <p className={cx(hint, 'mt-3 mb-1.5 tabular-nums')}>Ruangan ({rooms.length})</p>
                          <div className="space-y-0.5">
                            {rooms.map((r, j) => {
                              const hitIdx = list.length + j
                              const kbdActive = hitIdx === clampedIdx
                              return (
                                <button
                                  key={r.id}
                                  id={`search-hit-${hitIdx}`}
                                  type="button"
                                  className={cx(item(), 'block w-full text-left', kbdActive && 'bg-primary-50/70 ring-1 ring-primary-400')}
                                  onClick={() => { setBuilding(r.building); setLevel(r.level); if (view !== 'peta') setView('peta') }}
                                >
                                  <span className="block truncate font-medium">
                                    {r.code ? <>{highlightText(r.code, q)} · </> : null}
                                    {r.name ? highlightText(r.name, q) : '(tanpa nama)'}
                                  </span>
                                  <small className={cx(sub, 'truncate')}>{floorName(r)}{r.use ? <> · {highlightText(r.use, q)}</> : null}</small>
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
                    className={overview ? 'sr-only' : undefined}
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
                      className={cx(selectCls, 'text-[14px] font-semibold')}
                      value={buildingId}
                      onChange={(e) => setBuilding(e.target.value)}
                      aria-label="Pilih gedung"
                      {...webmcpParamProps('Building ID to focus on, or empty string for all buildings.')}
                    >
                      <option value="">Semua gedung</option>
                      {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  </form>

                  {overview ? (
                    <>
                      <div className="mt-2.5 grid grid-cols-3 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/70 py-2 text-center tabular-nums">
                        <div>
                          <div className="text-[11px] font-medium text-slate-500">Gedung</div>
                          <div className="text-sm font-semibold text-slate-900">{buildings.length}</div>
                        </div>
                        <div>
                          <div className="text-[11px] font-medium text-slate-500">Perangkat</div>
                          <div className="text-sm font-semibold text-slate-900">{devices.features.length}</div>
                        </div>
                        <button
                          type="button"
                          className={cx('cursor-pointer transition-colors hover:bg-slate-100/80', statusFilter === 'down' && 'bg-red-50 ring-1 ring-red-200 ring-inset')}
                          title={statusFilter === 'down' ? 'Tampilkan semua gedung' : 'Tampilkan hanya perangkat DOWN'}
                          onClick={toggleDownOnly}
                        >
                          <div className="text-[11px] font-medium text-slate-500">DOWN</div>
                          <div className={cx('text-sm font-semibold', downCount > 0 ? 'text-red-600' : 'text-slate-900')}>{downCount}</div>
                        </button>
                      </div>

                      {statusFilter === 'down' ? (
                        <>
                          <div className="my-2.5 flex flex-wrap gap-1.5">
                            {downPill(downCount)}
                            {TYPES.map((t) => (
                              <label key={t} className={chip}>
                                <input type="checkbox" className="sr-only" checked={types[t]} onChange={() => toggleType(t)} />
                                <span className={cx(dot(t), !types[t] && 'opacity-30')} /> {LABEL[t]}
                              </label>
                            ))}
                          </div>
                          {overviewDownList.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-3 text-center">
                              <p className={hint}>{downCount === 0 ? 'Tidak ada perangkat DOWN.' : 'Tidak ada perangkat DOWN untuk filter ini.'}</p>
                              <button type="button" className={cx(btn('default', 'sm'), 'mt-2')} onClick={() => setStatusFilter('all')}>Tampilkan semua</button>
                            </div>
                          ) : (
                            <div className="space-y-0.5">
                              {overviewDownList.map((d) => (
                                <DeviceRow key={d.id} d={d} selected={d.id === selectedId} down name={d.name} line2={<>{d.ip || '–'} · {floorName(d)}</>} onSelect={() => select(d.id, d.level, d.building)} />
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <h2 className={cx(h2, 'mt-4')}>Gedung</h2>
                          <ul className="m-0 list-none space-y-1.5 p-0">
                            {buildings.map((b) => {
                              const ds = devices.features.filter((f) => f.properties.building === b.id)
                              const down = ds.filter((f) => isDown(f.properties)).length
                              const up = ds.filter((f) => effStatus(f.properties, live) === 'up').length
                              const none = ds.length - up - down
                              const upPct = ds.length ? (up / ds.length) * 100 : 0
                              return (
                                <li key={b.id}>
                                  <button type="button" className="block w-full cursor-pointer rounded-lg bg-white px-3 py-2.5 text-left shadow-xs ring-1 ring-slate-200 transition-[box-shadow,background-color] duration-150 hover:bg-slate-50 hover:ring-slate-300" onClick={() => setBuilding(b.id)}>
                                    <span className="flex items-baseline gap-2">
                                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">{b.name}</span>
                                      {down > 0 && <span className="shrink-0 rounded-md bg-red-50 px-1.5 py-px text-[11px] font-semibold text-red-700 tabular-nums">{down} DOWN</span>}
                                    </span>
                                    <span className="mt-0.5 block text-xs text-slate-500 tabular-nums">{b.floors.length} lantai, {ds.length} perangkat{none > 0 ? `, ${none} tidak dipantau` : ''}</span>
                                    <span className="mt-2 flex h-1 overflow-hidden rounded-full bg-slate-200" role="img" aria-label={ds.length ? `${up} UP, ${down} DOWN, ${none} tidak dipantau dari ${ds.length} perangkat` : 'Belum ada perangkat'}>
                                      <span className="h-full bg-emerald-500" style={{ width: `${upPct}%` }} />
                                      <span className="h-full bg-red-500" style={{ width: `${ds.length ? (down / ds.length) * 100 : 0}%` }} />
                                    </span>
                                  </button>
                                </li>
                              )
                            })}
                          </ul>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="mt-2.5 flex flex-wrap gap-1" role="group" aria-label="Pilih lantai">
                        {orderedFloors.map((f) => {
                          const on = f.level === level
                          const hasDown = floorDown.has(f.level)
                          return (
                            <button key={f.level} type="button" className={cx('inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors', on ? 'border-primary-600 bg-primary-600 text-white shadow-xs' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50')} onClick={() => setLevel(f.level)}>
                              <span>{f.name.trim()}</span>
                              {hasDown && <span className={cx('size-1.5 rounded-full', on ? 'bg-white' : 'bg-red-500')} title="Ada perangkat DOWN di lantai ini" />}
                            </button>
                          )
                        })}
                      </div>

                      <div className="my-2.5 flex flex-wrap gap-1.5">
                        {downPill(floorDownCount)}
                        {TYPES.map((t) => (
                          <label key={t} className={cx(chip, 'tabular-nums')}>
                            <input type="checkbox" className="sr-only" checked={types[t]} onChange={() => toggleType(t)} />
                            <span className={cx(dot(t), !types[t] && 'opacity-30')} /> {LABEL[t]} <span className="text-slate-400">{floorCounts[t]}</span>
                          </label>
                        ))}
                      </div>

                      <p className={cx(hint, 'mb-1.5 tabular-nums')}>Perangkat di {activeFloorLabel} ({list.length})</p>
                      {list.length === 0 ? (
                        <div className="space-y-2">
                          <p className={hint}>Tidak ada perangkat yang cocok di lantai ini.</p>
                          {statusFilter === 'down' && <button type="button" className={btn('default', 'sm')} onClick={() => setStatusFilter('all')}>Tampilkan semua</button>}
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          {(showAll ? list : list.slice(0, 100)).map((d) => (
                            <DeviceRow key={d.id} d={d} selected={d.id === selectedId} down={isDown(d)} name={d.name} line2={<>{d.ip || '–'}{d.room ? ` · ${d.room}` : ''}</>} onSelect={() => select(d.id, d.level, d.building)} />
                          ))}
                          {!showAll && list.length > 100 && (
                            <button type="button" className={cx(btn('default', 'sm'), 'mt-2 w-full')} onClick={() => setShowAll(true)}>
                              Tampilkan semua ({list.length})
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </>
              )
            )}
            {sideTab === 'live' && <LiveTab data={data} />}
            {sideTab === 'alat' && <ToolsTab data={data} />}
          </>
        )}
      </div>

      <div className="flex-none border-t border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
        {canEdit(role) && onEnterEdit && (
          <button type="button" className={cx(btn('default', 'sm'), 'mb-2 w-full py-1.5 font-semibold')} onPointerEnter={onPreloadEditor} onFocus={onPreloadEditor} onClick={onEnterEdit}>
            <PencilRuler className="size-3.5" /> Edit peta
          </button>
        )}
        <div className="flex items-center gap-2 text-xs">
          <span className="flex size-6 flex-none items-center justify-center rounded-full text-[11px] font-bold text-white shadow-xs" style={{ background: me.color }}>
            {(myName.trim()[0] ?? '?').toUpperCase()}
          </span>
          <a href="/account" className="min-w-0 flex-1 truncate font-medium text-slate-700 hover:text-primary-700 hover:underline" title="Akun & kata sandi">{myName}</a>
          <span className="inline-flex flex-none items-center gap-1 text-slate-500" title={liveDotTitle} role="status">
            <span className={cx('size-2 rounded-full', liveDotCls)} aria-hidden />{liveText}
          </span>
          {role === 'admin' && (
            <a href="/admin" className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900" title="Kelola pengguna">
              <Users className="size-3.5" /><span>Pengguna</span>
            </a>
          )}
          <ThemeToggle className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 pointer-coarse:size-11" iconClass="size-3.5" />
          <a href="/logout" className="inline-flex size-7 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700 pointer-coarse:size-11" title="Keluar" aria-label="Keluar">
            <LogOut className="size-3.5" />
          </a>
        </div>
      </div>
    </aside>
  )
}
