import { useMemo, useState } from 'react'
import { Layer, Popup, Source } from 'react-map-gl/maplibre'
import { canEdit, useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { floorLabel } from '../dataUtil'
import { fmtAgo } from '../live'
import type { MapPalette } from '../mapPalette'
import { PIN_NOTE_MAX, PIN_TITLE_MAX, pinsToGeoJSON, usePinUi, type SpatialPin } from '../pins'
import type { Building } from '../types'
import * as stylex from '@stylexjs/stylex'
import { c } from '../styles/app.stylex'
import { kit } from '../styles/kit'
import { t, fw, u } from '../styles/ui'
import PinEditForm from './PinEditForm'
import { Button } from '@astryxdesign/core/Button'

const FLOOR_ZOOM = 17.5
// Kelas CSS global (formwork/tokens.css): font, warna, dan tombol tutup popup maplibre
const POPUP_CLS = 'nm-popup'

const styles = stylex.create({
  // Bekas space-y-*: margin bawah semua anak kecuali yang terakhir (':nth-last-child(1)', bukan ':last-child')
  gap2: { marginBlockEnd: { default: '0.5rem', ':nth-last-child(1)': 0 } },
  gap15: { marginBlockEnd: { default: '0.375rem', ':nth-last-child(1)': 0 } },
  form: { paddingRight: '1rem' },
  field: { paddingBlock: '0.25rem' },
  area: { resize: 'none' },
  muted: { color: c.muted },
  fg: { color: c.fg },
  actions: { display: 'flex', alignItems: 'center', gap: '0.375rem', paddingTop: '0.125rem' },
  line: { display: 'flex', alignItems: 'center', gap: '0.375rem' },
  dot: { width: 8, height: 8, flexShrink: 0, borderRadius: 'calc(infinity * 1px)', backgroundColor: c.warning },
  dotResolved: { backgroundColor: c.muted },
  name: { minWidth: 0 },
  note: { margin: 0, lineHeight: 1.375, overflowWrap: 'break-word' },
  num: { fontVariantNumeric: 'tabular-nums' },
  rowActions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.375rem', paddingTop: '0.25rem' },
})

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
          <form onSubmit={submitDraft} {...stylex.props(styles.form)}>
            <div {...stylex.props(t.caption, fw.title, styles.fg, styles.gap2)}>Pin isu baru</div>
            <div {...stylex.props(t.micro, styles.muted, styles.gap2)}>{floorLabel(buildings, draftPin, true)}{draftPin.view && draftPin.view.pitch > 5 ? ' · Sudut 3D tersimpan' : ''}</div>
            <input
              type="text"
              {...stylex.props(kit.field, kit.input, styles.field, t.caption, styles.gap2)}
              placeholder="Judul isu (wajib)…"
              aria-label="Judul pin isu"
              maxLength={PIN_TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
            <textarea
              {...stylex.props(kit.field, kit.input, styles.field, t.caption, styles.area, styles.gap2)}
              rows={2}
              placeholder="Catatan tambahan (opsional)…"
              aria-label="Catatan pin isu"
              maxLength={PIN_NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div {...stylex.props(styles.actions, styles.gap2)}>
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
          <div {...stylex.props(styles.form)}>
            {editable && editingPinId === selectedPin.id ? (
              <PinEditForm pin={selectedPin} onDone={() => setEditingPinId(null)} />
            ) : (
              <>
                <div {...stylex.props(styles.line, styles.gap15)}>
                  <span aria-hidden="true" {...stylex.props(styles.dot, selectedPin.status === 'resolved' && styles.dotResolved)} />
                  <b {...stylex.props(styles.name, u.truncate, t.caption, fw.title, styles.fg)}>{selectedPin.title}</b>
                </div>
                {selectedPin.note && <p {...stylex.props(t.micro, styles.note, styles.fg, styles.gap15)}>{selectedPin.note}</p>}
                <div {...stylex.props(t.micro, styles.muted, styles.num, styles.gap15)}>
                  {selectedPin.status === 'resolved' ? 'Selesai' : 'Aktif'} · {selectedPin.author || 'Anonim'} · {fmtAgo(selectedPin.createdAt)} lalu
                </div>
                {editable && (
                  <div {...stylex.props(styles.rowActions, styles.gap15)}>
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
