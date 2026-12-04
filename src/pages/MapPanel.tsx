// Peta mini Ringkasan: denah gedung 2D diwarnai status terburuk per gedung di atas basemap yang sama dengan Digital Twin, statis (tanpa geser/zoom).
// Dimuat malas dari Overview supaya maplibre tidak masuk muatan awal. Daftar gedung di bawah peta = jalur papan ketik yang setara.
import '../maplibreWorker' // harus sebelum peta dibuat; sengaja di sini agar maplibre tidak ikut entry
import { useEffect, useMemo, useRef, useState } from 'react'
import Map, { Layer, Marker, Source, type MapLayerMouseEvent, type MapRef } from 'react-map-gl/maplibre'
import type { ExpressionSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { CardListSkeleton } from '../components/Skeletons'
import { Button } from '@astryxdesign/core/Button'
import { useDataStore } from '../dataStore'
import { Panel } from '../components/Panel'
import { useBaseStyle } from '../basemap'
import { bbox, close } from '../geo'
import { MAP } from '../mapPalette'
import { useMetrics } from '../metrics/client'
import { STATE_LABEL, countsText, type BState } from '../overview'
import { useOverview } from '../overviewHooks'
import { enterCls, enterDelay } from '../formwork/styles'
import { navigate, onLinkClick } from '../router'
import { useTheme } from '../theme'
import { cx } from '../ui'

const twinPath = (id: string) => `/digital-twin?b=${encodeURIComponent(id)}`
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
// Luas denah (shoelace, derajat²): dalam status yang sama, gedung besar lebih dulu mendapat label
const area = (pts: readonly (readonly [number, number])[]) => Math.abs(pts.reduce((sum, [x, y], i) => { const [nx, ny] = pts[(i + 1) % pts.length]; return sum + x * ny - nx * y }, 0)) / 2

const stateMatch = (pick: (s: BState) => string | number): ExpressionSpecification =>
  ['match', ['get', 'state'], 'down', pick('down'), 'warn', pick('warn'), 'unknown', pick('unknown'), 'empty', pick('empty'), pick('up')] as ExpressionSpecification

function MapSkeleton() {
  return (
    <div role="status" aria-label="Memuat peta kampus" className={cx('relative', MAP_HEIGHT)}>
      <Skeleton width="100%" height="100%" />
      <span className="sr-only">Memuat peta kampus…</span>
    </div>
  )
}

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
  const [showEmpty, setShowEmpty] = useState(false)

  const byId = useMemo(() => new globalThis.Map((ov?.buildings ?? []).map((b) => [b.id, b])), [ov])
  // Daftar gedung: terburuk dulu (lalu isu terbanyak, lalu nama); gedung kosong (tanpa perangkat) dilipat di balik satu tombol
  // supaya daftar tidak memanjang jauh melewati panel samping. Gedung kosong tetap terlihat di peta dan bisa dibuka.
  const listed = useMemo(() => [...(ov?.buildings ?? [])].sort((a, b) => RANK[a.state] - RANK[b.state] || b.issues - a.issues || a.name.localeCompare(b.name, 'id')), [ov])
  const emptyCount = listed.filter((b) => b.state === 'empty').length
  const firstEmpty = listed.length - emptyCount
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
  // Basemap sama dengan Digital Twin (null selama style vektor dimuat; gagal = cadangan raster OSM)
  const style = useBaseStyle(dark)

  // Peta statis: bingkai ulang saat wadah berubah ukuran (rotasi layar, lebar jendela)
  useEffect(() => {
    const el = boxRef.current
    if (!el || !bounds || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => { mapRef.current?.fitBounds(bounds, { padding: PAD, bearing, duration: 0 }) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [bounds, bearing])

  // Label gedung yang bertabrakan disembunyikan (greedy: status terburuk, lalu gedung terluas dulu); nama tetap ada di tooltip dan daftar.
  // Kotak label diukur dari span yang dirender (+2px tiap sisi) dan ditolak bila menimpa label lain atau isi denah gedung lain.
  const placeLabels = () => {
    const m = mapRef.current
    if (!m || !data) return
    const fills = m.getLayer('bld-fill') !== undefined // gaya belum memuat lapisan: query dengan layers yang tidak ada melempar galat
    const box = m.getContainer().getBoundingClientRect()
    const taken: { x0: number; y0: number; x1: number; y1: number }[] = []
    const hide = new Set<string>()
    const order = [...data.buildings].sort((a, b) => RANK[byId.get(a.id)?.state ?? 'unknown'] - RANK[byId.get(b.id)?.state ?? 'unknown'] || area(b.outline) - area(a.outline))
    for (const b of order) {
      const el = m.getContainer().querySelector(`[data-bld-label="${CSS.escape(b.id)}"]`)
      if (!el) continue
      const r = el.getBoundingClientRect()
      const q = { x0: r.left - box.left - 2, y0: r.top - box.top - 2, x1: r.right - box.left + 2, y1: r.bottom - box.top + 2 }
      // Label yang terpotong tepi peta disembunyikan juga (nama tetap di tooltip dan daftar)
      const outside = q.x0 < 0 || q.y0 < 0 || q.x1 > box.width || q.y1 > box.height
      const hitsLabel = outside || taken.some((t) => q.x0 < t.x1 && t.x0 < q.x1 && q.y0 < t.y1 && t.y0 < q.y1)
      // Terhadap denah gedung lain kotak dipersempit 2px: menyentuh garis tepi masih boleh, menimpa isi gedung tidak
      const hitsOther = !hitsLabel && fills && m.queryRenderedFeatures([[q.x0 + 4, q.y0 + 4], [q.x1 - 4, q.y1 - 4]], { layers: ['bld-fill'] }).some((f) => f.properties?.id !== b.id)
      if (hitsLabel || hitsOther) hide.add(b.id)
      else taken.push(q)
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
        <Button href="/digital-twin" label="Buka digital twin" variant="secondary" size="sm" onClick={(e) => onLinkClick(e, { transition: true })} />
      }
      footer={
        <>
          <span className="text-caption text-(--color-muted)">Klik gedung untuk membuka digital twin dengan gedung itu terpilih</span>
          {dummy && <span className="text-caption text-(--color-muted)">Data contoh</span>}
        </>
      }
    >
      {!data && dataError ? (
        <ErrorState title="Gagal memuat peta kampus" description={dataError} onRetry={() => void loadData()} />
      ) : !data || !ov ? (
        <>
          <MapSkeleton />
          <CardListSkeleton />
        </>
      ) : !bounds ? (
        <EmptyState isCompact title="Belum ada gedung" description="Tambahkan gedung di editor peta Digital Twin." />
      ) : (
        <>
          {/* Daftar gedung tidak menunggu style basemap: kerangka hanya di kotak peta, jadi panel tidak memanjang saat peta siap (CLS) */}
          {!style ? <MapSkeleton /> : (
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
              {/* Label tersembunyi tetap dirender (invisible) agar kotaknya bisa diukur ulang tiap peta diam */}
              {data.buildings.map((b) => (
                <Marker key={b.id} longitude={b.center[0]} latitude={b.center[1]} anchor="center" style={{ pointerEvents: 'none' }}>
                  {/* Nama panjang turun ke baris kedua (maks 7em); latar per baris (inline + clone) supaya kotaknya selebar teks, bukan selebar 7em */}
                  <span aria-hidden="true" className="block max-w-[7em] text-center text-micro font-title">
                    <span
                      data-bld-label={b.id}
                      className={cx('rounded-chip bg-(--color-bg)/85 box-decoration-clone px-1 py-px text-(--color-fg)', hiddenLabels.has(b.id) && 'invisible')}
                    >
                      {b.name.trim()}
                    </span>
                  </span>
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
          )}

          {/* Kolom mengikuti lebar daftar (@container), bukan viewport: dua kolom hanya bila tiap kartu muat meta satu baris */}
          <div className="@container fade-in">
            <ul id="daftar-gedung" aria-label="Daftar gedung" className="grid grid-cols-1 gap-2 @md:grid-cols-2">
              {(showEmpty ? listed : listed.slice(0, firstEmpty)).map((b, i) => (
                <li key={b.id} className={i >= firstEmpty ? enterCls : undefined} style={i >= firstEmpty ? enterDelay(Math.min(i - firstEmpty, 8)) : undefined}>
                  <a
                    href={twinPath(b.id)}
                    onClick={(e) => onLinkClick(e, { transition: true })}
                    onMouseEnter={() => setListHot(b.id)}
                    onMouseLeave={() => setListHot(null)}
                    onFocus={() => setListHot(b.id)}
                    onBlur={() => setListHot(null)}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-ctl bg-(--color-bg) px-3 py-2.5 transition-[background-color] duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                  >
                    <span className="truncate text-body font-title text-(--color-fg)" title={b.name}>{b.name}</span>
                    {/* Penanda = warna isi gedung di peta, jadi sekaligus legenda; labelnya teks agar status tidak hanya warna */}
                    <span className="flex items-center gap-1.5 whitespace-nowrap text-caption text-(--color-muted)">
                      <span aria-hidden="true" className={cx('size-3 shrink-0 rounded-chip border-2', SWATCH[b.state])} />
                      {STATE_LABEL[b.state]}
                    </span>
                    <span className="col-span-2 truncate text-caption text-(--color-muted) tabular-nums" title={countsText(b)}>{countsText(b)}</span>
                  </a>
                </li>
              ))}
            </ul>
            {emptyCount > 0 && (
              // -ms-3 = padding tombol ghost sm: teks segaris dengan tepi isi panel
              <span className="mt-2 -ms-3 flex">
                <Button
                  label={showEmpty ? 'Sembunyikan gedung kosong' : `Tampilkan ${emptyCount} gedung kosong`}
                  variant="ghost"
                  size="sm"
                  aria-expanded={showEmpty}
                  aria-controls="daftar-gedung"
                  onClick={() => setShowEmpty((v) => !v)}
                />
              </span>
            )}
          </div>
        </>
      )}
    </Panel>
  )
}
