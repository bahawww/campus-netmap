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
import DeviceIcon from './DeviceIcon'
import type { Building, DeviceProps, DeviceType, Devices, RoomProps } from '../types'
import { webmcpFormProps, webmcpParamProps } from '../webmcp'
import { Button, EmptyState, IconButton, List, ListItem } from '../ui'
import { EmptyFigure } from './EmptyFigure'
import { DeviceStatus } from './DeviceStatus'
import { floorLabel, floorName as floorNameOf } from '../dataUtil'
import { TWIN_FOCUS, refocus } from './refocus'
import { cn } from '../ui/cn'

// Chip saring = pil (sama dengan chip '14 mati' dan Spotlight); cincin fokus dari checkbox tersembunyi
const CHIP = 'text-caption inline-flex cursor-pointer items-center gap-2 rounded-pill border border-border bg-bg px-3 py-1 font-title text-fg tabular-nums transition-colors duration-fast ease-out has-checked:border-accent/40 has-checked:bg-surface-accent has-checked:text-accent hover:bg-surface has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent'
// kit.field + kit.input + kit.search + isi 2rem untuk ikon dan tombol hapus
const SEARCH = 'min-w-0 w-full rounded-pill border border-transparent bg-fill-tertiary text-fg transition-colors duration-fast ease-out focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent placeholder:text-subtle motion-reduce:transition-none coarse:min-h-11 text-body h-ctl px-8'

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
      <mark className="rounded-chip bg-surface-warning text-fg" style={{ paddingInline: '0.125rem' }}>{text.slice(idx, idx + q.length)}</mark>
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
    <button id={id} type="button" data-dev-row={d.id} /* native: baris daftar */ className={cn('block w-full cursor-pointer rounded-ctl px-3 py-2 text-left text-body transition-colors duration-fast ease-out', kbdActive ? (selected ? 'bg-surface-accent text-accent ring-2 ring-accent' : 'bg-surface-accent text-fg ring-2 ring-accent hover:bg-surface') : selected ? 'bg-surface-accent text-accent ring-1 ring-accent/30' : 'text-fg hover:bg-surface')} onClick={() => { onSelect(); refocus(TWIN_FOCUS.row(d.id), '[data-insp-title]') }}>
      <span className="flex items-center gap-2 font-title">
        <DeviceIcon type={d.type} />
        <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">{name}</span>
        {down && <DeviceStatus tone="down" />}
      </span>
      <small className="ml-6 block text-caption text-muted wrap-anywhere" style={{ marginTop: '0.125rem' }}>{line2}</small>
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
      <div className={cn('flex-none px-3 py-1 rule-t', sheet ? '-mx-4 mt-4 overflow-y-visible' : 'overflow-y-auto')} style={sheet ? undefined : { maxHeight: '45%' }}>
        <Fold icon={Layers} label="Lapisan peta">
          <MapDisplay data={data} />
        </Fold>
      </div>
      {canEdit(role) && onEnterEdit && (
        <div data-twin="edit" className={cn('flex-none px-4 py-3 rule-t', sheet && '-mx-4 max-h-none overflow-y-visible')}>
          <Button label="Edit peta" variant="secondary" size="sm" icon={<PencilRuler aria-hidden="true" className="w-4 h-4 shrink-0" />} onPointerEnter={onPreloadEditor} onFocus={onPreloadEditor} onClick={onEnterEdit} width="100%" />
        </div>
      )}
    </>
  )

  return (
    <aside aria-label="Panel perangkat dan eksplorasi" className="flex min-h-0 flex-1 flex-col bg-transparent text-fg">
      {/* Lembar ponsel + inspektor: cari dan ringkasan disembunyikan supaya detail dapat seluruh tinggi lembar (Kembali memunculkannya lagi) */}
      <div className={cn('rule-b flex-none px-4 pt-4 pb-3', inspecting && 'hidden')}>
        <div className="flex items-center gap-2">
          <form
            className="relative min-w-0 flex-1"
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
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden="true" />
            <input
              // native: pencarian dengan petunjuk /, navigasi panah, dan parameter WebMCP
              ref={searchRef}
              name="query"
              aria-label="Cari perangkat, IP, MAC, atau ruangan"
              {...webmcpParamProps('Search query matching device name, IP, MAC address, or room name.')}
              className={SEARCH}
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
                className="absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors duration-fast ease-out hover:bg-surface hover:text-fg focus-visible:outline-2 focus-visible:outline-accent coarse:right-0 coarse:h-11 coarse:w-11"
                title="Bersihkan pencarian"
                aria-label="Bersihkan pencarian"
                onClick={() => { setQuery(''); setActiveIdx(0); if (inspecting) closeInspector() }}
              >
                <X aria-hidden="true" className="w-4 h-4 shrink-0" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded-chip border border-border bg-surface px-2 py-px font-mono text-micro whitespace-nowrap text-fg coarse:hidden">/</kbd>
            )}
          </form>
          {onCollapse && (
            <span data-twin="panel-close" className="inline-flex phone:hidden"><IconButton label="Sembunyikan panel" tooltip="Sembunyikan panel (Ctrl+\)" variant="ghost" size="sm" icon={<PanelLeftClose aria-hidden="true" className="w-4 h-4 shrink-0" />} onClick={onCollapse} /></span>
          )}
        </div>

        {/* Declarative WebMCP forms for status filter & device detail lookup (sr-only, synced with UI state).
            tabIndex -1: tak terlihat, jadi di luar urutan Tab; agen tetap mengirimnya lewat WebMCP */}
        <form
          className="sr-only"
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
        <div className="mt-3 flex flex-wrap items-center gap-2 text-muted tabular-nums text-caption">
          <span>{enabled ? `${counts.up}/${counts.total} merespons` : `${counts.total} perangkat · ping dimatikan`}</span>
          <button
            type="button"
            // native: chip saring bergaya pil (toggle), bukan tombol aksi
            aria-pressed={statusFilter === 'down'}
            title={statusFilter === 'down' ? 'Tampilkan semua perangkat' : 'Tampilkan hanya perangkat mati'}
            onClick={() => { if (inspecting) closeInspector(); toggleDownOnly() }}
            className={cn('inline-flex cursor-pointer items-center gap-2 rounded-pill border px-3 py-1 font-title transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent coarse:min-h-11', statusFilter === 'down' ? 'border-field-border-error bg-surface-error text-error' : 'border-border text-fg hover:bg-surface')}
          >
            <span aria-hidden="true" className={cn('w-2 h-2 rounded-pill', downCount > 0 ? 'bg-error-fill' : 'bg-neutral')} />
            {downCount} mati
          </button>
        </div>
        {!ok ? (
          <p className="mt-2 rounded-tile border border-field-border-error bg-surface-error px-3 py-2 text-caption text-error">Server pemantau tidak merespons.</p>
        ) : enabled && stale && (
          <p className="mt-2 rounded-tile border bg-surface-warning px-3 py-2 text-caption text-warning" style={{ borderColor: 'var(--color-border-warning)' }}>
            {source === 'librenms' ? 'LibreNMS tidak bisa diakses' : 'Probe kampus tidak melapor'}{seen ? ` sejak ${fmtAgo(seen)} lalu` : ''}. Status yang tampil adalah status terakhir yang diterima.
          </p>
        )}
      </div>

      {toolsActive && (
        <div className="flex flex-none flex-wrap items-center gap-2 bg-surface px-4 py-2 rule-b text-caption">
          {view === 'peta' && showCoverage && (
            <span className="inline-flex items-center gap-1 rounded-pill border border-border bg-bg px-2 font-title text-fg tabular-nums" style={{ paddingBlock: '0.125rem' }}>
              <span>Coverage WiFi · {wallDb} dB</span>
              <button type="button" /* native: bagian chip */ className="cursor-pointer rounded-pill p-0.5 text-accent hover:bg-surface-accent" title="Tutup coverage WiFi" aria-label="Tutup coverage WiFi" onClick={() => setCoverage(false)}>
                <X aria-hidden="true" className="w-4 h-4 shrink-0" />
              </button>
            </span>
          )}
          {hl && (
            <span className="inline-flex items-center gap-1 rounded-pill border border-border bg-bg px-2 font-title text-fg tabular-nums" style={{ paddingBlock: '0.125rem' }}>
              <span>{hl.kind === 'path' ? 'Jalur' : 'Dampak'} ({hl.devices.length})</span>
              <button type="button" className="cursor-pointer rounded-pill p-0.5 text-accent hover:bg-surface-accent" title="Hapus sorotan" aria-label="Hapus sorotan" onClick={() => setHl(null)}>
                <X aria-hidden="true" className="w-4 h-4 shrink-0" />
              </button>
            </span>
          )}
        </div>
      )}

      {/* Detail perangkat tanpa pudar tepi: tombol utama 'Buka halaman perangkat' tidak boleh tampil bergradien di tepi bawah */}
      <div ref={bodyRef} className={cn(inspecting && selectedDevice ? undefined : 'nm-scroll-fade-y', 'min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-4')}>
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
                  {TYPES.some((t) => searchTypeCounts[t] > 0) && <div className="flex flex-wrap gap-2 mb-3">
                    {TYPES.filter((t) => searchTypeCounts[t] > 0 || !types[t]).map((t) => (
                      <label key={t} className={CHIP}>
                        <input type="checkbox" className="sr-only" checked={types[t]} onChange={() => toggleType(t)} />
                        <DeviceIcon type={t} label={false} className={!types[t] ? 'opacity-30' : undefined} /> {LABEL[t]} <span className="text-muted">{searchTypeCounts[t]}</span>
                      </label>
                    ))}
                  </div>}

                  {!list.length && !rooms.length ? (
                    <EmptyState icon={<EmptyFigure name="Sieve" label="Sieve: filter tanpa hasil" wideOnly />}
                      isCompact
                      title="Tidak ada perangkat atau ruangan yang cocok"
                      description="Coba ubah kata kunci pencarian atau reset filter status."
                      actions={(
                        <Button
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
                          <p className="mb-2 text-caption leading-relaxed text-muted tabular-nums">Perangkat ({list.length})</p>
                          <div className="flex flex-col gap-1">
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
                                  line2={<><span className="font-mono">{d.ip ? highlightText(d.ip, q) : '—'}</span> · {floorName(d)}</>}
                                  extra={extra && (
                                    <small className="ml-6 block text-caption text-muted wrap-anywhere" style={{ marginTop: '0.125rem' }}>
                                      {extra.field}: {highlightText(extra.value, q)}
                                    </small>
                                  )}
                                  onSelect={() => select(d.id, d.level, d.building)}
                                />
                              )
                            })}
                          </div>
                          {!showAll && list.length > 100 && (
                            <span className="inline-flex mt-2"><Button label={`Tampilkan semua (${list.length})`} variant="secondary" size="sm" onClick={() => setShowAll(true)} width="100%" /></span>
                          )}
                        </>
                      )}
                      {rooms.length > 0 && (
                        <>
                          <p className="mt-4 mb-2 text-caption leading-relaxed text-muted tabular-nums">Ruangan ({rooms.length})</p>
                          <div>
                            {rooms.map((r, j) => {
                              const hitIdx = list.length + j
                              const kbdActive = hitIdx === clampedIdx
                              return (
                                <button
                                  key={r.id}
                                  id={`search-hit-${hitIdx}`}
                                  type="button"
                                  className={cn('text-body cursor-pointer rounded-ctl px-3 py-2 transition-colors duration-fast ease-out text-fg block w-full text-left mb-1 last:mb-0', !kbdActive && 'hover:bg-surface', kbdActive && 'bg-surface-accent ring-2 ring-accent hover:bg-surface')}
                                  onClick={() => { setBuilding(r.building); setLevel(r.level); if (view !== 'peta') setView('peta') }}
                                >
                                  <span className="block overflow-hidden text-ellipsis whitespace-nowrap font-title">
                                    {r.code ? <>{highlightText(r.code, q)} · </> : null}
                                    {r.name ? highlightText(r.name, q) : '(tanpa nama)'}
                                  </span>
                                  <small className="block truncate text-caption text-muted" style={{ marginTop: '0.125rem' }}>{floorName(r)}{r.use ? <> · {highlightText(r.use, q)}</> : null}</small>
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
                    className="sr-only"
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
                      className="min-w-0 w-full rounded-pill border border-border-strong bg-bg text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:border-border disabled:bg-surface disabled:text-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-error aria-invalid:bg-surface-error/30 placeholder:text-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-error coarse:min-h-11 h-ctl px-3 cursor-pointer text-body font-title"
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
                          {downCount > 0 && <div className="flex flex-wrap gap-2 my-3">
                            {TYPES.map((t) => (
                              <label key={t} className={CHIP}>
                                <input type="checkbox" className="sr-only" checked={types[t]} onChange={() => toggleType(t)} />
                                <DeviceIcon type={t} label={false} className={!types[t] ? 'opacity-30' : undefined} /> {LABEL[t]}
                              </label>
                            ))}
                          </div>}
                          {overviewDownList.length === 0 ? (
                            <EmptyState icon={<EmptyFigure name="Hub" label="Hub: tidak ada perangkat mati" wideOnly />}
                              isCompact
                              title={downCount === 0 ? 'Tidak ada perangkat mati' : 'Tidak ada perangkat mati untuk filter ini'}
                              actions={<Button size="sm" variant="secondary" label="Tampilkan semua" onClick={() => setStatusFilter('all')} />}
                            />
                          ) : (
                            <div className="flex flex-col gap-0.5">
                              {overviewDownList.map((d) => (
                                <DeviceRow key={d.id} d={d} selected={d.id === selectedId} down name={d.name} line2={<><span className="font-mono">{d.ip || '—'}</span> · {floorName(d)}</>} onSelect={() => select(d.id, d.level, d.building)} />
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          {overviewDownList.length > 0 && (
                            <>
                              <h2 className="mb-2 text-fg text-caption font-title">Perlu perhatian</h2>
                              <div className="mb-4 flex flex-col gap-0.5">
                                {overviewDownList.slice(0, 8).map((d) => (
                                  <DeviceRow key={d.id} d={d} selected={d.id === selectedId} down name={d.name} line2={<><span className="font-mono">{d.ip || '—'}</span> · {floorName(d)}</>} onSelect={() => select(d.id, d.level, d.building)} />
                                ))}
                              </div>
                            </>
                          )}
                          <h2 className="mb-2 text-fg text-caption font-title">Gedung</h2>
                          {/* Baris dipisah garis tipis (hasDividers); bar status hanya untuk gedung yang punya perangkat mati */}
                          <div className="overflow-hidden rounded-tile border border-hairline">
                            <List hasDividers edge="padded">
                              {buildings.map((b) => {
                                const ds = allProps.filter((d) => d.building === b.id)
                                const { down, none, total } = countStatus(ds, live)
                                return (
                                  <ListItem
                                    key={b.id}
                                    label={<span className="block overflow-hidden text-ellipsis whitespace-nowrap font-title">{b.name}</span>}
                                    onClick={() => setBuilding(b.id)}
                                    endContent={down > 0 ? <DeviceStatus tone="down" label={`${down} mati`} /> : undefined}
                                    description={
                                      <span className="block">
                                        <span className="block text-caption text-muted tabular-nums">{b.floors.length} lantai, {total} perangkat{none > 0 ? `, ${none} tidak dipantau` : ''}</span>
                                        {down > 0 && (
                                          <span className="mt-2 flex h-1 overflow-hidden rounded-pill bg-surface-2" role="img" aria-label={`${down} mati dari ${total} perangkat`}>
                                            <span className="h-full bg-error" style={{ width: `${(down / total) * 100}%` }} />
                                          </span>
                                        )}
                                      </span>
                                    }
                                  />
                                )
                              })}
                            </List>
                          </div>
                          <p className="mt-4 mb-2 text-caption leading-relaxed text-muted" id="jenis-peta">Jenis perangkat di peta</p>
                          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="jenis-peta">
                            {TYPES.map((t) => (
                              <label key={t} className={CHIP}>
                                <input type="checkbox" className="sr-only" checked={types[t]} onChange={() => toggleType(t)} />
                                <DeviceIcon type={t} label={false} className={!types[t] ? 'opacity-30' : undefined} /> {LABEL[t]} <span className="text-muted">{allProps.filter((d) => d.type === t).length}</span>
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
                        className="-ml-1 flex w-full cursor-pointer items-center gap-1 rounded-pill p-1 text-left transition-colors duration-fast ease-out hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent"
                        title="Kembali ke semua gedung"
                        onClick={() => setBuilding('')}
                      >
                        <ChevronLeft aria-hidden="true" className="w-4 h-4 shrink-0 text-muted" />
                        <span className="overflow-hidden text-ellipsis whitespace-nowrap font-title">{building.name}</span>
                        <span className="overflow-hidden text-ellipsis whitespace-nowrap text-muted text-caption">· {activeFloorLabel}</span>
                      </button>

                      {TYPES.some((t) => floorCounts[t] > 0) && <div className="flex flex-wrap gap-2 my-3">
                        {TYPES.filter((t) => floorCounts[t] > 0 || !types[t]).map((t) => (
                          <label key={t} className={CHIP}>
                            <input type="checkbox" className="sr-only" checked={types[t]} onChange={() => toggleType(t)} />
                            <DeviceIcon type={t} label={false} className={!types[t] ? 'opacity-30' : undefined} /> {LABEL[t]} <span className="text-muted">{floorCounts[t]}</span>
                          </label>
                        ))}
                      </div>}

                      <p className="mb-2 text-caption leading-relaxed text-muted tabular-nums">Perangkat di {activeFloorLabel} ({list.length})</p>
                      {list.length === 0 ? (
                        <EmptyState
                          isCompact
                          icon={<EmptyFigure name="Elevator" label="Elevator: lantai ini kosong" surface="var(--color-bg)" wideOnly />}
                          title="Tidak ada perangkat di lantai ini"
                          description="Tidak ada perangkat yang cocok dengan filter di lantai ini."
                          actions={<Button label="Tampilkan semua" variant="secondary" size="sm" onClick={() => { setStatusFilter('all'); TYPES.forEach((t) => { if (!types[t]) toggleType(t) }) }} />}
                        />
                      ) : (
                        <div>
                          {(showAll ? list : list.slice(0, 100)).map((d) => (
                            <DeviceRow key={d.id} d={d} selected={d.id === selectedId} down={isDown(d)} name={d.name} line2={<><span className="font-mono">{d.ip || '—'}</span>{d.room ? ` · ${d.room}` : ''}</>} onSelect={() => select(d.id, d.level, d.building)} />
                          ))}
                          {!showAll && list.length > 100 && (
                            <span className="inline-flex mt-2"><Button label={`Tampilkan semua (${list.length})`} variant="secondary" size="sm" onClick={() => setShowAll(true)} width="100%" /></span>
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
