import { useMemo, useState } from 'react'
import { Layer, Popup, Source } from 'react-map-gl/maplibre'
import { canEdit, useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { floorLabel } from '../dataUtil'
import { fmtAgo } from '../live'
import type { MapPalette } from '../mapPalette'
import { PIN_NOTE_MAX, PIN_TITLE_MAX, pinsToGeoJSON, usePinUi, type SpatialPin } from '../pins'
import type { Building } from '../types'
import { cx, input } from '../ui'
import PinEditForm from './PinEditForm'
import { Button } from './ui/Button'

const FLOOR_ZOOM = 17.5
const POPUP_CLS = 'font-sans text-caption text-(--color-fg) [&_.maplibregl-popup-close-button]:size-6 [&_.maplibregl-popup-close-button]:rounded-ctl [&_.maplibregl-popup-close-button]:text-base [&_.maplibregl-popup-close-button]:text-(--color-muted) [&_.maplibregl-popup-content]:px-3 [&_.maplibregl-popup-content]:py-2.5'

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
          <form onSubmit={submitDraft} className="space-y-2 pr-4">
            <div className="text-caption font-title text-(--color-fg)">Pin isu baru</div>
            <div className="text-micro text-(--color-muted)">{floorLabel(buildings, draftPin, true)}{draftPin.view && draftPin.view.pitch > 5 ? ' · Sudut 3D tersimpan' : ''}</div>
            <input
              type="text"
              className={cx(input, 'py-1 text-caption')}
              placeholder="Judul isu (wajib)…"
              aria-label="Judul pin isu"
              maxLength={PIN_TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
            <textarea
              className={cx(input, 'resize-none py-1 text-caption')}
              rows={2}
              placeholder="Catatan tambahan (opsional)…"
              aria-label="Catatan pin isu"
              maxLength={PIN_NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="flex items-center gap-1.5 pt-0.5">
              <Button type="submit" variant="primary" size="sm" disabled={!title.trim()}>Simpan</Button>
              <Button type="button" variant="secondary" size="sm" onClick={() => { setDraftPin(null); setTitle(''); setNote('') }}>Batal</Button>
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
          <div className="space-y-1.5 pr-4">
            {editable && editingPinId === selectedPin.id ? (
              <PinEditForm pin={selectedPin} onDone={() => setEditingPinId(null)} />
            ) : (
              <>
                <div className="flex items-center gap-1.5">
                  <span aria-hidden="true" className={cx('size-2 shrink-0 rounded-full', selectedPin.status === 'resolved' ? 'bg-(--color-muted)' : 'bg-(--color-warning)')} />
                  <b className="min-w-0 truncate text-caption font-title text-(--color-fg)">{selectedPin.title}</b>
                </div>
                {selectedPin.note && <p className="m-0 text-micro leading-snug break-words text-(--color-fg)">{selectedPin.note}</p>}
                <div className="text-micro text-(--color-muted) tabular-nums">
                  {selectedPin.status === 'resolved' ? 'Selesai' : 'Aktif'} · {selectedPin.author || 'Anonim'} · {fmtAgo(selectedPin.createdAt)} lalu
                </div>
                {editable && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setEditingPinId(selectedPin.id)}
                    >
                      Ubah
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => useDataStore.getState().resolvePin(selectedPin.id, selectedPin.status !== 'resolved')}
                    >
                      {selectedPin.status === 'resolved' ? 'Buka lagi' : 'Selesai'}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-(--color-error)"
                      onClick={() => { useDataStore.getState().removePin(selectedPin.id); selectPin(null) }}
                    >
                      Hapus
                    </Button>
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
