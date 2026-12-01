// Panel "Digital twin jaringan kampus" di Ringkasan: MapView yang sama dengan /digital-twin dalam mode preview.
// Kontrol Fisik|Logis diletakkan di kepala kartu agar tidak pernah tumpang tindih dengan toolbar Topologi di mode Logis.
import { Suspense, lazy, useEffect, useState } from 'react'
import { MapProvider, useMap } from 'react-map-gl/maplibre'
import { Compass, Layers, Map as MapIcon, Minus, Plus } from '../icons'
import MapView from '../components/MapView'
import DeviceIcon from '../components/DeviceIcon'
import { Badge, ErrorState, IconButton, Segmented, Select, Skeleton, iconButtonCls } from '../components/ui'
import { useDataStore, type Data } from '../dataStore'
import { useEditor, view } from '../editorStore'
import { Card } from '../formwork/ui'
import { useMetrics } from '../metrics/client'
import { devicePath, navigate } from '../router'
import { useMapStore } from '../store'
import { cx } from '../ui'

const Topology = lazy(() => import('../components/Topology'))

const floatBox = 'glass rounded-ctl'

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
    <div role="group" aria-label="Kontrol zoom peta" className={cx(floatBox, 'flex flex-col divide-y divide-(--color-border) overflow-hidden')}>
      <IconButton
        label="Perbesar peta"
        variant="ghost"
        size="md"
        className="rounded-none border-0"
        icon={<Plus aria-hidden="true" className="size-4 shrink-0" />}
        onClick={() => netmap?.zoomIn()}
      />
      <IconButton
        label="Perkecil peta"
        variant="ghost"
        size="md"
        className="rounded-none border-0"
        icon={<Minus aria-hidden="true" className="size-4 shrink-0" />}
        onClick={() => netmap?.zoomOut()}
      />
      <IconButton
        label="Hadap utara"
        variant="ghost"
        size="md"
        className="rounded-none border-0"
        icon={<Compass aria-hidden="true" className="size-4 shrink-0" />}
        onClick={() => netmap?.resetNorthPitch()}
      />
    </div>
  )
}

function FloorPick({ data }: { data: Data }) {
  const buildingId = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  const b = data.buildings.find((x) => x.id === buildingId)
  return (
    <label className={cx(floatBox, 'flex h-8 items-center gap-1.5 pl-2.5')}>
      <Layers aria-hidden="true" className="size-4 shrink-0 text-(--color-muted)" />
      {b ? (
        <Select
          size="sm"
          aria-label="Pilih lantai"
          className="h-7 border-0 bg-transparent pr-2 pl-0 text-caption"
          value={String(level)}
          onChange={(e) => useMapStore.getState().setLevel(Number(e.target.value))}
        >
          {b.floors.map((f) => <option key={f.level} value={f.level}>{f.name.trim()}</option>)}
        </Select>
      ) : (
        <Select
          size="sm"
          aria-label="Pilih gedung"
          className="h-7 border-0 bg-transparent pr-2 pl-0 text-caption"
          value=""
          onChange={(e) => useMapStore.getState().setBuilding(e.target.value)}
        >
          <option value="" disabled>Pilih gedung</option>
          {data.buildings.map((x) => <option key={x.id} value={x.id}>{x.name.trim()}</option>)}
        </Select>
      )}
    </label>
  )
}

const LEGEND = [
  ['router', 'Router'],
  ['switch', 'Switch'],
  ['ap', 'Access point'],
  ['server', 'Server'],
] as const

const MODE_OPTS = [
  { value: 'fisik', label: 'Fisik' },
  { value: 'logis', label: 'Logis' },
] as const

