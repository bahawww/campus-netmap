// Peta mini Ringkasan: denah gedung 2D diwarnai status terburuk per gedung, statis (tanpa geser/zoom), tanpa tile eksternal.
// Dimuat malas dari Overview supaya maplibre tidak masuk muatan awal. Daftar gedung di bawah peta = jalur papan ketik yang setara.
import '../maplibreWorker' // harus sebelum peta dibuat; sengaja di sini agar maplibre tidak ikut entry
import { useEffect, useMemo, useRef, useState } from 'react'
import Map, { Layer, Marker, Source, type MapLayerMouseEvent, type MapRef } from 'react-map-gl/maplibre'
import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Skeleton, buttonCls } from '../components/ui'
import { ErrorState } from '../components/ErrorState'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { useDataStore } from '../dataStore'
import { Panel } from '../components/Panel'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { bbox, close } from '../geo'
import { MAP } from '../mapPalette'
import { useMetrics } from '../metrics/client'
import { STATE_LABEL, countsText, type BState } from '../overview'
import { useOverview } from '../overviewHooks'
import { navigate, onLinkClick } from '../router'
import { useTheme } from '../theme'
import { cx } from '../ui'

const twinPath = (id: string) => `/digital-twin?b=${encodeURIComponent(id)}`
const DOT: Record<BState, 'error' | 'warning' | 'success' | 'neutral'> = { down: 'error', warn: 'warning', up: 'success', unknown: 'neutral', empty: 'neutral' }
// Penanda daftar = token yang nilainya sama dengan warna isi gedung di peta (mapPalette.bld)
const SWATCH: Record<BState, string> = {
  down: 'border-(--color-sig-down) bg-(--color-surface-error)',
  warn: 'border-dashed border-(--color-sig-warn) bg-(--color-surface-warning)',
  up: 'border-(--color-border-strong) bg-(--color-bg)',
  unknown: 'border-(--color-sig-unknown) bg-(--color-map-ground)',
  empty: 'border-(--color-sig-unknown) bg-(--color-map-ground)',
}
const MAP_HEIGHT = 'h-[340px] sm:h-[420px] lg:h-[480px]'
const PAD = 28
// Kampus memanjang utara-selatan di kotak yang lebar: putar 90° agar gedung tidak mengecil (lebar dikoreksi cos lintang)
export const campusBearing = (bounds: [[number, number], [number, number]] | null): 0 | 90 => {
  if (!bounds) return 0
  const [[x0, y0], [x1, y1]] = bounds
  const dx = (x1 - x0) * Math.cos(((y0 + y1) / 2) * Math.PI / 180)
  return y1 - y0 > 1.4 * dx ? 90 : 0
}
const RANK: Record<BState, number> = { down: 0, warn: 1, up: 2, unknown: 3, empty: 4 }

const stateMatch = (pick: (s: BState) => string | number): ExpressionSpecification =>
  ['match', ['get', 'state'], 'down', pick('down'), 'warn', pick('warn'), 'unknown', pick('unknown'), 'empty', pick('empty'), pick('up')] as ExpressionSpecification

