import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Activity, Building2, PanelLeftClose, PencilRuler, Search, SlidersHorizontal, X } from '../icons'
import type { Data } from '../dataStore'
import { canEdit, useMe } from '../collab'
import { countStatus, effStatus, useLive, useLiveDevices } from '../live'
import { useAnalysis } from '../analysis'
import { useMapStore, type SideTab } from '../store'
import DeviceDetail from './DeviceDetail'
import { LiveTab, ToolsTab } from './Insights'
import PinsSection from './PinsSection'
import { chip, cx, h2, hint, input, item, kbd, select as selectCls, sub } from '../ui'
import DeviceIcon from './DeviceIcon'
import type { Building, DeviceProps, DeviceType, Devices, RoomProps } from '../types'
import { webmcpFormProps, webmcpParamProps } from '../webmcp'
import { Button, IconButton } from './ui/Button'
import { EmptyState as AstryxEmptyState } from '@astryxdesign/core/EmptyState'
import { Button as AstryxButton } from '@astryxdesign/core/Button'
import { EmptyFigure } from './EmptyFigure'
import { StatusBadge } from './ui/StatusBadge'
import { TabPanel } from './TabPanel'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { List, ListItem } from '@astryxdesign/core/List'
import { floorLabel, floorName as floorNameOf } from '../dataUtil'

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
      <mark className="rounded-chip bg-(--color-surface-warning) px-0.5 text-(--color-fg)">{text.slice(idx, idx + q.length)}</mark>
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
function DeviceRow({ d, id, selected, kbdActive, down, name, line2, extra, onSelect }: { d: DeviceProps; id?: string; selected: boolean; kbdActive?: boolean; down: boolean; name: ReactNode; line2: ReactNode; extra?: ReactNode; onSelect: () => void }) {
  return (
    <button id={id} type="button" className={cx(item(selected), 'block w-full text-left', kbdActive && 'bg-(--color-surface-accent) ring-1 ring-(--color-accent)')} onClick={onSelect}>
      <span className="flex items-center gap-2 font-title">
        <DeviceIcon type={d.type} />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {down && <StatusBadge status="down" compact />}
      </span>
      <small className={cx(sub, 'ml-4.5 truncate font-mono')}>{line2}</small>
      {extra}
    </button>
  )
}

