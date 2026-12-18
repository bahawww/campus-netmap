// Peta mini Ringkasan: denah gedung 2D diwarnai status terburuk per gedung di atas basemap yang sama dengan Digital Twin, statis (tanpa geser/zoom).
// Dimuat malas dari Overview supaya maplibre tidak masuk muatan awal. Grid chip gedung di bawah peta (4 kolom, 2 di ponsel)
// = jalur papan ketik yang setara: tiap chip membuka gedungnya di digital twin.
import '../maplibreWorker' // harus sebelum peta dibuat; sengaja di sini agar maplibre tidak ikut entry
import { useEffect, useMemo, useRef, useState } from 'react'
import Map, { Layer, Marker, Source, type MapLayerMouseEvent, type MapRef } from 'react-map-gl/maplibre'
import type { ExpressionSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { DataState } from '../components/DataState'
import { CardListSkeleton } from '../components/Skeletons'
import { retryData, useDataStore } from '../dataStore'
import { DashCard, MAP_H } from './dashUi'
import { useBaseStyle } from '../basemap'
import { bbox, close } from '../geo'
import { MAP } from '../mapPalette'
import { STATE_LABEL, countsText, type BState, type BuildingStatus } from '../overview'
import { useOverview } from '../overviewHooks'
import { enterDelay } from '../formwork/styles'
import { navigate, onLinkClick } from '../router'
import { useTheme } from '../theme'
import { cn } from '../ui/cn'
import { calloutSpot, labelSpot, type LabelBox, type Leader } from '../mapPanelLabel'
import { EmptyFigure } from '../components/EmptyFigure'
import { EmptyState, Skeleton, Button, StatusDot } from '../ui'
import { ArrowRight } from '../icons'
import { num } from '../format'

const twinPath = (id: string) => `/digital-twin?b=${encodeURIComponent(id)}`
// Penanda daftar = token yang nilainya sama dengan warna isi gedung di peta (mapPalette.bld)
const DOT: Record<BState, 'error' | 'warning' | 'success' | 'neutral'> = { down: 'error', warn: 'warning', up: 'success', unknown: 'neutral', empty: 'neutral' }
// Chip gedung: mati = latar tint galat + garis galat; peringatan = nama berwarna; lainnya netral dengan hover muted
const CHIP: Record<BState, string> = {
  down: 'border-error bg-surface-error',
  warn: 'border-hairline bg-surface hover:bg-surface-2',
  up: 'border-hairline bg-surface hover:bg-surface-2',
  unknown: 'border-hairline bg-surface hover:bg-surface-2',
  empty: 'border-hairline bg-surface hover:bg-surface-2',
}
const CHIP_NAME: Record<BState, string> = { down: 'text-error', warn: 'text-warning', up: 'text-fg', unknown: 'text-muted', empty: 'text-muted' }
// "7/8 online" = merespons dari semua perangkat gedung; tanpa data pantau ditulis apa adanya
const chipCount = (b: Pick<BuildingStatus, 'total' | 'monitored' | 'down'>) =>
  !b.total ? 'Kosong' : !b.monitored ? 'Tanpa data' : `${num(b.monitored - b.down)}/${num(b.total)} online`
// Legenda memakai kosakata alarm (Kritis) seperti mockup; chip tetap memakai STATE_LABEL
const LEGEND_LABEL = { up: STATE_LABEL.up, warn: STATE_LABEL.warn, down: 'Kritis' } as const
const LINK = 'inline-flex items-center gap-1 rounded-chip text-secondary text-accent no-underline hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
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
    <div role="status" aria-label="Memuat peta kampus" className={cn('relative', MAP_H)}>
      <Skeleton width="100%" height="100%" />
      <span className="sr-only">Memuat peta kampus…</span>
    </div>
  )
}