export default function MapPanel({ className }: { className?: string }) {
  const data = useDataStore((s) => s.data)
  const dataError = useDataStore((s) => s.error)
  const loadData = useDataStore((s) => s.load)
  const [mode, setMode] = useState<'fisik' | 'logis'>('fisik')
  const dummy = useMetrics((s) => s.summary?.source === 'dummy')
  useEffect(() => { useEditor.getState().setEditing(false) }, []) // preview tidak pernah dalam mode edit

  const open = () => navigate(twinHref(), { transition: true })
  return (
    <Card variant="plain"
      className={className}
      title="Digital twin jaringan kampus"
      subtitle={mode === 'fisik' ? 'Denah fisik MapLibre, warna gedung mengikuti status live' : 'Topologi logis antar perangkat dari data kabel aktif'}
      meta={
        <div className="flex flex-wrap items-center gap-2">
          {data && (
            <span className="tabular-nums text-caption text-(--color-muted) max-sm:hidden">
              {data.devices.features.length} node, {data.links.length} link
            </span>
          )}
          <Segmented
            label="Tampilan peta"
            size="sm"
            value={mode}
            onChange={setMode}
            options={MODE_OPTS}
          />
          <a
            href={twinHref()}
            className={iconButtonCls({ variant: 'secondary', size: 'md' })}
            aria-label="Buka peta penuh"
            title="Buka peta penuh"
            onClick={(e) => {
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return
              e.preventDefault()
              open()
            }}
          >
            <MapIcon aria-hidden="true" className="size-4" />
          </a>
        </div>
      }
      footer={
        <>
          <span>{mode === 'fisik' ? 'Klik node untuk detail, Ctrl/Cmd + gulir untuk zoom' : 'Klik node untuk info, klik ganda untuk buka di peta'}</span>
          {dummy && <Badge tone="neutral" size="sm">Data contoh</Badge>}
        </>
      }
    >
      <div
        className="relative min-h-[480px] flex-1 overflow-hidden rounded-chip border border-(--color-border) bg-(--color-surface) max-sm:min-h-[340px]"
        style={{ viewTransitionName: 'netmap-map' }}
      >
        {!data && dataError ? (
          <div className="flex h-full min-h-[480px] items-center justify-center p-4 max-sm:min-h-[340px]">
            <ErrorState className="w-full max-w-md" title="Gagal memuat peta jaringan" description={dataError} onRetry={() => void loadData()} />
          </div>
        ) : !data ? (
          <div role="status" aria-label="Memuat peta jaringan" className="h-full min-h-[480px] max-sm:min-h-[340px]">
            <Skeleton className="h-full w-full rounded-chip" />
            <span className="sr-only">Memuat peta jaringan…</span>
          </div>
        ) : (
          <MapProvider>
            <MapView {...data} preview onDeviceDetail={(id) => navigate(devicePath(id))} />
            {mode === 'logis' && (
              <Suspense
                fallback={
                  <div role="status" aria-label="Memuat topologi logis" className="absolute inset-0 z-5 bg-(--color-surface) p-4">
                    <Skeleton className="h-full w-full rounded-chip" />
                    <span className="sr-only">Memuat topologi logis…</span>
                  </div>
                }
              >
                <Topology data={data} />
              </Suspense>
            )}
            {mode === 'fisik' && (
              <>
                <div className="absolute top-3 right-3 z-8 flex items-start gap-2">
                  <span className="max-sm:hidden"><FloorPick data={data} /></span>
                  <Zoom />
                </div>
                <ul
                  aria-label="Legenda peta"
                  className={cx(floatBox, 'absolute bottom-3 left-3 z-2 flex flex-col gap-1 p-2.5 text-caption text-(--color-fg) max-sm:hidden')}
                >
                  {LEGEND.map(([t, l]) => (
                    <li key={t} className="flex items-center gap-2">
                      <DeviceIcon type={t} label={false} />
                      <span>{l}</span>
                    </li>
                  ))}
                  <li className="flex items-center gap-2">
                    <span aria-hidden="true" className="inline-block size-2.5 rounded-full border-2 border-(--color-sig-down)" />
                    <span>Mati</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span aria-hidden="true" className="inline-block h-0.5 w-3 bg-(--color-sig-normal)" />
                    <span>Kabel</span>
                  </li>
                </ul>
              </>
            )}
          </MapProvider>
        )}
      </div>
    </Card>
  )
}
