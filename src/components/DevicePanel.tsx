import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { List } from '../icons'
import { Building2, Cable, Check, ChevronDown, ChevronRight, Map as MapIcon, PanelLeftClose, PencilRuler, Search, SlidersHorizontal, Wifi, X } from '../icons'
import type { Data } from '../dataStore'
import { canEdit, useMe } from '../collab'
import { countStatus, effStatus, fmtAgo, useLive, useLiveDevices, useReplay } from '../live'
import { dateTime } from '../format'
import { useAnalysis } from '../analysis'
import { useMapStore } from '../store'
import DeviceDetail from './DeviceDetail'
import { MapDisplay } from './Insights'
import DeviceIcon from './DeviceIcon'
import type { Building, DeviceProps, DeviceType, Devices, RoomProps } from '../types'
import { webmcpFormProps, webmcpParamProps } from '../webmcp'
import { Button, EmptyState, IconButton, Popover, Selector, Switch, TextInput } from '../ui'
import { EmptyFigure } from './EmptyFigure'
import { DeviceStatus } from './DeviceStatus'
import { floorLabel, floorName as floorNameOf } from '../dataUtil'
import { TWIN_FOCUS, refocus } from './refocus'
import { cn } from '../ui/cn'
import { useWarnIds } from './twinWarn'
import { searchEscAction } from '../twinLevel'

// Chip saring = pil (sama dengan chip '14 mati' dan Spotlight); cincin fokus dari checkbox tersembunyi
const CHIP = 'text-caption inline-flex h-7 cursor-pointer items-center gap-2 rounded-pill border border-line bg-surface px-3 font-emphasis text-fg tabular-nums transition-colors duration-fast ease-out has-checked:border-transparent has-checked:bg-surface-selected has-checked:text-interactive hover:bg-surface-subtle has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-interactive coarse:h-11'
const TREE_ROW = 'flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-inset px-2 text-left text-caption text-fg transition-colors duration-fast ease-out hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive coarse:min-h-11'
// Chip lantai: kapsul 28, teks 12/500, terpilih tinta
const FLOOR_CHIP = 'inline-flex h-7 min-w-9 cursor-pointer items-center justify-center gap-1 rounded-pill border px-3 text-caption font-emphasis tabular-nums transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive coarse:h-11'
// Baris sakelar lapisan dan baris Perlu perhatian: 32, teks 13
const ROW_32 = 'flex min-h-8 items-center gap-3 px-2 text-caption coarse:min-h-11'

const LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', ap: 'Access point', server: 'Server', ups: 'UPS', patch: 'Patch panel' }
const TYPES = Object.keys(LABEL) as DeviceType[]

function parseVlanVid(raw: number | string | null | undefined): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0) return raw
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const n = Number(raw.trim())
    if (Number.isInteger(n) && n > 0) return n
  }
  return null
}

/** Akses filter VLAN (vid numerik) dari useMapStore. */
export function useVlanFilter(): [number | null, (vid: number | null) => void] {
  const vlanFilter = useMapStore((s) => s.vlanFilter)
  const setVlanFilter = useMapStore((s) => s.setVlanFilter)
  return [vlanFilter, setVlanFilter]
}

type SearchHit = { kind: 'device'; d: DeviceProps } | { kind: 'room'; r: RoomProps }

function highlightText(text: string, q: string): ReactNode {
  if (!q || !text) return text
  const idx = text.toLowerCase().indexOf(q)
  if (idx === -1) return text
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded-badge bg-status-warn-surface px-1 text-fg">{text.slice(idx, idx + q.length)}</mark>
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
  onEnterEdit?: () => void
  onEditDevice?: (id: string) => void
  onPreloadEditor?: () => void
  externalDetail?: boolean // detail perangkat tampil di kartu inspektor kanan (desktop), bukan di panel ini
  onClosePanel?: () => void // tombol tutup panel di samping kolom cari (desktop)
}

