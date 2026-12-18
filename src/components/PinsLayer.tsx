import { useMemo, useState } from 'react'
import { Layer, Popup, Source } from 'react-map-gl/maplibre'
import { canEdit, useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { floorLabel } from '../dataUtil'
import { fmtAgo } from '../live'
import type { MapPalette } from '../mapPalette'
import { PIN_NOTE_MAX, PIN_TITLE_MAX, pinsToGeoJSON, usePinUi, type SpatialPin } from '../pins'
import type { Building } from '../types'
import PinEditForm from './PinEditForm'
import { Button } from '../ui'
import { cn } from '../ui/cn'

const FLOOR_ZOOM = 17.5
// Kelas CSS global (formwork/tokens.css): font, warna, dan tombol tutup popup maplibre
const POPUP_CLS = 'nm-popup'

interface PinsLayerProps {
  pins: SpatialPin[]
  buildings: Building[]
  show3d: boolean
  showLabels: boolean
  pal: MapPalette
  onFloor: (p: { building: string; level: number }) => boolean
}

export default function PinsLayer({ pins, buildings, show3d, showLabels, pal, onFloor }: PinsLayerProps) {
  const showPins = usePinUi((s) => s.showPins)
  const selectedPinId = usePinUi((s) => s.selectedPinId)
  const draftPin = usePinUi((s) => s.draftPin)
  const selectPin = usePinUi((s) => s.selectPin)
  const setDraftPin = usePinUi((s) => s.setDraftPin)
  const setPlacing = usePinUi((s) => s.setPlacing)
  const role = useMe((s) => s.role)
  const editable = canEdit(role)

  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [editingPinId, setEditingPinId] = useState<string | null>(null)

  const pinsData = useMemo(() => pinsToGeoJSON(pins, (p) => onFloor(p)), [pins, onFloor])
  const selectedPin = useMemo(() => (selectedPinId ? pins.find((p) => p.id === selectedPinId) : undefined), [pins, selectedPinId])

  const vis2d = !show3d && showPins ? 'visible' : 'none'

  const submitDraft = (e: React.FormEvent) => {
    e.preventDefault()
    if (!draftPin || !title.trim()) return
    const id = useDataStore.getState().addPin({
      building: draftPin.building,
      level: draftPin.level,
      pt: draftPin.pt,
      title: title.trim(),
      note: note.trim(),
      view: draftPin.view,
    })
    setTitle('')
    setNote('')
    setDraftPin(null)
    setPlacing(false)
    if (id) selectPin(id)
  }

  return (
    <>
      <Source id="pins" type="geojson" data={pinsData}>
        <Layer id="pins-hit" type="circle" minzoom={FLOOR_ZOOM} layout={{ visibility: vis2d }} paint={{ 'circle-radius': 16, 'circle-opacity': 0 }} />
        <Layer
          id="pins-sel"
          type="circle"
          minzoom={FLOOR_ZOOM}
          layout={{ visibility: vis2d }}
          filter={['==', ['get', 'id'], selectedPinId ?? '']}
          paint={{ 'circle-radius': 13, 'circle-opacity': 0, 'circle-stroke-width': 2.5, 'circle-stroke-color': pal.sig.select }}
        />
        <Layer
          id="pins-ring"
          type="circle"
          minzoom={FLOOR_ZOOM}
          layout={{ visibility: vis2d }}
          paint={{
            'circle-radius': 7.5,
            'circle-color': ['case', ['==', ['get', 'status'], 'resolved'], pal.sig.unknown, pal.sig.warn],
            'circle-opacity': ['case', ['==', ['get', 'status'], 'resolved'], 0.7, 1],
            'circle-stroke-width': 2,
            'circle-stroke-color': pal.surface.bg,
          }}
        />
        <Layer
          id="pins-dot"
          type="circle"
          minzoom={FLOOR_ZOOM}
          layout={{ visibility: vis2d }}
          paint={{ 'circle-radius': 2.5, 'circle-color': pal.surface.bg }}
        />
        <Layer
          id="pins-label"
          type="symbol"
          minzoom={18.5}
          layout={{
            'text-field': ['get', 'title'],
            'text-size': 10,
            'text-offset': [0, -1.4],
            'text-font': ['PlusJakartaSans-Bold'],
            visibility: !show3d && showPins && showLabels ? 'visible' : 'none',
          }}
          paint={{ 'text-color': pal.surface.fg, 'text-halo-color': pal.room.halo, 'text-halo-width': 1.5 }}
        />
      </Source>

      {draftPin && (
        <Popup
          longitude={draftPin.pt[0]}
          latitude={draftPin.pt[1]}
          onClose={() => { setDraftPin(null); setTitle(''); setNote('') }}
          closeOnClick={false}
          focusAfterOpen={false}
          maxWidth="260px"
          className={POPUP_CLS}
        >
          <form onSubmit={submitDraft} className="pr-4">
            <div className="text-caption font-title text-fg mb-2 last:mb-0">Pin isu baru</div>
            <div className="text-micro text-muted mb-2 last:mb-0">{floorLabel(buildings, draftPin, true)}{draftPin.view && draftPin.view.pitch > 5 ? ' · Sudut 3D tersimpan' : ''}</div>
            <input
              type="text"
              className="min-w-0 w-full rounded-pill border border-border-strong bg-bg text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:border-border disabled:bg-surface disabled:text-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-error aria-invalid:bg-surface-error/30 placeholder:text-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-error coarse:min-h-11 h-ctl px-3 py-1 text-caption mb-2 last:mb-0"
              placeholder="Judul isu (wajib)…"
              aria-label="Judul pin isu"
              maxLength={PIN_TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
            <textarea
              className="min-w-0 w-full rounded-pill border border-border-strong bg-bg text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:border-border disabled:bg-surface disabled:text-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-error aria-invalid:bg-surface-error/30 placeholder:text-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-error coarse:min-h-11 h-ctl px-3 py-1 text-caption resize-none mb-2 last:mb-0"
              rows={2}
              placeholder="Catatan tambahan (opsional)…"
              aria-label="Catatan pin isu"
              maxLength={PIN_NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="mb-2 last:mb-0 flex items-center gap-2" style={{ paddingTop: 2 }}>
              <Button label="Simpan" type="submit" variant="primary" size="sm" isDisabled={!title.trim()} />
              <Button label="Batal" type="button" variant="secondary" size="sm" onClick={() => { setDraftPin(null); setTitle(''); setNote('') }} />
            </div>
          </form>
        </Popup>
      )}

      {selectedPin && !draftPin && !show3d && onFloor(selectedPin) && (
        <Popup
          longitude={selectedPin.pt[0]}
          latitude={selectedPin.pt[1]}
          onClose={() => selectPin(null)}
          closeOnClick={false}
          focusAfterOpen={false}
          maxWidth="250px"
          className={POPUP_CLS}
        >
          <div className="pr-4">
            {editable && editingPinId === selectedPin.id ? (
              <PinEditForm pin={selectedPin} onDone={() => setEditingPinId(null)} />
            ) : (
              <>
                <div className="flex items-center gap-2 mb-2 last:mb-0">
                  <span aria-hidden="true" className={cn('w-2 h-2 shrink-0 rounded-pill', !(selectedPin.status === 'resolved') && 'bg-warning', selectedPin.status === 'resolved' && 'bg-muted')} />
                  <b className="min-w-0 truncate text-caption font-title text-fg">{selectedPin.title}</b>
                </div>
                {selectedPin.note && <p className="text-micro m-0 break-words text-fg mb-2 last:mb-0" style={{ lineHeight: 1.375 }}>{selectedPin.note}</p>}
                <div className="text-micro text-muted tabular-nums mb-2 last:mb-0">
                  {selectedPin.status === 'resolved' ? 'Selesai' : 'Aktif'} · {selectedPin.author || 'Anonim'} · {fmtAgo(selectedPin.createdAt)} lalu
                </div>
                {editable && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 mb-2 last:mb-0">
                    <Button label="Ubah" type="button" variant="secondary" size="sm" onClick={() => setEditingPinId(selectedPin.id)} />
                    <Button label={selectedPin.status === 'resolved' ? 'Buka lagi' : 'Selesai'} type="button" variant="secondary" size="sm" onClick={() => useDataStore.getState().resolvePin(selectedPin.id, selectedPin.status !== 'resolved')} />
                    <Button label="Hapus" type="button" variant="destructive" size="sm" onClick={() => { useDataStore.getState().removePin(selectedPin.id); selectPin(null) }} />
                  </div>
                )}
              </>
            )}
          </div>
        </Popup>
      )}
    </>
  )
}