export default function MapPanel({ className }: { className?: string }) {
  const data = useDataStore((s) => s.data)
  const dataError = useDataStore((s) => s.error)
  const ov = useOverview()
  const dark = useTheme((s) => s.dark)
  const pal = (dark ? MAP.dark : MAP.light)
  const mapRef = useRef<MapRef>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [hot, setHot] = useState<{ id: string; x: number; y: number; w: number } | null>(null)
  const [listHot, setListHot] = useState<string | null>(null)
  // Geser label (piksel) dari titik pusat gedung; gedung yang tidak ada di sini labelnya tidak digambar
  const [labelOffsets, setLabelOffsets] = useState<ReadonlyMap<string, [number, number]>>(new globalThis.Map())
  // Garis penunjuk callout (piksel kotak peta) untuk label yang ditaruh jauh dari gedungnya
  const [leaders, setLeaders] = useState<readonly (Leader & { id: string })[]>([])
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

  // Label gedung ditempatkan greedy (status terburuk, lalu gedung terluas dulu) lewat labelSpot: tidak pernah memotong garis gedung mana pun
  // (termasuk denahnya sendiri). Tanpa posisi bebas di dekat gedung, label jadi callout (calloutSpot) setelah semua label biasa, dengan garis
  // penunjuk ke denahnya; bila itu pun gagal label tidak digambar, nama tetap ada di tooltip dan daftar. Ukuran diukur dari span yang dirender.
  const placeLabels = () => {
    const m = mapRef.current
    if (!m || !data) return
    const box = m.getContainer().getBoundingClientRect()
    const proj = (p: readonly [number, number]): [number, number] => { const s = m.project([p[0], p[1]]); return [s.x, s.y] }
    const blds = data.buildings.map((b) => [b.outline, ...(b.holes ?? [])].map((r) => r.map(proj)))
    const taken: LabelBox[] = []
    const next = new globalThis.Map<string, [number, number]>()
    const lines: (Leader & { id: string })[] = []
    const later: [number, number, number][] = []
    const put = (i: number, q: LabelBox) => {
      taken.push(q)
      const [px, py] = proj(data.buildings[i].center)
      next.set(data.buildings[i].id, [Math.round((q.x0 + q.x1) / 2 - px), Math.round((q.y0 + q.y1) / 2 - py)])
    }
    const order = [...data.buildings.keys()].sort((i, j) => RANK[byId.get(data.buildings[i].id)?.state ?? 'unknown'] - RANK[byId.get(data.buildings[j].id)?.state ?? 'unknown'] || area(data.buildings[j].outline) - area(data.buildings[i].outline))
    for (const i of order) {
      const b = data.buildings[i]
      const el = m.getContainer().querySelector(`[data-bld-label="${CSS.escape(b.id)}"]`)
      if (!el) continue
      const r = el.getBoundingClientRect()
      const q = labelSpot(blds, i, r.width, r.height, { w: box.width, h: box.height }, taken)
      if (q) put(i, q)
      else later.push([i, r.width, r.height])
    }
    for (const [i, w, h] of later) {
      const c = calloutSpot(blds, i, w, h, { w: box.width, h: box.height }, taken, lines)
      if (!c) continue
      put(i, c.box)
      lines.push({ id: data.buildings[i].id, from: c.from, via: c.via, to: c.to })
    }
    setLabelOffsets((prev) => (prev.size === next.size && [...next].every(([id, [x, y]]) => prev.get(id)?.[0] === x && prev.get(id)?.[1] === y) ? prev : next))
    const rnd = (p: [number, number]) => p.map(Math.round) as [number, number]
    const snapped = lines.map((l) => ({ id: l.id, from: rnd(l.from), via: l.via && rnd(l.via), to: rnd(l.to) }))
    setLeaders((prev) => (JSON.stringify(prev) === JSON.stringify(snapped) ? prev : snapped))
  }

  const onMove = (e: MapLayerMouseEvent) => {
    const id = e.features?.[0]?.properties?.id as string | undefined
    setHot(id ? { id, x: e.point.x, y: e.point.y, w: e.target.getContainer().clientWidth } : null)
  }
  const open = (id: string) => navigate(twinPath(id), { transition: true })
  const tip = hot ? byId.get(hot.id) : undefined

  // Legenda kepala kartu: jumlah gedung per status (sama dengan warna isi gedung di peta)
  const legend = (['up', 'warn', 'down'] as const).map((st) => ({ st, n: listed.filter((b) => b.state === st).length }))
  const twinLink = (
    <a href="/digital-twin" onClick={(e) => onLinkClick(e, { transition: true })} className={LINK}>
      Buka twin<ArrowRight aria-hidden="true" size={16} className="shrink-0" />
    </a>
  )

  return (
    <DashCard
      className={className}
      flat
      title="Peta kampus"
      subtitle={<span className="max-sm:hidden">Warna gedung mengikuti perangkat terburuk di dalamnya.</span>}
      action={
        <>
          {ov && listed.length > 0 && (
            <ul aria-label="Legenda status gedung" className="hidden items-center gap-4 text-caption text-muted tabular-nums @xl:flex">
              {legend.map(({ st, n }) => (
                <li key={st} className="flex items-center gap-2">
                  <StatusDot variant={DOT[st]} label={`${LEGEND_LABEL[st]}: ${num(n)} gedung`} />
                  <span aria-hidden="true">{LEGEND_LABEL[st]} {num(n)}</span>
                </li>
              ))}
            </ul>
          )}
          <span className="@xl:hidden">{twinLink}</span>
        </>
      }
      bodyClassName="gap-4 px-6 pb-6 max-sm:px-0 max-sm:pb-0"
    >
      {!data || !ov ? (
        // H1: kartu peta berakhir di pesan dengan Coba lagi bila server tidak menjawab dalam 10 detik, bukan kerangka tanpa akhir
        <DataState
          label="peta kampus"
          loading
          error={dataError}
          onRetry={retryData}
          skeleton={<><MapSkeleton /><CardListSkeleton /></>}
        />
      ) : !bounds ? (
        <EmptyState icon={<EmptyFigure name="Terrain" label="Terrain: belum ada gedung" />} isCompact title="Belum ada gedung" description="Tambahkan gedung di editor peta Digital Twin." />
      ) : (
        <>
          {/* Daftar gedung tidak menunggu style basemap: kerangka hanya di kotak peta, jadi panel tidak memanjang saat peta siap (CLS) */}
          {!style ? <MapSkeleton /> : (
          <div
            ref={boxRef}
            role="img"
            aria-label="Peta kampus dengan status tiap gedung. Daftar gedung yang bisa dibuka ada di bawah peta."
            className={cn('relative w-full overflow-hidden rounded-tile bg-map-ground', MAP_H)}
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
              onLoad={(e) => { e.target.getCanvas().tabIndex = -1; if (bounds) e.target.fitBounds(bounds, { padding: PAD, bearing, duration: 0 }); requestAnimationFrame(placeLabels) }}
              // Label ditempatkan saat peta diam, dan juga tiap selesai dibingkai ulang: ubin basemap yang gagal dimuat
              // (jaringan tertutup) bisa menunda idle tanpa batas, padahal posisi gedung sudah pasti
              onIdle={placeLabels} // jalur papan ketik = daftar gedung, bukan kanvas
              onMoveEnd={placeLabels}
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
                <Marker key={b.id} longitude={b.center[0]} latitude={b.center[1]} anchor="center" offset={labelOffsets.get(b.id)} style={{ pointerEvents: 'none' }}>
                  {/* Nama panjang turun ke baris kedua (maks 7em); latar per baris (inline + clone) supaya kotaknya selebar teks, bukan selebar 7em */}
                  <span aria-hidden="true" className="text-micro font-title block text-center" style={{ maxWidth: '7em' }}>
                    <span
                      data-bld-label={b.id}
                      className={cn('box-decoration-clone rounded-chip bg-bg/85 px-1 py-px text-fg', !labelOffsets.has(b.id) && 'invisible')}
                    >
                      {b.name.trim()}
                    </span>
                  </span>
                </Marker>
              ))}
            </Map>
            {/* Garis rambut callout: label ke titik kecil di denah gedungnya; tidak memotong gedung atau label lain (calloutSpot) */}
            {leaders.length > 0 && (
              <svg aria-hidden="true" className="pointer-events-none absolute inset-0 w-full h-full text-fg">
                {leaders.map((l) => (
                  <g key={l.id} fill="currentColor" stroke="currentColor" opacity={0.55}>
                    <polyline points={[l.from, l.via, l.to].filter((p) => p).join(' ')} fill="none" style={{ strokeWidth: 'var(--rule-w)' }} />
                    <circle cx={l.to[0]} cy={l.to[1]} r={1.5} stroke="none" />
                  </g>
                ))}
              </svg>
            )}
            {bearing !== 0 && (
              <span className="border border-border bg-surface shadow-float text-micro font-title rounded-pill absolute top-3 right-3 flex items-center gap-1 px-3 py-1 text-muted">
                <span aria-hidden="true" className="inline-block" style={{ transform: `rotate(${-bearing}deg)` }}>↑</span> Utara
              </span>
            )}
            {tip && hot && (
              <div
                aria-hidden="true"
                className="border border-border bg-surface shadow-float text-caption rounded-tile pointer-events-none absolute z-10 flex max-w-60 flex-col gap-0.5 px-3 py-2"
                style={{ left: Math.max(8, Math.min(hot.x + 12, hot.w - 244)), top: Math.max(hot.y - 8, 8), transform: 'translateY(-100%)' }}
              >
                <span className="font-title text-fg">{tip.name}</span>
                <span className="text-muted">{STATE_LABEL[tip.state]}</span>
                <span className="text-muted">{countsText(tip)}</span>
              </div>
            )}
          </div>
          )}

          {/* Grid chip gedung: 4 kolom bila kartu lebar (@2xl), 2 kolom di ponsel. Terburuk dulu; gedung kosong dilipat di balik satu tombol */}
          <div className="@container fade-in flex flex-col gap-2">
            <ul id="daftar-gedung" aria-label="Daftar gedung" className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
              {(showEmpty ? listed : listed.slice(0, firstEmpty)).map((b, i) => (
                <li
                  key={b.id}
                  className={cn('min-w-0', i >= firstEmpty && 'enter')}
                  style={i >= firstEmpty ? enterDelay(Math.min(i - firstEmpty, 8)) : undefined}
                >
                  <a
                    href={twinPath(b.id)}
                    aria-label={`${b.name}: ${STATE_LABEL[b.state]}, ${countsText(b)}. Buka di digital twin`}
                    onClick={(e) => onLinkClick(e, { transition: true })}
                    onMouseEnter={() => setListHot(b.id)}
                    onMouseLeave={() => setListHot(null)}
                    onFocus={() => setListHot(b.id)}
                    onBlur={() => setListHot(null)}
                    className={cn(
                      'flex h-10 min-w-0 cursor-pointer items-center gap-2 rounded-inset border px-3 text-body no-underline coarse:h-11',
                      'transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                      CHIP[b.state],
                    )}
                  >
                    <StatusDot variant={DOT[b.state]} label={STATE_LABEL[b.state]} />
                    <span className={cn('min-w-0 truncate font-title', CHIP_NAME[b.state])}>{b.name}</span>
                    <span className={cn('ms-auto shrink-0 whitespace-nowrap tabular-nums slashed-zero', b.state === 'down' ? 'text-error' : 'text-muted')}>{chipCount(b)}</span>
                  </a>
                </li>
              ))}
            </ul>
            {emptyCount > 0 && (
              // -ms-3 = padding tombol ghost sm: teks segaris dengan tepi isi kartu
              <span className="-ms-3 flex">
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
    </DashCard>
  )
}
