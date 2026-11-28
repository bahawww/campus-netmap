// Panel "Digital twin jaringan kampus" di Ringkasan (Figma 12:189): MapView yang sama dengan /digital-twin dalam mode preview.
// Tombol pojok kanan atas (12:192) membuka peta penuh di posisi, lantai, dan node yang sama.
import { Suspense, lazy, useEffect, useState } from 'react'
import { MapProvider, useMap } from 'react-map-gl/maplibre'
import { Compass, Layers, Map as MapIcon, Minus, Plus } from 'lucide-react'
import MapView from '../components/MapView'
import { useDataStore, type Data } from '../dataStore'
import { useEditor, view } from '../editorStore'
import { useMapStore } from '../store'
import { useMetrics } from '../metrics/client'
import { devicePath, navigate } from '../router'
import { cx } from '../ui'
import DeviceIcon from '../components/DeviceIcon'
import { Card, Segmented } from '../formwork/ui'
import { iconBtn } from '../formwork/styles'

const Topology = lazy(() => import('../components/Topology'))

const ctl = 'flex size-8 cursor-pointer items-center justify-center text-(--color-fg) transition-colors duration-(--motion-dur-fast) hover:bg-(--color-surface) pointer-coarse:size-11'
const floatBox = 'rounded-ctl border border-(--color-border) bg-(--color-bg) shadow-sm'

// URL peta penuh dari keadaan sekarang: gedung, lantai, perangkat terpilih, dan kamera terakhir
function twinHref() {
  const s = useMapStore.getState()
  const q = new URLSearchParams()
  if (s.buildingId) { q.set('b', s.buildingId); q.set('floor', String(s.level)) }
  if (s.selectedId) q.set('node', s.selectedId)
  if (view.zoom) { q.set('lat', view.center[1].toFixed(6)); q.set('lng', view.center[0].toFixed(6)); q.set('z', view.zoom.toFixed(2)) }
  const str = q.toString()
  return `/digital-twin${str ? `?${str}` : ''}`
}

function Zoom() {
  const { netmap } = useMap()
  return (
    <div className={cx(floatBox, 'flex flex-col divide-y divide-(--color-border) overflow-hidden')}>
      <button type="button" className={ctl} aria-label="Perbesar" onClick={() => netmap?.zoomIn()}><Plus aria-hidden className="size-4" /></button>
      <button type="button" className={ctl} aria-label="Perkecil" onClick={() => netmap?.zoomOut()}><Minus aria-hidden className="size-4" /></button>
      <button type="button" className={ctl} aria-label="Hadap utara" onClick={() => netmap?.resetNorthPitch()}><Compass aria-hidden className="size-4" /></button>
    </div>
  )
}

function FloorPick({ data }: { data: Data }) {
  const buildingId = useMapStore((s) => s.buildingId), level = useMapStore((s) => s.level)
  const b = data.buildings.find((x) => x.id === buildingId)
  const sel = 'h-8 cursor-pointer appearance-none bg-transparent pr-2 pl-0 text-caption text-(--color-fg) outline-none'
  return (
    <label className={cx(floatBox, 'flex h-8 items-center gap-1.5 pl-2.5')}>
      <Layers aria-hidden className="size-3.5 text-(--color-muted)" />
      {b ? (
        <select aria-label="Lantai" className={sel} value={level} onChange={(e) => useMapStore.getState().setLevel(Number(e.target.value))}>
          {b.floors.map((f) => <option key={f.level} value={f.level}>{f.name.trim()}</option>)}
        </select>
      ) : (
        <select aria-label="Gedung" className={sel} value="" onChange={(e) => useMapStore.getState().setBuilding(e.target.value)}>
          <option value="" disabled>Pilih gedung</option>
          {data.buildings.map((x) => <option key={x.id} value={x.id}>{x.name.trim()}</option>)}
        </select>
      )}
    </label>
  )
}

const LEGEND = [['router', 'Router'], ['switch', 'Switch'], ['ap', 'Access point'], ['server', 'Server']] as const

export default function MapPanel({ className }: { className?: string }) {
  const data = useDataStore((s) => s.data)
  const [mode, setMode] = useState<'fisik' | 'logis'>('fisik')
  const dummy = useMetrics((s) => s.summary?.source === 'dummy')
  useEffect(() => { useEditor.getState().setEditing(false) }, []) // preview tidak pernah dalam mode edit

  const open = () => navigate(twinHref(), { transition: true })
  return (
    <Card
      className={className}
      title="Digital twin jaringan kampus"
      subtitle="Topologi fisik di atas peta MapLibre, warna gedung mengikuti status live"
      meta={<>
        {data && <span className="tabular-nums max-sm:hidden">{data.devices.features.length} node, {data.links.length} link</span>}
        <a href={twinHref()} className={iconBtn} aria-label="Buka peta penuh" title="Buka peta penuh" onClick={(e) => { if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open() }}><MapIcon aria-hidden className="size-4" /></a>
      </>}
      footer={<><span>Klik node untuk detail, Ctrl/⌘ + scroll untuk zoom</span>{dummy && <span>Metrik dummy untuk prototipe</span>}</>}
    >
      <div className="relative min-h-[510px] flex-1 overflow-hidden rounded-chip bg-(--color-surface) max-sm:min-h-[360px]" style={{ viewTransitionName: 'netmap-map' }}>
        {!data ? <div className="flex h-full items-center justify-center text-body text-(--color-muted)">Memuat peta</div> : (
          <MapProvider>
            <MapView {...data} preview onDeviceDetail={(id) => navigate(devicePath(id))} />
            {mode === 'logis' && <Suspense fallback={<div className="absolute inset-0 z-5 bg-(--color-surface)" />}><Topology data={data} /></Suspense>}
            <div className="absolute top-3 right-3 z-8 flex items-start gap-2">
              <span className="rounded-ctl border border-(--color-border) bg-(--color-bg) shadow-sm"><Segmented label="Tampilan peta" value={mode} onChange={setMode} options={[{ value: 'fisik', label: 'Fisik' }, { value: 'logis', label: 'Logis' }]} /></span>
              {mode === 'fisik' && <span className="max-sm:hidden"><FloorPick data={data} /></span>}
              {mode === 'fisik' && <Zoom />}
            </div>
            {mode === 'fisik' && (
              <ul aria-label="Legenda" className={cx(floatBox, 'absolute bottom-3 left-3 z-2 flex flex-col gap-1 p-2.5 text-caption text-(--color-fg) max-sm:hidden')}>
                {LEGEND.map(([t, l]) => <li key={t} className="flex items-center gap-2"><DeviceIcon type={t} label={false} />{l}</li>)}
                <li className="flex items-center gap-2"><span aria-hidden className="inline-block size-2.5 rounded-full border-2 border-(--color-error)" />Down</li>
                <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-0.5 w-3 bg-(--color-muted)" />Kabel</li>
              </ul>
            )}
          </MapProvider>
        )}
      </div>
    </Card>
  )
}