// Hitungan baris pohon gedung: merah "N mati", jingga "N peringatan", selain itu jumlah perangkat abu (12)
function CountTag({ down, warn, total, className }: { down: number; warn: number; total: number; className?: string }) {
  if (down > 0) return <span role="img" aria-label={`${down} mati dari ${total} perangkat`} className={cn('text-caption text-status-danger tabular-nums', className)}>{down} mati</span>
  if (warn > 0) return <span role="img" aria-label={`${warn} peringatan dari ${total} perangkat`} className={cn('text-caption text-status-warn tabular-nums', className)}>{warn} peringatan</span>
  return <span className={cn('text-caption text-fg-subtle tabular-nums', className)}>{total}</span>
}

// Sakelar lapisan peta (Kabel, Label perangkat, Heatmap Wi-Fi): baris 32 teks 13, sakelar sm 28x16.
// Dipakai panel kiri desktop dan popover tombol Lapisan di ponsel.
export function LayerToggles() {
  const { showLinks, showLabels, toggleView, showCoverage, setCoverage } = useMapStore(useShallow((s) => ({ showLinks: s.showLinks, showLabels: s.showLabels, toggleView: s.toggleView, showCoverage: s.showCoverage, setCoverage: s.setCoverage })))
  return (
    <div className="flex flex-col">
      {([['Kabel', Cable, showLinks, () => toggleView('showLinks')], ['Label perangkat', List, showLabels, () => toggleView('showLabels')], ['Heatmap Wi-Fi', Wifi, showCoverage, () => setCoverage(!showCoverage)]] as const).map(([text, Icon, on, flip]) => (
        <div key={text} className={ROW_32}>
          <Icon aria-hidden="true" className="size-4 shrink-0 text-fg-subtle" />
          <span className="min-w-0 flex-1 truncate">{text}</span>
          <Switch label={text} value={on} onChange={() => flip()} size="sm" isLabelHidden />
        </div>
      ))}
    </div>
  )
}

// Baris perangkat di daftar pencarian, daftar lantai, dan ringkasan "down". id/kbdActive hanya dipakai hasil pencarian (navigasi keyboard).
function DeviceRow({ d, id, selected, kbdActive, down, name, line2, extra, onSelect }: { d: DeviceProps; id?: string; selected: boolean; kbdActive?: boolean; down: boolean; name: ReactNode; line2: ReactNode; extra?: ReactNode; onSelect: () => void }) {
  return (
    <button id={id} type="button" data-dev-row={d.id} /* native: baris daftar */ className={cn('block w-full cursor-pointer rounded-control px-3 py-2 text-left text-body transition-colors duration-fast ease-out', kbdActive ? (selected ? 'bg-surface-selected text-interactive ring-2 ring-interactive' : 'bg-surface-selected text-fg ring-2 ring-interactive hover:bg-surface') : selected ? 'bg-surface-selected text-interactive ring-1 ring-interactive/30' : 'text-fg hover:bg-surface')} onClick={() => { onSelect(); refocus(TWIN_FOCUS.row(d.id), '[data-insp-title]') }}>
      <span className="flex items-center gap-2 font-emphasis">
        <DeviceIcon type={d.type} />
        <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">{name}</span>
        {down && <DeviceStatus tone="down" />}
      </span>
      <small className="mt-1 ml-6 block text-caption text-fg-muted wrap-anywhere">{line2}</small>
      {extra}
    </button>
  )
}

