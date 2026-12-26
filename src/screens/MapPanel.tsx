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
import { DashCard, MAP_H, MapLegendSkeleton, useSettled } from './dashUi'
import { useBaseStyle } from '../basemap'
import { bbox, close } from '../geo'
import { MAP } from '../mapPalette'
import { STATE_LABEL, countsText, type BState, type BuildingStatus } from '../overview'
import { useOverview } from '../overviewHooks'
import { enterDelay } from '../formwork/styles'
import { useVelocityTilt } from '../formwork/spring'
import { navigate, onLinkClick } from '../router'
import { useTheme } from '../theme'
import { cn } from '../ui/cn'
import { calloutSpot, labelSpot, type LabelBox, type Leader } from '../mapPanelLabel'
import { EmptyFigure } from '../components/EmptyFigure'
import { EmptyState, Skeleton, Button, StatusDot } from '../ui'
import { ArrowRight, ArrowUp } from '../icons'
import { num } from '../format'
import { buildGraph, impactOf } from '../analysis'
import { useLive, useLiveDevices } from '../live'
import { ago, nounOf } from './attentionUtil'

const twinPath = (id: string) => `/digital-twin?b=${encodeURIComponent(id)}`
// Penanda daftar = token yang nilainya sama dengan warna isi gedung di peta (mapPalette.bld)
const DOT: Record<BState, 'error' | 'warning' | 'success' | 'neutral'> = { down: 'error', warn: 'warning', up: 'success', unknown: 'neutral', empty: 'neutral' }
// Chip gedung: semua netral; titik status membawa arti warna.
const CHIP: Record<BState, string> = {
  down: 'border-transparent bg-surface-subtle hover:bg-surface-hover',
  warn: 'border-transparent bg-surface-subtle hover:bg-surface-hover',
  up: 'border-transparent bg-surface-subtle hover:bg-surface-hover',
  unknown: 'border-transparent bg-surface-subtle hover:bg-surface-hover',
  empty: 'border-transparent bg-surface-subtle hover:bg-surface-hover',
}
const CHIP_NAME: Record<BState, string> = { down: 'text-fg', warn: 'text-fg', up: 'text-fg', unknown: 'text-fg-muted', empty: 'text-fg-muted' }
// Legenda kepala kartu: Normal = titik abu seperti isi gedung normal di peta (mockup), Peringatan/Kritis = warna status
const LEGEND_DOT = { up: 'neutral', warn: 'warning', down: 'error' } as const
// Callout perangkat (mockup 1440): hanya di kotak peta yang cukup lebar, paling banyak 4, terburuk dulu (urutan Perlu tindakan)
const MAX_CALLOUTS = 4
const CALLOUT_MIN_W = 480
type Callout = { id: string; bld: string; down: boolean; title: string; meta: string }
const sameBoxes = (a: ReadonlyMap<string, LabelBox>, b: ReadonlyMap<string, LabelBox>) =>
  a.size === b.size && [...b].every(([id, q]) => { const p = a.get(id); return !!p && p.x0 === q.x0 && p.y0 === q.y0 })
// "7/8 online" = merespons dari semua perangkat gedung; tanpa data pantau ditulis apa adanya
const chipCount = (b: Pick<BuildingStatus, 'total' | 'monitored' | 'down'>) =>
  !b.total ? 'Kosong' : !b.monitored ? 'Tanpa data' : `${num(b.monitored - b.down)}/${num(b.total)} online`
// Legenda memakai kosakata alarm (Kritis) seperti mockup; chip tetap memakai STATE_LABEL
const LEGEND_LABEL = { up: STATE_LABEL.up, warn: STATE_LABEL.warn, down: 'Kritis' } as const
// Nama gedung di peta: mati merah, peringatan oranye, lainnya teks utama (mockup)
const LABEL_NAME: Record<BState, string> = { down: 'text-status-danger', warn: 'text-status-warn', up: 'text-fg', unknown: 'text-fg', empty: 'text-fg-muted' }
const LINK = 'inline-flex items-center gap-1 rounded-badge text-body text-interactive no-underline hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive'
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
      <Skeleton width="100%" height="100%" radius={2} />
      <span className="sr-only">Memuat peta kampus…</span>
    </div>
  )
}