export default function MapPanel({ className }: { className?: string }) {
  const data = useDataStore((s) => s.data)
  const dataError = useDataStore((s) => s.error)
  const loadData = useDataStore((s) => s.load)
  const dummy = useMetrics((s) => s.summary?.source === 'dummy')
  const ov = useOverview()
  const dark = useTheme((s) => s.dark)
  const pal = (dark ? MAP.dark : MAP.light)
  const mapRef = useRef<MapRef>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [hot, setHot] = useState<{ id: string; x: number; y: number; w: number } | null>(null)
  const [listHot, setListHot] = useState<string | null>(null)
  const [hiddenLabels, setHiddenLabels] = useState<ReadonlySet<string>>(new Set())

  const byId = useMemo(() => new globalThis.Map((ov?.buildings ?? []).map((b) => [b.id, b])), [ov])
  const bounds = useMemo(() => {
    const pts = (data?.buildings ?? []).flatMap((b) => b.outline)
    if (!pts.length) return null
    const b = bbox(pts)
    return [[b.minX, b.minY], [b.maxX, b.maxY]] as [[number, number], [number, number]]
  }, [data])
  // Kampus memanjang utara-selatan di kotak yang lebar: putar 90° agar gedung tidak mengecil; penanda utara ikut diputar
  const bearing = useMemo(() => campusBearing(bounds), [bounds])
  const hotId = hot?.id ?? listHot
  const fc = useMemo(() => ({
    type: 'FeatureCollection' as const,
    features: (data?.buildings ?? []).map((b) => ({
      type: 'Feature' as const,
      properties: { id: b.id, state: byId.get(b.id)?.state ?? 'unknown', hot: b.id === hotId },
      geometry: { type: 'Polygon' as const, coordinates: [close(b.outline), ...(b.holes ?? []).map(close)] },
    })),
  }), [data, byId, hotId])
  // Tanpa sumber tile: peta tetap jalan offline dan tangkapan layar deterministik
  const style = useMemo<StyleSpecification>(() => ({ version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': pal.basemap.land } }] }), [pal])

  // Peta statis: bingkai ulang saat wadah berubah ukuran (rotasi layar, lebar jendela)
  useEffect(() => {
    const el = boxRef.current
    if (!el || !bounds || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => { mapRef.current?.fitBounds(bounds, { padding: PAD, bearing, duration: 0 }) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [bounds, bearing])

  // Label gedung yang bertabrakan di layar disembunyikan (greedy: status terburuk dulu); nama tetap ada di tooltip dan daftar
  const placeLabels = () => {
    const m = mapRef.current
    if (!m || !data) return
    const taken: { x: number; y: number; w: number }[] = []
    const hide = new Set<string>()
    const order = [...data.buildings].sort((a, b) => RANK[byId.get(a.id)?.state ?? 'unknown'] - RANK[byId.get(b.id)?.state ?? 'unknown'] || a.name.localeCompare(b.name))
    for (const b of order) {
      const p = m.project(b.center), w = b.name.trim().length * 6.5 + 12
      if (taken.some((t) => Math.abs(t.x - p.x) < (t.w + w) / 2 && Math.abs(t.y - p.y) < 18)) hide.add(b.id)
      else taken.push({ x: p.x, y: p.y, w })
    }
    setHiddenLabels((prev) => (prev.size === hide.size && [...hide].every((id) => prev.has(id)) ? prev : hide))
  }

  const onMove = (e: MapLayerMouseEvent) => {
    const id = e.features?.[0]?.properties?.id as string | undefined
    setHot(id ? { id, x: e.point.x, y: e.point.y, w: e.target.getContainer().clientWidth } : null)
  }
  const open = (id: string) => navigate(twinPath(id), { transition: true })
  const tip = hot ? byId.get(hot.id) : undefined

  return (
    <Panel
      className={className}
      title="Peta kampus"
      subtitle="Warna gedung mengikuti perangkat terburuknya"
      meta={
        <a href="/digital-twin" onClick={(e) => onLinkClick(e, { transition: true })} className={cx(buttonCls({ variant: 'secondary', size: 'sm' }), 'max-sm:min-h-11')}>
          Buka digital twin
        </a>
      }
      footer={
        <>
          <span>Klik gedung untuk membuka digital twin dengan gedung itu terpilih</span>
          {dummy && <span className="text-caption text-(--color-muted)">Data contoh</span>}
        </>
      }
    >
      {!data && dataError ? (
        <ErrorState title="Gagal memuat peta kampus" description={dataError} onRetry={() => void loadData()} />
      ) : !data || !ov ? (
        <div role="status" aria-label="Memuat peta kampus" className={cx('relative', MAP_HEIGHT)}>
          <Skeleton className="h-full w-full rounded-ctl" />
          <span className="sr-only">Memuat peta kampus…</span>
        </div>
      ) : !bounds ? (
        <EmptyState isCompact title="Belum ada gedung" description="Tambahkan gedung di editor peta Digital Twin." />
      ) : (
        <>
          <div
            ref={boxRef}
            role="img"
            aria-label="Peta kampus dengan status tiap gedung. Daftar gedung yang bisa dibuka ada di bawah peta."
            className={cx('relative w-full overflow-hidden rounded-ctl border border-(--color-border)', MAP_HEIGHT)}
            style={{ viewTransitionName: 'netmap-map' }}
          >
            <Map
              ref={mapRef}
              id="netmap-overview"
              mapStyle={style}
              initialViewState={{ bounds, bearing, fitBoundsOptions: { padding: PAD } }}
              style={{ width: '100%', height: '100%' }}
              dragPan={false}
              dragRotate={false}
              scrollZoom={false}
              doubleClickZoom={false}
              touchZoomRotate={false}
              touchPitch={false}
              keyboard={false}
              boxZoom={false}
              attributionControl={false}
              interactiveLayerIds={['bld-fill']}
              cursor={hot ? 'pointer' : ''}
              onLoad={(e) => { e.target.getCanvas().tabIndex = -1; if (bounds) e.target.fitBounds(bounds, { padding: PAD, bearing, duration: 0 }) }}
              onIdle={placeLabels} // jalur papan ketik = daftar gedung, bukan kanvas
              onMouseMove={onMove}
              onMouseLeave={() => setHot(null)}
              onClick={(e) => { const id = e.features?.[0]?.properties?.id as string | undefined; if (id) open(id) }}
            >
              <Source id="bld" type="geojson" data={fc}>
                <Layer id="bld-fill" type="fill" paint={{
                  'fill-color': stateMatch((s) => ({ down: pal.bld.fillDown, warn: pal.bld.fillWarn, unknown: pal.bld.fillUnknown, empty: pal.bld.fillUnknown, up: pal.bld.fill })[s]),
                  'fill-opacity': 1,
                }} />
                <Layer id="bld-line" type="line" filter={['!=', ['get', 'state'], 'warn']} paint={{
                  'line-color': ['case', ['get', 'hot'], pal.sig.select, stateMatch((s) => ({ down: pal.bld.outlineDown, warn: pal.bld.outlineWarn, unknown: pal.bld.outlineUnknown, empty: pal.bld.outlineUnknown, up: pal.surface.borderStrong })[s])] as ExpressionSpecification,
                  'line-width': ['case', ['get', 'hot'], 3, ['==', ['get', 'state'], 'down'], 3, 1.5],
                }} />
                <Layer id="bld-line-warn" type="line" filter={['==', ['get', 'state'], 'warn']} paint={{
                  'line-color': ['case', ['get', 'hot'], pal.sig.select, pal.bld.outlineWarn] as ExpressionSpecification,
                  'line-width': ['case', ['get', 'hot'], 3, 2],
                  'line-dasharray': [4, 2],
                }} />
              </Source>
              {data.buildings.filter((b) => !hiddenLabels.has(b.id)).map((b) => (
                <Marker key={b.id} longitude={b.center[0]} latitude={b.center[1]} anchor="center" style={{ pointerEvents: 'none' }}>
                  <span className="rounded-chip bg-(--color-bg)/85 px-1 py-px text-micro font-title whitespace-nowrap text-(--color-fg)">{b.name.trim()}</span>
                </Marker>
              ))}
            </Map>
            {bearing !== 0 && (
              <span className="glass rounded-chip absolute top-2 right-2 flex items-center gap-1 px-2 py-0.5 text-micro font-title text-(--color-muted)">
                <span aria-hidden="true" className="inline-block" style={{ transform: `rotate(${-bearing}deg)` }}>↑</span> Utara
              </span>
            )}
            {tip && hot && (
              <div
                aria-hidden="true"
                className="glass rounded-ctl pointer-events-none absolute z-10 flex max-w-60 flex-col gap-0.5 px-3 py-2 text-caption"
                style={{ left: Math.max(8, Math.min(hot.x + 12, hot.w - 244)), top: Math.max(hot.y - 8, 8), transform: 'translateY(-100%)' }}
              >
                <span className="font-title text-(--color-fg)">{tip.name}</span>
                <span className="text-(--color-muted)">{STATE_LABEL[tip.state]}</span>
                <span className="text-(--color-muted)">{countsText(tip)}</span>
              </div>
            )}
          </div>

          <ul aria-label="Daftar gedung" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {ov.buildings.map((b) => (
              <li key={b.id}>
                <a
                  href={twinPath(b.id)}
                  onClick={(e) => onLinkClick(e, { transition: true })}
                  onMouseEnter={() => setListHot(b.id)}
                  onMouseLeave={() => setListHot(null)}
                  onFocus={() => setListHot(b.id)}
                  onBlur={() => setListHot(null)}
                  className="flex min-h-11 items-center gap-3 rounded-ctl bg-(--color-bg) px-3 py-1.5 hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                >
                  <span aria-hidden="true" className={cx('size-3.5 shrink-0 rounded-chip border-2', SWATCH[b.state])} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-body font-title text-(--color-fg)">{b.name}</span>
                    <span className="truncate text-caption text-(--color-muted)">{countsText(b)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-caption text-(--color-muted)"><StatusDot variant={DOT[b.state]} label={STATE_LABEL[b.state]} />{STATE_LABEL[b.state]}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  )
}