export default function DevicePanel({ buildings, devices, data, onEnterEdit, onEditDevice, onPreloadEditor, externalDetail, onClosePanel }: DevicePanelProps) {
  const live = useLiveDevices()
  const ok = useLive((s) => s.ok)
  const enabled = useLive((s) => s.enabled)
  const stale = useLive((s) => s.stale)
  const source = useLive((s) => s.source)
  const seen = useLive((s) => s.seen)
  const replayOn = useReplay((s) => s.on)
  const replayT = useReplay((s) => (s.on ? s.t : null))
  const [vlanFilter, setVlanFilter] = useVlanFilter()
  const vlans = useMemo(() => [...(data.vlans ?? [])].sort((a, b) => a.vid - b.vid), [data.vlans])
  const vlanLinkDevs = useMemo(() => {
    if (vlanFilter === null) return null
    const ids = new Set<string>()
    for (const l of data.links) {
      if (l.vlans?.includes(vlanFilter)) {
        ids.add(l.a)
        ids.add(l.b)
      }
    }
    return ids
  }, [data.links, vlanFilter])
  const matchesVlan = useMemo(() => {
    if (vlanFilter === null) return () => true
    const tag = String(vlanFilter)
    return (d: DeviceProps) =>
      d.mgmtVlan === vlanFilter ||
      !!vlanLinkDevs?.has(d.id) ||
      Object.values(d.portInfo ?? {}).some((info) => info?.vlan?.trim() === tag)
  }, [vlanFilter, vlanLinkDevs])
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
  const warnIds = useWarnIds(allProps)
  const warnCount = warnIds.size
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
    const counts: Record<DeviceType, number> = { router: 0, switch: 0, ap: 0, server: 0, ups: 0, patch: 0 }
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
    const counts: Record<DeviceType, number> = { router: 0, switch: 0, ap: 0, server: 0, ups: 0, patch: 0 }
    for (const d of floorDevicesAll) {
      if (statusFilter === 'all' || effStatus(d, live) === 'down') counts[d.type]++
    }
    return counts
  }, [floorDevicesAll, statusFilter, live])

  const overviewDownList = useMemo(() => {
    if (q || !overview) return []
    return allProps.filter((d) => types[d.type] && effStatus(d, live) === 'down' && matchesVlan(d))
  }, [q, overview, allProps, types, live, matchesVlan])

  // Perlu perhatian: perangkat mati lalu peringatan di seluruh kampus (tidak ikut gedung aktif)
  const attention = useMemo(() => [
    ...allProps.filter((d) => effStatus(d, live) === 'down').map((d) => ({ d, tone: 'down' as const })),
    ...allProps.filter((d) => warnIds.has(d.id)).map((d) => ({ d, tone: 'warn' as const })),
  ], [allProps, live, warnIds])

  const list = useMemo(() => {
    const base = q ? searchMatchedAll : floorDevicesAll
    return base.filter((d) => types[d.type] && (statusFilter === 'all' || effStatus(d, live) === 'down') && matchesVlan(d))
  }, [q, searchMatchedAll, floorDevicesAll, types, statusFilter, live, matchesVlan])

  const visibleList = useMemo(() => (showAll ? list : list.slice(0, 100)), [list, showAll])

  // Lantai aktif benar-benar kosong (bukan tersaring): pesan kosong ditaruh di pohon, di bawah chip lantai
  const floorEmpty = !overview && !q && floorDevicesAll.length === 0
  const floorName = (d: { building: string; level: number }) => floorLabel(buildings, d, true)

  const rooms = useMemo(() => {
    if (!q || statusFilter === 'down') return []
    return data.rooms.features.map((f) => f.properties).filter((r) => r.kind !== 'stair' && `${r.name} ${r.code ?? ''} ${r.use ?? ''}`.toLowerCase().includes(q)).slice(0, 30)
  }, [q, statusFilter, data.rooms])

  const searchHits: SearchHit[] = useMemo(() => {
    if (!q) return []
    return [...visibleList.map((d) => ({ kind: 'device' as const, d })), ...rooms.map((r) => ({ kind: 'room' as const, r }))]
  }, [q, visibleList, rooms])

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
  const liveOk = enabled && ok && !stale
  const footer = sheet ? (
    // Ponsel: Edit peta di kaki lembar (desktop memakai tombol di bilah atas)
    canEdit(role) && onEnterEdit ? (
      <div data-twin="edit" className="-mx-4 mt-4 flex-none px-4 py-3 rule-t">
        <Button label="Edit peta" variant="secondary" size="sm" icon={<PencilRuler aria-hidden="true" className="size-4 shrink-0" />} onPointerEnter={onPreloadEditor} onFocus={onPreloadEditor} onClick={onEnterEdit} width="100%" />
      </div>
    ) : null
  ) : (
    // Desktop: kaki panel = keadaan sumber data dan waktu sinkron terakhir (atau mode putar ulang)
    <div className="flex flex-none items-center gap-2 px-4 py-3 rule-t text-caption text-fg-muted">
      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', replayOn ? 'bg-interactive' : liveOk ? 'bg-status-ok-dot' : enabled ? 'bg-status-warn-dot' : 'bg-line-strong')} />
      <span className="min-w-0 truncate tabular-nums">
        {replayOn
          ? replayT !== null
            ? `Mode putar ulang, ${dateTime(replayT, { dateStyle: 'medium', timeStyle: 'short' })}`
            : 'Mode putar ulang, memuat riwayat'
          : !enabled ? 'Status ping dimatikan' : liveOk ? 'Data langsung' : 'Data tertunda'}
      </span>
    </div>
  )

  return (
    <aside aria-label="Panel perangkat dan eksplorasi" className="flex min-h-0 flex-1 flex-col bg-transparent text-fg">
      {/* Lembar ponsel + inspektor: cari dan ringkasan disembunyikan supaya detail dapat seluruh tinggi lembar (Kembali memunculkannya lagi) */}
      <div className={cn('flex-none px-4 pt-4 pb-2', inspecting && 'hidden')}>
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
            <TextInput
              ref={searchRef}
              htmlName="query"
              type="search"
              size={sheet ? 'md' : 'sm'}
              label="Cari perangkat, IP, MAC, atau ruangan"
              isLabelHidden
              placeholder="Cari perangkat, IP, ruang"
              startIcon={<Search aria-hidden="true" size={16} />}
              shortcut={sheet ? undefined : '/'}
              hasClear
              {...webmcpParamProps('Search query matching device name, IP, MAC address, or room name.')}
              aria-activedescendant={q && !inspecting && clampedIdx >= 0 ? `search-hit-${clampedIdx}` : undefined}
              value={query}
              onChange={(v) => {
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
                  // Satu Esc melepas perangkat terpilih, sama seperti dari peta (pendengar global mengabaikan input)
                  const act = searchEscAction({ selectedId, query })
                  if (act === 'deselect') {
                    e.preventDefault()
                    e.stopPropagation()
                    select(null)
                  } else if (act === 'clear') {
                    e.stopPropagation()
                    setQuery('')
                    setActiveIdx(0)
                  } else {
                    e.currentTarget.blur()
                  }
                }
              }}
            />
          </form>
          {!sheet && onClosePanel && (
            <span data-twin="panel-close" className="shrink-0">
              <IconButton
                label="Sembunyikan panel"
                tooltip="Sembunyikan panel (Ctrl+\)"
                variant="ghost"
                size="sm"
                icon={<PanelLeftClose aria-hidden="true" className="size-4 shrink-0" />}
                onClick={onClosePanel}
              />
            </span>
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

        {/* Ringkasan status maksimal satu baris (12, abu): normal, titik mati, titik peringatan. "mati" menyaring daftar dan peta ke perangkat mati */}
        <div
          className="mt-3 flex flex-nowrap items-center gap-2 overflow-hidden whitespace-nowrap text-caption text-fg-muted tabular-nums"
          title={[enabled ? `${counts.up}/${counts.total} normal` : `${counts.total} perangkat, ping dimatikan`, `${downCount} mati`, warnCount > 0 ? `${warnCount} peringatan` : null].filter(Boolean).join(', ')}
        >
          <span className="shrink-0">{enabled ? `${counts.up}/${counts.total} normal` : `${counts.total} perangkat, ping dimatikan`}</span>
          <button
            type="button"
            // native: saring "mati saja" bergaya teks ringkasan (toggle), bukan tombol aksi
            aria-pressed={statusFilter === 'down'}
            title={statusFilter === 'down' ? 'Tampilkan semua perangkat' : 'Tampilkan hanya perangkat mati'}
            onClick={() => { if (inspecting) closeInspector(); toggleDownOnly() }}
            className={cn('inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-badge transition-colors duration-fast ease-out hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive coarse:min-h-11', statusFilter === 'down' ? 'font-emphasis text-interactive hover:text-interactive' : 'text-fg-muted')}
          >
            {statusFilter === 'down' ? <Check aria-hidden="true" className="size-3 shrink-0" /> : <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', downCount > 0 ? 'bg-status-danger-dot' : 'bg-line-strong')} />}
            {downCount} mati
          </button>
          {warnCount > 0 && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-status-warn-dot" />
              <span className="truncate">{warnCount} peringatan</span>
            </span>
          )}
        </div>
        {!ok ? (
          <p className="mt-2 flex items-start gap-2 rounded-panel border border-line bg-surface-subtle px-3 py-2 text-caption text-fg">
            <span aria-hidden="true" className="mt-1 inline-block size-2 shrink-0 rounded-full bg-status-danger-dot" />
            <span>Server pemantau tidak merespons.</span>
          </p>
        ) : enabled && stale && (
          <p className="mt-2 flex items-start gap-2 rounded-panel border border-line bg-surface-subtle px-3 py-2 text-caption text-fg">
            <span aria-hidden="true" className="mt-1 inline-block size-2 shrink-0 rounded-full bg-status-warn-dot" />
            <span>{source === 'librenms' ? 'LibreNMS tidak bisa diakses' : 'Probe kampus tidak melapor'}{seen ? ` sejak ${fmtAgo(seen)} lalu` : ''}. Status yang tampil adalah status terakhir yang diterima.</span>
          </p>
        )}
      </div>

      {toolsActive && (
        <div className="flex flex-none flex-wrap items-center gap-2 bg-surface px-4 py-2 rule-b text-caption">
          {view === 'peta' && showCoverage && (
            <span className="inline-flex items-center gap-1 rounded-pill border border-line bg-canvas px-2 py-1 font-emphasis text-fg tabular-nums">
              <span>Coverage WiFi, {wallDb} dB</span>
              <button type="button" /* native: bagian chip */ className="cursor-pointer rounded-pill p-1 text-interactive hover:bg-surface-selected" title="Tutup coverage WiFi" aria-label="Tutup coverage WiFi" onClick={() => setCoverage(false)}>
                <X aria-hidden="true" className="w-4 h-4 shrink-0" />
              </button>
            </span>
          )}
          {hl && (
            <span className="inline-flex items-center gap-1 rounded-pill border border-line bg-canvas px-2 py-1 font-emphasis text-fg tabular-nums">
              <span>{hl.kind === 'path' ? 'Jalur' : 'Dampak'} ({hl.devices.length})</span>
              <button type="button" className="cursor-pointer rounded-pill p-1 text-interactive hover:bg-surface-selected" title="Hapus sorotan" aria-label="Hapus sorotan" onClick={() => setHl(null)}>
                <X aria-hidden="true" className="w-4 h-4 shrink-0" />
              </button>
            </span>
          )}
        </div>
      )}

      {/* Detail perangkat tanpa pudar tepi: tombol utama 'Buka halaman perangkat' tidak boleh tampil bergradien di tepi bawah */}
      <div ref={bodyRef} className={cn('min-h-0 flex-1 overflow-x-hidden overflow-y-auto', inspecting && selectedDevice ? 'p-0' : 'nm-scroll-fade-y px-4 pt-2 pb-4')}>
        {inspecting && selectedDevice ? (
          <DeviceDetail
            device={selectedDevice}
            data={data}
            onBack={() => { const id = selectedId; select(null); if (id) refocus(TWIN_FOCUS.row(id), TWIN_FOCUS.search) }}
            onEdit={onEditDevice}
            onPreloadEditor={onPreloadEditor}
            compact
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
                        <DeviceIcon type={t} label={false} className={!types[t] ? 'opacity-30' : undefined} /> {LABEL[t]} <span className="text-fg-muted">{searchTypeCounts[t]}</span>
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
                          <p className="mb-2 text-caption leading-relaxed text-fg-muted tabular-nums">
                            {visibleList.length < list.length ? `Perangkat (${visibleList.length} dari ${list.length})` : `Perangkat (${list.length})`}
                          </p>
                          <div className="flex flex-col gap-1">
                            {visibleList.map((d, i) => {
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
                                  line2={<><span className="tabular-nums slashed-zero">{d.ip ? highlightText(d.ip, q) : '—'}</span>, {floorName(d)}</>}
                                  extra={extra && (
                                    <small className="ml-6 block text-caption text-fg-muted wrap-anywhere" style={{ marginTop: '0.125rem' }}>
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
                          <p className="mt-4 mb-2 text-caption leading-relaxed text-fg-muted tabular-nums">Ruangan ({rooms.length})</p>
                          <div>
                            {rooms.map((r, j) => {
                              const hitIdx = visibleList.length + j
                              const kbdActive = hitIdx === clampedIdx
                              return (
                                <button
                                  key={r.id}
                                  id={`search-hit-${hitIdx}`}
                                  type="button"
                                  className={cn('text-body cursor-pointer rounded-control px-3 py-2 transition-colors duration-fast ease-out text-fg block w-full text-left mb-1 last:mb-0', !kbdActive && 'hover:bg-surface', kbdActive && 'bg-surface-selected ring-2 ring-interactive hover:bg-surface')}
                                  onClick={() => { setBuilding(r.building); setLevel(r.level); if (view !== 'peta') setView('peta') }}
                                >
                                  <span className="block overflow-hidden text-ellipsis whitespace-nowrap font-emphasis">
                                    {r.code ? <>{highlightText(r.code, q)}, </> : null}
                                    {r.name ? highlightText(r.name, q) : '(tanpa nama)'}
                                  </span>
                                  <small className="mt-1 block truncate text-caption text-fg-muted">{floorName(r)}{r.use ? <>, {highlightText(r.use, q)}</> : null}</small>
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

                  {overview && statusFilter === 'down' ? (
                    <>
                      {downCount > 0 && <div className="flex flex-wrap gap-2 mb-3">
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
                        <div className="flex flex-col gap-1">
                          {overviewDownList.map((d) => (
                            <DeviceRow key={d.id} d={d} selected={d.id === selectedId} down name={d.name} line2={<><span className="tabular-nums slashed-zero">{d.ip || '—'}</span>, {floorName(d)}</>} onSelect={() => select(d.id, d.level, d.building)} />
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      {/* Lantai tanpa perangkat sama sekali: pesan kosong paling atas, sebelum pohon (QA 868b9cb/23d57a7: di dasar panel
                          atau di dalam pohon judulnya di luar lembar setengah ponsel) */}
                      {floorEmpty && (
                        <div className="mb-4">
                          <EmptyState
                            isCompact
                            icon={<EmptyFigure name="Elevator" label="Elevator: lantai ini kosong" surface="var(--color-canvas)" wideOnly />}
                            title="Tidak ada perangkat di lantai ini"
                            description="Tambahkan perangkat lewat Edit peta untuk memantau status, lokasi ruang, dan koneksi kabel lantai ini."
                          />
                        </div>
                      )}
                      {/* Gedung dan lantai: pohon satu tingkat; gedung aktif terbuka dengan chip lantai */}
                      <section aria-label="Gedung dan lantai" className="-mx-2">
                        <ul className="flex flex-col">
                          <li>
                            <button
                              type="button"
                              // native: baris pohon gedung (ikon + nama + hitungan), bukan tombol aksi
                              aria-current={overview ? 'true' : undefined}
                              title={overview ? undefined : 'Kembali ke semua gedung'}
                              className={cn(TREE_ROW, overview && 'bg-surface-active font-emphasis')}
                              onClick={() => setBuilding('')}
                            >
                              <MapIcon aria-hidden="true" className="size-4 shrink-0 text-fg-subtle" />
                              <span className="min-w-0 flex-1 truncate">Semua gedung</span>
                              <CountTag down={downCount} warn={warnCount} total={allProps.length} />
                            </button>
                          </li>
                          {buildings.map((b) => {
                            const ds = allProps.filter((d) => d.building === b.id)
                            const { down, none, total } = countStatus(ds, live)
                            const warn = ds.filter((d) => warnIds.has(d.id)).length
                            const on = b.id === buildingId
                            const floors = [...b.floors].sort((x, y) => x.level - y.level)
                            return (
                              <li key={b.id}>
                                <button
                                  type="button"
                                  // native: baris pohon gedung; gedung aktif terbuka dengan chip lantai di bawahnya
                                  aria-current={on ? 'true' : undefined}
                                  aria-expanded={on}
                                  title={`${b.floors.length} lantai, ${total} perangkat${none > 0 ? `, ${none} tidak dipantau` : ''}`}
                                  className={cn(TREE_ROW, on && 'bg-surface-active font-emphasis')}
                                  onClick={() => setBuilding(b.id)}
                                >
                                  <span className="min-w-0 flex-1 truncate order-3">{b.name}</span>
                                  {on ? <ChevronDown aria-hidden="true" className="order-1 size-4 shrink-0 text-fg-subtle" /> : <ChevronRight aria-hidden="true" className="order-1 size-4 shrink-0 text-fg-subtle" />}
                                  <Building2 aria-hidden="true" className="order-2 size-4 shrink-0 text-fg-subtle" />
                                  <CountTag down={down} warn={warn} total={total} className="order-4" />
                                </button>
                                {on && floors.length > 0 && (
                                  <div role="group" aria-label={`Lantai ${b.name}`} className="flex flex-wrap gap-1 pt-1 pl-8">
                                    {floors.map((f) => {
                                      const fDown = ds.some((d) => d.level === f.level && effStatus(d, live) === 'down')
                                      const fWarn = !fDown && ds.some((d) => d.level === f.level && warnIds.has(d.id))
                                      return (
                                        <button
                                          key={f.level}
                                          type="button"
                                          // native: chip lantai (aria-pressed), satu keluarga dengan pemilih lantai di peta
                                          aria-label={`Lantai ${f.level + 1}: ${f.name}`}
                                          aria-pressed={f.level === level}
                                          title={f.name}
                                          className={cn(FLOOR_CHIP, f.level === level ? 'border-action bg-action text-on-action' : 'border-line text-fg-muted hover:bg-surface-subtle hover:text-fg')}
                                          onClick={() => setLevel(f.level)}
                                        >
                                          Lt {f.level + 1}
                                          {(fDown || fWarn) && <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', fDown ? 'bg-status-danger-dot' : 'bg-status-warn-dot')} />}
                                        </button>
                                      )
                                    })}
                                  </div>
                                )}
                              </li>
                            )
                          })}
                        </ul>
                      </section>

                      {/* Lapisan peta: sakelar langsung; pengaturan rinci di popover */}
                      <section aria-label="Lapisan" className="mt-4 -mx-2">
                        {view === 'peta' && (
                          <div className="mb-1 flex items-center justify-end px-1">
                            <Popover label="Pengaturan lapisan" placement="below" alignment="end" width={320} content={<div className="flex flex-col gap-2 p-3"><MapDisplay data={data} /></div>}>
                              <span className="inline-flex"><IconButton label="Pengaturan lapisan" tooltip="Pengaturan lapisan" variant="ghost" size="sm" icon={<SlidersHorizontal aria-hidden="true" className="size-4 shrink-0" />} /></span>
                            </Popover>
                          </div>
                        )}
                        {view !== 'peta' ? (
                          <p className="px-2 text-caption text-fg-muted">Lapisan peta aktif di tampilan Peta.</p>
                        ) : (
                          <>
                            <LayerToggles />
                            {overview && (
                              <p className="mt-1 px-2 text-caption text-fg-muted">Pilih gedung untuk melihat heatmap Wi-Fi per lantai.</p>
                            )}
                          </>
                        )}
                        {vlans.length > 0 && (
                          <div className="mt-3 px-2">
                            <Selector
                              label="Filter VLAN"
                              size="sm"
                              value={vlanFilter === null ? '' : String(vlanFilter)}
                              onChange={(v) => setVlanFilter(parseVlanVid(v))}
                              options={[
                                { value: '', label: 'Semua VLAN' },
                                ...vlans.map((v) => ({ value: String(v.vid), label: `VLAN ${v.vid}, ${v.name}` })),
                              ]}
                            />
                          </div>
                        )}
                        {overview && (
                          <div role="group" aria-label="Jenis perangkat di peta" className="mt-3 px-2">
                            <div className="flex flex-wrap gap-2">
                              {TYPES.filter((t) => allProps.some((d) => d.type === t) || !types[t]).map((t) => (
                                <label key={t} className={CHIP}>
                                  <input type="checkbox" className="sr-only" checked={types[t]} onChange={() => toggleType(t)} />
                                  <DeviceIcon type={t} label={false} className={!types[t] ? 'opacity-30' : undefined} /> {LABEL[t]} <span className="text-fg-muted">{allProps.filter((d) => d.type === t).length}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                        )}
                      </section>

                      {/* Perlu perhatian: perangkat mati lalu peringatan di seluruh kampus */}
                      {attention.length > 0 && (
                        <section aria-label="Perlu perhatian" className="mt-4 -mx-2">
                          <ul className="flex flex-col">
                            {attention.slice(0, 8).map(({ d, tone }) => (
                              <li key={d.id}>
                                <button
                                  type="button"
                                  data-dev-row={d.id}
                                  // native: baris daftar perhatian (titik status + nama + lokasi)
                                  className={cn(TREE_ROW, 'gap-3', d.id === selectedId && 'bg-surface-active')}
                                  onClick={() => { select(d.id, d.level, d.building); refocus(TWIN_FOCUS.row(d.id), '[data-insp-title]') }}
                                >
                                  <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', tone === 'down' ? 'bg-status-danger-dot' : 'bg-status-warn-dot')} />
                                  <span className="min-w-0 flex-1 truncate">{d.name}<span className="sr-only">, {tone === 'down' ? 'mati' : 'peringatan'}</span></span>
                                  <span className="shrink-0 text-caption text-fg-subtle">{floorName(d)}</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}

                      {/* Gedung aktif: perangkat di lantai ini (peta menampilkan yang sama) */}
                      {!overview && !floorEmpty && (
                        <section aria-label={`Perangkat di ${activeFloorLabel}`} className="mt-4">
                          {TYPES.some((t) => floorCounts[t] > 0) && <div className="flex flex-wrap gap-2 mb-3">
                            {TYPES.filter((t) => floorCounts[t] > 0 || !types[t]).map((t) => (
                              <label key={t} className={CHIP}>
                                <input type="checkbox" className="sr-only" checked={types[t]} onChange={() => toggleType(t)} />
                                <DeviceIcon type={t} label={false} className={!types[t] ? 'opacity-30' : undefined} /> {LABEL[t]} <span className="text-fg-muted">{floorCounts[t]}</span>
                              </label>
                            ))}
                          </div>}
                          {list.length === 0 ? (
                            <EmptyState
                              isCompact
                              icon={<EmptyFigure name="Elevator" label="Elevator: lantai ini kosong" surface="var(--color-canvas)" wideOnly />}
                              title="Tidak ada perangkat di lantai ini"
                              description="Tidak ada perangkat yang cocok dengan filter di lantai ini."
                              actions={<Button label="Tampilkan semua" variant="secondary" size="sm" onClick={() => { setStatusFilter('all'); setVlanFilter(null); TYPES.forEach((t) => { if (!types[t]) toggleType(t) }) }} />}
                            />
                          ) : (
                            <div className="-mx-2">
                              {visibleList.map((d) => (
                                <DeviceRow key={d.id} d={d} selected={d.id === selectedId} down={isDown(d)} name={d.name} line2={<><span className="tabular-nums slashed-zero">{d.ip || '—'}</span>{d.room ? `, ${d.room}` : ''}</>} onSelect={() => select(d.id, d.level, d.building)} />
                              ))}
                              {!showAll && list.length > 100 && (
                                <span className="inline-flex mt-2 w-full px-2"><Button label={`Tampilkan semua (${list.length})`} variant="secondary" size="sm" onClick={() => setShowAll(true)} width="100%" /></span>
                              )}
                            </div>
                          )}
                        </section>
                      )}

                    </>
                  )}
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