function BuildingChip({ b, onHover }: { b: BuildingStatus; onHover: (id: string | null) => void }) {
  const ref = useRef<HTMLAnchorElement>(null)
  useVelocityTilt(ref, { enabled: true, maxDeg: 3 })
  return (
    <a
      ref={ref}
      href={twinPath(b.id)}
      aria-label={`${b.name}: ${STATE_LABEL[b.state]}, ${countsText(b)}. Buka di digital twin`}
      onClick={(e) => onLinkClick(e, { transition: true })}
      onMouseEnter={() => onHover(b.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(b.id)}
      onBlur={() => onHover(null)}
      className={cn(
        'flex h-10 min-w-0 cursor-pointer items-center gap-2 rounded-inset border px-3 text-caption no-underline coarse:h-11',
        'transition-colors duration-fast ease-out ui-velocity-tilt ui-press focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive',
        CHIP[b.state],
      )}
    >
      <StatusDot variant={DOT[b.state]} label={STATE_LABEL[b.state]} />
      <span className={cn('min-w-0 truncate font-emphasis', CHIP_NAME[b.state])}>{b.name}</span>
      <span className="ms-auto shrink-0 whitespace-nowrap text-fg-muted tabular-nums slashed-zero">{chipCount(b)}</span>
    </a>
  )
}

export default function MapPanel({ className }: { className?: string }) {
  const data = useDataStore((s) => s.data)
  const dataError = useDataStore((s) => s.error)
  const ov = useOverview()
  const dark = useTheme((s) => s.dark)
  const pal = (dark ? MAP.dark : MAP.light)
  // WebGL (300-1000 ms di main thread) baru dibuat setelah gerak halaman; kotaknya (latar + data-vt-map) ada sejak awal
  const settled = useSettled(false)
  const mapRef = useRef<MapRef>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [hot, setHot] = useState<{ id: string; x: number; y: number; w: number } | null>(null)
  const [listHot, setListHot] = useState<string | null>(null)
  // Geser label (piksel) dari titik pusat gedung; gedung yang tidak ada di sini labelnya tidak digambar
  const [labelOffsets, setLabelOffsets] = useState<ReadonlyMap<string, [number, number]>>(new globalThis.Map())
  // Garis penunjuk callout (piksel kotak peta) untuk label yang ditaruh jauh dari gedungnya
  const [leaders, setLeaders] = useState<readonly (Leader & { id: string })[]>([])
  const [showEmpty, setShowEmpty] = useState(false)
  // Titik status di pojok kanan atas denah gedung bermasalah (piksel kotak peta), dan kotak callout perangkat yang sudah ditempatkan
  const [corners, setCorners] = useState<readonly { id: string; down: boolean; x: number; y: number }[]>([])
  const [calloutAt, setCalloutAt] = useState<ReadonlyMap<string, LabelBox>>(new globalThis.Map())
  const live = useLiveDevices()
  const liveAt = useLive((s) => s.at ?? 0)
  const graph = useMemo(() => (data ? buildGraph(data.devices, data.links) : null), [data])

  const byId = useMemo(() => new globalThis.Map((ov?.buildings ?? []).map((b) => [b.id, b])), [ov])
  // Daftar gedung: terburuk dulu (lalu isu terbanyak, lalu nama); gedung kosong (tanpa perangkat) dilipat di balik satu tombol
  // supaya daftar tidak memanjang jauh melewati panel samping. Gedung kosong tetap terlihat di peta dan bisa dibuka.
  const listed = useMemo(() => [...(ov?.buildings ?? [])].sort((a, b) => RANK[a.state] - RANK[b.state] || b.issues - a.issues || a.name.localeCompare(b.name, 'id')), [ov])
  const emptyCount = listed.filter((b) => b.state === 'empty').length
  const firstEmpty = listed.length - emptyCount
  // Callout perangkat: baris teratas Perlu perhatian yang gedungnya ada di peta; "SB · 4 AP terdampak · 38 mnt"
  const callouts = useMemo<Callout[]>(() => {
    if (!data || !ov) return []
    const dev = new globalThis.Map(data.devices.features.map((f) => [f.properties.id, f.properties]))
    const blds = new Set(data.buildings.map((b) => b.id))
    return ov.attention
      .filter((a) => blds.has(dev.get(a.id)?.building ?? ''))
      .slice(0, MAX_CALLOUTS)
      .map((a) => {
        const affected = a.level === 'down' && graph ? impactOf(graph, data.devices, [a.id]).affected : []
        const since = a.level === 'down' ? live[a.id]?.since : undefined
        return {
          id: a.id,
          bld: dev.get(a.id)?.building ?? '',
          down: a.level === 'down',
          title: `${a.name} ${a.detail.toLowerCase()}`,
          meta: [
            a.building,
            affected.length ? `${num(affected.length)} ${nounOf(affected.map((id) => dev.get(id)?.type))} terdampak` : null,
            since && liveAt ? ago(since, liveAt) : null,
          ].filter(Boolean).join(', '),
        }
      })
  }, [data, ov, graph, live, liveAt])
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
  // Basemap sama dengan Digital Twin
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
    // Titik pojok: titik denah paling kanan atas (x - y terbesar) pada gedung mati/peringatan
    const bIdx = new globalThis.Map(data.buildings.map((b, i) => [b.id, i]))
    const dots = data.buildings.flatMap((b, i) => {
      const st = byId.get(b.id)?.state
      if (st !== 'down' && st !== 'warn') return []
      const [x, y] = blds[i][0].reduce((m, p) => (p[0] - p[1] > m[0] - m[1] ? p : m))
      return [{ id: b.id, down: st === 'down', x: Math.round(x), y: Math.round(y) }]
    })
    setCorners((prev) => (JSON.stringify(prev) === JSON.stringify(dots) ? prev : dots))
    // Callout perangkat: setelah semua label gedung, ditempatkan seperti callout label (tidak menimpa gedung, label, atau garis lain)
    const placed = new globalThis.Map<string, LabelBox>()
    if (box.width >= CALLOUT_MIN_W) {
      for (const c of callouts) {
        const i = bIdx.get(c.bld)
        const el = boxRef.current?.querySelector(`[data-callout="${CSS.escape(c.id)}"]`)
        if (i === undefined || !el) continue
        const r = el.getBoundingClientRect()
        const spot = calloutSpot(blds, i, r.width, r.height, { w: box.width, h: box.height }, taken, lines)
        if (!spot) continue
        taken.push(spot.box)
        placed.set(c.id, spot.box)
        lines.push({ id: `callout:${c.id}`, from: spot.from, via: spot.via, to: spot.to })
      }
    }
    setCalloutAt((prev) => (sameBoxes(prev, placed) ? prev : placed))
    setLabelOffsets((prev) => (prev.size === next.size && [...next].every(([id, [x, y]]) => prev.get(id)?.[0] === x && prev.get(id)?.[1] === y) ? prev : next))
    const rnd = (p: [number, number]) => p.map(Math.round) as [number, number]
    const snapped = lines.map((l) => ({ id: l.id, from: rnd(l.from), via: l.via && rnd(l.via), to: rnd(l.to) }))
    setLeaders((prev) => (JSON.stringify(prev) === JSON.stringify(snapped) ? prev : snapped))
  }

  // Status atau callout berubah tanpa peta bergerak (poll alarm): tempatkan ulang setelah DOM label/callout baru dirender
  useEffect(() => {
    const id = requestAnimationFrame(() => placeLabels())
    return () => cancelAnimationFrame(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- placeLabels membaca ref dan state terbaru; pemicu = data status
  }, [callouts, byId])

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
      className={cn('grow', className)}
      flat
      title="Peta kampus"
      action={
        <>
          {!ov ? (
            <MapLegendSkeleton />
          ) : listed.length > 0 && (
            <ul aria-label="Legenda status gedung" className="hidden items-center gap-4 text-caption text-fg-muted tabular-nums @xl:flex">
              {legend.map(({ st, n }) => (
                <li key={st} className="flex items-center gap-2">
                  {/* Normal = abu muda seperti garis gedung normal di peta (mockup: border-emphasized), bukan abu status netral */}
                  {st === 'up'
                    ? <span role="img" aria-label={`${LEGEND_LABEL[st]}: ${num(n)} gedung`} className="inline-block size-2 shrink-0 rounded-full bg-line-strong" />
                    : <StatusDot variant={LEGEND_DOT[st]} label={`${LEGEND_LABEL[st]}: ${num(n)} gedung`} />}
                  <span aria-hidden="true">{LEGEND_LABEL[st]} {num(n)}</span>
                </li>
              ))}
            </ul>
          )}
          <span className="@xl:hidden">{twinLink}</span>
        </>
      }
      bodyClassName="px-6 pb-6 max-sm:px-0 max-sm:pb-0"
    >
      <div className="flex flex-col gap-4">
      {!data || !ov ? (
        // H1: kartu peta berakhir di pesan dengan Coba lagi bila server tidak menjawab dalam 10 detik, bukan kerangka tanpa akhir
        <DataState
          label="peta kampus"
          loading
          error={dataError}
          onRetry={retryData}
          skeleton={
            <>
              <MapSkeleton />
              <div aria-hidden="true" className="flex flex-col gap-2 max-sm:hidden">
                <CardListSkeleton count={4} />
                <span className="block h-ctl-sm w-44 overflow-hidden rounded-pill">
                  <Skeleton width="100%" height="100%" radius={0} />
                </span>
              </div>
            </>
          }
        />
      ) : !bounds ? (
        <EmptyState icon={<EmptyFigure name="Terrain" label="Terrain: belum ada gedung" />} isCompact title="Belum ada gedung" description="Tambahkan gedung di Digital twin untuk melihat status kesehatan tiap gedung di peta kampus." />
      ) : (
        <>
          <div
            ref={boxRef}
            role="img"
            aria-label="Peta kampus dengan status tiap gedung. Daftar gedung yang bisa dibuka ada di bawah peta."
            className={cn('relative w-full overflow-hidden rounded-panel bg-map-ground', MAP_H)}
            data-vt-map
          >
            {settled && <Map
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
                  {/* Label gedung (mockup): nama berwarna status, di bawahnya online/total (layar lebar). Nama panjang turun ke baris
                      kedua (maks 7em). Latar tipis agar terbaca di atas basemap; kotak = lebar teks */}
                  <span aria-hidden="true" className="text-caption block text-center" style={{ maxWidth: '7em' }}>
                    <span
                      data-bld-label={b.id}
                      className={cn('inline-flex flex-col items-center rounded-badge bg-canvas/85 px-1', !labelOffsets.has(b.id) && 'invisible')}
                    >
                      <span className={cn('font-emphasis', LABEL_NAME[byId.get(b.id)?.state ?? 'unknown'])}>{b.name.trim()}</span>
                      {(() => {
                        const st = byId.get(b.id)
                        return st && st.monitored > 0 ? <span className="text-caption text-fg-muted tabular-nums slashed-zero max-sm:hidden">{num(st.monitored - st.down)}/{num(st.total)}</span> : null
                      })()}
                    </span>
                  </span>
                </Marker>
              ))}
            </Map>}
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
            {/* Titik status di pojok denah gedung bermasalah (mockup): 8 px dengan cincin latar */}
            {corners.map((c) => (
              <span
                key={c.id}
                aria-hidden="true"
                className={cn('pointer-events-none absolute size-2 -translate-1/2 rounded-full ring-2 ring-canvas', c.down ? 'bg-status-danger' : 'bg-status-warn')}
                style={{ left: c.x, top: c.y }}
              />
            ))}
            {/* Callout perangkat: kotak surface r8 bergaris rambut, [titik] judul 13/500, meta 11. Belum ditempatkan = tak terlihat
                di pojok (tetap dirender agar ukurannya bisa diukur) */}
            {callouts.map((c) => {
              const q = calloutAt.get(c.id)
              return (
                <div
                  key={c.id}
                  data-callout={c.id}
                  aria-hidden="true"
                  className={cn('pointer-events-none absolute flex flex-col gap-1 whitespace-nowrap rounded-inset border border-line bg-surface px-3 py-2', !q && 'invisible')}
                  style={{ left: q?.x0 ?? 0, top: q?.y0 ?? 0 }}
                >
                  <span className="flex items-center gap-2 text-caption font-emphasis text-fg tabular-nums">
                    <span className={cn('size-2 shrink-0 rounded-full', c.down ? 'bg-status-danger' : 'bg-status-warn')} />
                    {c.title}
                  </span>
                  {c.meta && <span className="ms-4 text-caption text-fg-muted tabular-nums">{c.meta}</span>}
                </div>
              )
            })}
            {/* Penanda utara (mockup "U ↑"): teks kecil di pojok kanan atas, panah ikut putaran peta */}
            <span className="text-caption font-emphasis absolute top-3 right-3 flex items-center gap-1 rounded-badge bg-canvas/85 px-1 text-fg-muted">
              U<ArrowUp aria-hidden="true" className="size-3 shrink-0" style={{ transform: `rotate(${-bearing}deg)` }} />
            </span>
            {tip && hot && (
              <div
                aria-hidden="true"
                className="border border-line bg-surface shadow-popover text-caption rounded-panel pointer-events-none absolute z-10 flex max-w-60 flex-col gap-1 px-3 py-2"
                style={{ left: Math.max(8, Math.min(hot.x + 12, hot.w - 244)), top: Math.max(hot.y - 8, 8), transform: 'translateY(-100%)' }}
              >
                <span className="font-emphasis text-fg">{tip.name}</span>
                <span className="text-fg-muted">{STATE_LABEL[tip.state]}</span>
                <span className="text-fg-muted">{countsText(tip)}</span>
              </div>
            )}
          </div>

          {/* Grid chip gedung: 4 kolom bila kartu lebar (@2xl), 2 kolom di tablet. Terburuk dulu; gedung kosong dilipat di balik satu tombol.
              Ponsel (mockup 390): tanpa grid; jalan ke gedung = Buka twin di kepala kartu dan ketuk gedung di peta */}
          <div className="@container flex flex-col gap-2 max-sm:hidden">
            <ul id="daftar-gedung" aria-label="Daftar gedung" className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
              {(showEmpty ? listed : listed.slice(0, firstEmpty)).map((b, i) => (
                <li
                  key={b.id}
                  className={cn('min-w-0', i >= firstEmpty && 'enter')}
                  style={i >= firstEmpty ? enterDelay(Math.min(i - firstEmpty, 8)) : undefined}
                >
                  <BuildingChip b={b} onHover={setListHot} />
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
      </div>
    </DashCard>
  )
}