export default function DevicePanel({ buildings, devices, data, onCollapse, onEnterEdit, onEditDevice, onPreloadEditor, externalDetail }: DevicePanelProps) {
  const live = useLiveDevices()
  const ok = useLive((s) => s.ok)
  const enabled = useLive((s) => s.enabled)
  const stale = useLive((s) => s.stale)
  const hl = useAnalysis((s) => s.hl)
  const setHl = useAnalysis((s) => s.set)
  const role = useMe((s) => s.role)
  const { view, setView, sideTab, setSideTab, inspecting: inspectingRaw, searchFocusTick, level, buildingId, types, statusFilter, setStatusFilter, toggleDownOnly, query, selectedId, toggleType, setQuery, select, setBuilding, setLevel, showCoverage, wallDb, setCoverage } = useMapStore(useShallow((s) => ({ view: s.view, setView: s.setView, sideTab: s.sideTab, setSideTab: s.setSideTab, inspecting: s.inspecting, searchFocusTick: s.searchFocusTick, level: s.level, buildingId: s.buildingId, types: s.types, statusFilter: s.statusFilter, setStatusFilter: s.setStatusFilter, toggleDownOnly: s.toggleDownOnly, query: s.query, selectedId: s.selectedId, toggleType: s.toggleType, setQuery: s.setQuery, select: s.select, setBuilding: s.setBuilding, setLevel: s.setLevel, showCoverage: s.showCoverage, wallDb: s.wallDb, setCoverage: s.setCoverage })))

  const searchRef = useRef<HTMLInputElement>(null)
  const [activeIdx, setActiveIdx] = useState(0)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    if (searchFocusTick > 0) requestAnimationFrame(() => { searchRef.current?.focus(); searchRef.current?.select() })
  }, [searchFocusTick])

  const allProps = useMemo(() => devices.features.map((f) => f.properties), [devices])
  const isDown = (d: { id: string; status: 'up' | 'down'; sim?: boolean }) => effStatus(d, live) === 'down'
  const downCount = useMemo(() => countStatus(allProps, live).down, [allProps, live])
  const liveWarn = !ok || (enabled && stale)
  const toolsActive = (view === 'peta' && showCoverage) || !!hl
  const stripActive = toolsActive || statusFilter === 'down'

  const building = buildings.find((b) => b.id === buildingId) ?? buildings[0]
  const overview = !buildingId
  const q = query.trim().toLowerCase()
  const inspecting = inspectingRaw && !externalDetail
  const selectedDevice = selectedId ? devices.features.find((f) => f.properties.id === selectedId)?.properties : undefined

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

  const downPill = (count: number) => (
    <button
      type="button"
      className={cx(
        'inline-flex cursor-pointer items-center gap-2 rounded-ctl border px-3 py-1 text-caption font-title transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) tabular-nums focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11',
        statusFilter === 'down'
          ? 'border-(--color-error)/45 bg-(--color-surface-error) text-(--color-error)'
          : 'border-(--color-border) bg-(--color-bg) text-(--color-fg) hover:bg-(--color-surface)',
      )}
      aria-pressed={statusFilter === 'down'}
      onClick={toggleDownOnly}
    >
      <span aria-hidden="true" className={cx('size-2 rounded-full', count > 0 ? 'bg-(--color-error-fill)' : 'bg-(--color-neutral)')} />
      <span>Mati</span>
      <span className={statusFilter === 'down' ? 'text-(--color-error)' : 'text-(--color-muted)'}>{count}</span>
    </button>
  )

  return (
    <aside aria-label="Panel perangkat dan eksplorasi" className="flex min-h-0 flex-1 flex-col bg-transparent text-(--color-fg)">
      <h1 className="sr-only">Digital twin jaringan kampus</h1>
      <div className="flex-none border-b border-(--color-border) px-4 pt-4 pb-3">
        <div className="flex items-center gap-2">
          <form
            className="relative min-w-0 flex-1"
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
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-(--color-subtle)" aria-hidden="true" />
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
              <button
                type="button"
                className="absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-chip text-(--color-muted) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface) hover:text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent)"
                title="Bersihkan pencarian"
                aria-label="Bersihkan pencarian"
                onClick={() => { setQuery(''); setActiveIdx(0); if (inspecting) setSideTab('jelajah') }}
              >
                <X aria-hidden="true" className="size-4 shrink-0" />
              </button>
            ) : (
              <kbd className={cx(kbd, 'pointer-events-none absolute top-1/2 right-2 -translate-y-1/2')}>/</kbd>
            )}
          </form>
          {onCollapse && (
            <IconButton
              label="Sembunyikan panel"
              title="Sembunyikan panel (Ctrl+\)"
              variant="ghost"
              size="sm"
              className="max-[700px]:hidden"
              icon={<PanelLeftClose aria-hidden="true" className="size-4 shrink-0" />}
              onClick={onCollapse}
            />
          )}
        </div>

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
                {f.properties.name} ({f.properties.ip || 'tanpa IP'})
              </option>
            ))}
          </select>
          <button type="submit">Buka detail perangkat</button>
        </form>

        {/* Tiga tab selalu berlabel penuh: layout fill membagi lebar panel rata, tanpa pemotongan */}
        <TabList
          role="tablist"
          aria-label="Panel navigasi"
          value={inspecting ? '' : sideTab}
          onChange={(v) => setSideTab(v as SideTab)}
          layout="fill"
          size="sm"
          className="mt-3"
        >
          <Tab value="jelajah" label="Jelajah" panelId="device-panel-panel-jelajah" icon={<Building2 className="size-4 flex-none" aria-hidden="true" />} />
          <Tab
            value="live"
            label="Live"
            panelId="device-panel-panel-live"
            icon={<Activity className="size-4 flex-none" aria-hidden="true" />}
            endContent={downCount > 0 ? (
              <span className="min-w-4 rounded-chip bg-(--color-error-fill) px-1 text-center text-micro leading-4 font-figure text-(--color-on-fill) tabular-nums">{downCount}</span>
            ) : liveWarn ? (
              <span className="flex size-4 items-center justify-center rounded-full bg-(--color-warning-fill) text-micro font-figure text-(--color-on-fill)" title="Sumber status live bermasalah">!</span>
            ) : enabled ? (
              <span className="size-1.5 rounded-full bg-(--color-success)" />
            ) : undefined}
          />
          <Tab
            value="alat"
            label="Alat"
            panelId="device-panel-panel-alat"
            icon={<SlidersHorizontal className="size-4 flex-none" aria-hidden="true" />}
            endContent={toolsActive ? <span className="size-1.5 rounded-full bg-(--color-accent)" /> : undefined}
          />
        </TabList>
      </div>

      {stripActive && (
        <div className="flex flex-none flex-wrap items-center gap-2 border-b border-(--color-border) bg-(--color-surface) px-4 py-2 text-caption">
          {statusFilter === 'down' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-(--color-error)/40 bg-(--color-surface-error) px-2 py-0.5 font-title text-(--color-error)">
              <span>Hanya Mati</span>
              <button type="button" className="cursor-pointer rounded-full p-0.5 text-(--color-error) hover:bg-(--color-error)/15" title="Tampilkan semua status" aria-label="Tampilkan semua status" onClick={() => setStatusFilter('all')}>
                <X aria-hidden="true" className="size-4 shrink-0" />
              </button>
            </span>
          )}
          {view === 'peta' && showCoverage && (
            <span className="inline-flex items-center gap-1 rounded-full border border-(--color-border) bg-(--color-bg) px-2 py-0.5 font-title text-(--color-fg) tabular-nums">
              <span>Coverage WiFi · {wallDb} dB</span>
              <button type="button" className="cursor-pointer rounded-full p-0.5 text-(--color-accent) hover:bg-(--color-surface-accent)" title="Tutup coverage WiFi" aria-label="Tutup coverage WiFi" onClick={() => setCoverage(false)}>
                <X aria-hidden="true" className="size-4 shrink-0" />
              </button>
            </span>
          )}
          {hl && (
            <span className="inline-flex items-center gap-1 rounded-full border border-(--color-border) bg-(--color-bg) px-2 py-0.5 font-title text-(--color-fg) tabular-nums">
              <span>{hl.kind === 'path' ? 'Jalur' : 'Dampak'} ({hl.devices.length})</span>
              <button type="button" className="cursor-pointer rounded-full p-0.5 text-(--color-accent) hover:bg-(--color-surface-accent)" title="Hapus sorotan" aria-label="Hapus sorotan" onClick={() => setHl(null)}>
                <X aria-hidden="true" className="size-4 shrink-0" />
              </button>
            </span>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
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
            <TabPanel id="jelajah" value={sideTab} idPrefix="device-panel">
              {q ? (
                <>
                  <div className="mb-3 flex flex-wrap gap-2">
                    {downPill(searchDownCount)}
                    {TYPES.map((t) => (
                      <label key={t} className={cx(chip, 'tabular-nums')}>
                        <input type="checkbox" className="sr-only" checked={types[t]} onChange={() => toggleType(t)} />
                        <DeviceIcon type={t} label={false} className={!types[t] ? 'opacity-30' : undefined} /> {LABEL[t]} <span className="text-(--color-muted)">{searchTypeCounts[t]}</span>
                      </label>
                    ))}
                  </div>

                  {!list.length && !rooms.length ? (
                    <AstryxEmptyState
                      isCompact
                      title="Tidak ada perangkat atau ruangan yang cocok"
                      description="Coba ubah kata kunci pencarian atau reset filter status."
                      actions={(
                        <AstryxButton
                          size="sm"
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
                          <p className={cx(hint, 'mb-2 tabular-nums')}>Perangkat ({list.length})</p>
                          <div className="space-y-1">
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
                                    <small className={cx(sub, 'ml-4.5 truncate text-(--color-muted)')}>
                                      {extra.field}: {highlightText(extra.value, q)}
                                    </small>
                                  )}
                                  onSelect={() => select(d.id, d.level, d.building)}
                                />
                              )
                            })}
                          </div>
                          {!showAll && list.length > 100 && (
                            <Button variant="secondary" size="sm" className="mt-2 w-full" onClick={() => setShowAll(true)}>
                              Tampilkan semua ({list.length})
                            </Button>
                          )}
                        </>
                      )}
                      {rooms.length > 0 && (
                        <>
                          <p className={cx(hint, 'mt-4 mb-2 tabular-nums')}>Ruangan ({rooms.length})</p>
                          <div className="space-y-1">
                            {rooms.map((r, j) => {
                              const hitIdx = list.length + j
                              const kbdActive = hitIdx === clampedIdx
                              return (
                                <button
                                  key={r.id}
                                  id={`search-hit-${hitIdx}`}
                                  type="button"
                                  className={cx(item(), 'block w-full text-left', kbdActive && 'bg-(--color-surface-accent) ring-1 ring-(--color-accent)')}
                                  onClick={() => { setBuilding(r.building); setLevel(r.level); if (view !== 'peta') setView('peta') }}
                                >
                                  <span className="block truncate font-title">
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
                      className={cx(selectCls, 'text-body font-title')}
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
                      <div className="mt-3 grid grid-cols-3 divide-x divide-(--color-border) rounded-ctl bg-(--color-surface) py-2 text-center tabular-nums">
                        <div>
                          <div className="text-micro font-title text-(--color-muted)">Gedung</div>
                          <div className="text-body font-title text-(--color-fg)">{buildings.length}</div>
                        </div>
                        <div>
                          <div className="text-micro font-title text-(--color-muted)">Perangkat</div>
                          <div className="text-body font-title text-(--color-fg)">{devices.features.length}</div>
                        </div>
                        <button
                          type="button"
                          className={cx('cursor-pointer transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface-2)', statusFilter === 'down' && 'bg-(--color-surface-error) ring-1 ring-(--color-error)/40 ring-inset')}
                          title={statusFilter === 'down' ? 'Tampilkan semua gedung' : 'Tampilkan hanya perangkat mati'}
                          onClick={toggleDownOnly}
                        >
                          <div className="text-micro font-title text-(--color-muted)">Mati</div>
                          <div className={cx('text-body font-title', downCount > 0 ? 'text-(--color-error)' : 'text-(--color-fg)')}>{downCount}</div>
                        </button>
                      </div>

                      {statusFilter === 'down' ? (
                        <>
                          <div className="my-3 flex flex-wrap gap-2">
                            {downPill(downCount)}
                            {TYPES.map((t) => (
                              <label key={t} className={chip}>
                                <input type="checkbox" className="sr-only" checked={types[t]} onChange={() => toggleType(t)} />
                                <DeviceIcon type={t} label={false} className={!types[t] ? 'opacity-30' : undefined} /> {LABEL[t]}
                              </label>
                            ))}
                          </div>
                          {overviewDownList.length === 0 ? (
                            <AstryxEmptyState
                              isCompact
                              title={downCount === 0 ? 'Tidak ada perangkat mati' : 'Tidak ada perangkat mati untuk filter ini'}
                              actions={<AstryxButton size="sm" label="Tampilkan semua" onClick={() => setStatusFilter('all')} />}
                            />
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
                          {/* Baris dipisah garis tipis (hasDividers); bar status hanya untuk gedung yang punya perangkat mati */}
                          <div className="overflow-hidden rounded-ctl border border-(--color-border)">
                            <List hasDividers edge="padded">
                              {buildings.map((b) => {
                                const ds = allProps.filter((d) => d.building === b.id)
                                const { down, none, total } = countStatus(ds, live)
                                return (
                                  <ListItem
                                    key={b.id}
                                    label={<span className="block truncate font-title">{b.name}</span>}
                                    onClick={() => setBuilding(b.id)}
                                    endContent={down > 0 ? <StatusBadge status="down" label={`${down} mati`} compact /> : undefined}
                                    description={
                                      <span className="block">
                                        <span className="block text-caption text-(--color-muted) tabular-nums">{b.floors.length} lantai, {total} perangkat{none > 0 ? `, ${none} tidak dipantau` : ''}</span>
                                        {down > 0 && (
                                          <span className="mt-2 flex h-1 overflow-hidden rounded-full bg-(--color-surface-2)" role="img" aria-label={`${down} mati dari ${total} perangkat`}>
                                            <span className="h-full bg-(--color-error)" style={{ width: `${(down / total) * 100}%` }} />
                                          </span>
                                        )}
                                      </span>
                                    }
                                  />
                                )
                              })}
                            </List>
                          </div>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label="Pilih lantai">
                        {orderedFloors.map((f) => {
                          const on = f.level === level
                          const hasDown = floorDown.has(f.level)
                          return (
                            <button
                              key={f.level}
                              type="button"
                              aria-pressed={on}
                              className={cx(
                                'inline-flex cursor-pointer items-center gap-2 rounded-ctl border px-3 py-1 text-caption font-title transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) pointer-coarse:min-h-11',
                                on ? 'border-(--color-accent) bg-(--color-accent-fill) text-(--color-on-fill)' : 'border-(--color-border) bg-(--color-bg) text-(--color-fg) hover:bg-(--color-surface)',
                              )}
                              onClick={() => setLevel(f.level)}
                            >
                              <span>{f.name.trim()}</span>
                              {hasDown && <span className={cx('size-1.5 rounded-full', on ? 'bg-(--color-on-fill)' : 'bg-(--color-error-fill)')} title="Ada perangkat mati di lantai ini" />}
                            </button>
                          )
                        })}
                      </div>

                      <div className="my-3 flex flex-wrap gap-2">
                        {downPill(floorDownCount)}
                        {TYPES.map((t) => (
                          <label key={t} className={cx(chip, 'tabular-nums')}>
                            <input type="checkbox" className="sr-only" checked={types[t]} onChange={() => toggleType(t)} />
                            <DeviceIcon type={t} label={false} className={!types[t] ? 'opacity-30' : undefined} /> {LABEL[t]} <span className="text-(--color-muted)">{floorCounts[t]}</span>
                          </label>
                        ))}
                      </div>

                      <p className={cx(hint, 'mb-2 tabular-nums')}>Perangkat di {activeFloorLabel} ({list.length})</p>
                      {list.length === 0 ? (
                        <AstryxEmptyState
                          isCompact
                          icon={<EmptyFigure name="Elevator" label="Elevator: lantai ini kosong" surface="var(--color-bg)" />}
                          title="Tidak ada perangkat di lantai ini"
                          description="Tidak ada perangkat yang cocok dengan filter di lantai ini."
                          actions={<Button variant="secondary" size="sm" onClick={() => { setStatusFilter('all'); TYPES.forEach((t) => { if (!types[t]) toggleType(t) }) }}>Tampilkan semua</Button>}
                        />
                      ) : (
                        <div className="space-y-0.5">
                          {(showAll ? list : list.slice(0, 100)).map((d) => (
                            <DeviceRow key={d.id} d={d} selected={d.id === selectedId} down={isDown(d)} name={d.name} line2={<>{d.ip || '–'}{d.room ? ` · ${d.room}` : ''}</>} onSelect={() => select(d.id, d.level, d.building)} />
                          ))}
                          {!showAll && list.length > 100 && (
                            <Button variant="secondary" size="sm" className="mt-2 w-full" onClick={() => setShowAll(true)}>
                              Tampilkan semua ({list.length})
                            </Button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                  <PinsSection data={data} />
                </>
              )}
            </TabPanel>
            <TabPanel id="live" value={sideTab} idPrefix="device-panel"><LiveTab data={data} /></TabPanel>
            <TabPanel id="alat" value={sideTab} idPrefix="device-panel"><ToolsTab data={data} /></TabPanel>
          </>
        )}
      </div>

      {canEdit(role) && onEnterEdit && (
        <div className="flex-none border-t border-(--color-border) px-4 py-3">
          <Button
            variant="secondary"
            size="sm"
            className="w-full"
            icon={<PencilRuler aria-hidden="true" className="size-4 shrink-0" />}
            onPointerEnter={onPreloadEditor}
            onFocus={onPreloadEditor}
            onClick={onEnterEdit}
          >
            Edit peta
          </Button>
        </div>
      )}
    </aside>
  )
}
