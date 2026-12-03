import { useMemo, useState } from 'react'
import { Check, MapPin, Plus } from '../icons'
import { canEdit, useMe } from '../collab'
import { useDataStore, type Data } from '../dataStore'
import { floorLabel } from '../dataUtil'
import { fmtAgo } from '../live'
import { filterPins, usePinUi, type SpatialPin } from '../pins'
import { useMapStore } from '../store'
import { cx, hint, item, sub } from '../ui'
import { Badge } from './ui/Badge'
import PinEditForm from './PinEditForm'
import { Button } from './ui/Button'

const NO_PINS: SpatialPin[] = []

// Daftar pin isu spasial di panel samping: klik = terbang ke posisi + pulihkan sudut 3D.
export default function PinsSection({ data }: { data: Data }) {
  const pins = data.pins ?? NO_PINS
  const buildingId = useMapStore((s) => s.buildingId)
  const role = useMe((s) => s.role)
  const editable = canEdit(role)
  const placing = usePinUi((s) => s.placing)
  const selectedPinId = usePinUi((s) => s.selectedPinId)
  const togglePlacing = usePinUi((s) => s.togglePlacing)
  const flyToPin = usePinUi((s) => s.flyToPin)
  const selectPin = usePinUi((s) => s.selectPin)
  const [showResolved, setShowResolved] = useState(false)
  const [editingPinId, setEditingPinId] = useState<string | null>(null)

  const openCount = useMemo(() => pins.filter((p) => p.status === 'open' && (!buildingId || p.building === buildingId)).length, [pins, buildingId])
  const totalScope = useMemo(() => pins.filter((p) => !buildingId || p.building === buildingId).length, [pins, buildingId])
  const list = useMemo(
    () => filterPins(pins, { status: showResolved ? 'all' : 'open', building: buildingId || undefined }),
    [pins, showResolved, buildingId],
  )

  return (
    <section aria-label="Daftar pin isu" className="mt-4 border-t border-(--color-border) pt-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-micro font-title text-(--color-muted)">
          <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
          <span>Pin isu</span>
          {openCount > 0 && <Badge size="sm" tone="warning">{openCount} aktif</Badge>}
        </div>
        <div className="flex items-center gap-1">
          {totalScope > openCount && (
            <button
              type="button"
              className="cursor-pointer rounded-ctl px-1.5 py-0.5 text-micro text-(--color-muted) hover:bg-(--color-surface) hover:text-(--color-fg)"
              onClick={() => setShowResolved((v) => !v)}
            >
              {showResolved ? 'Aktif saja' : `Semua (${totalScope})`}
            </button>
          )}
          {editable && (
            <button
              type="button"
              aria-pressed={placing}
              className={cx(
                'inline-flex cursor-pointer items-center gap-1 rounded-ctl border px-2 py-0.5 text-micro font-title transition-colors duration-(--motion-dur-fast)',
                placing
                  ? 'border-(--color-warning) bg-(--color-surface-warning) text-(--color-warning)'
                  : 'border-(--color-border) bg-(--color-bg) text-(--color-fg) hover:bg-(--color-surface)',
              )}
              onClick={togglePlacing}
            >
              <Plus aria-hidden="true" className="size-3 shrink-0" />
              <span>{placing ? 'Batal' : 'Pin'}</span>
            </button>
          )}
        </div>
      </div>

      {placing && (
        <p className="mb-2 rounded-ctl border border-(--color-warning)/40 bg-(--color-surface-warning) px-2.5 py-1.5 text-micro text-(--color-warning)">
          Klik lokasi di peta untuk menaruh pin isu baru.
        </p>
      )}

      {list.length === 0 ? (
        <p className={hint}>{showResolved ? 'Belum ada pin isu.' : 'Tidak ada isu aktif.'}</p>
      ) : (
        <div className="space-y-1">
          {list.map((p) => {
            const sel = p.id === selectedPinId
            const resolved = p.status === 'resolved'
            return (
              <div key={p.id} className={cx('rounded-ctl', sel && 'bg-(--color-surface) ring-1 ring-(--color-border)')}>
                <button
                  type="button"
                  className={cx(item(sel), 'block w-full text-left')}
                  onClick={() => flyToPin(p)}
                >
                  <span className="flex items-center gap-2 font-title">
                    <span
                      aria-hidden="true"
                      className={cx('size-2 shrink-0 rounded-full', resolved ? 'bg-(--color-muted)' : 'bg-(--color-warning)')}
                    />
                    <span className={cx('min-w-0 flex-1 truncate', resolved && 'line-through opacity-70')}>{p.title}</span>
                    {resolved && <Check aria-hidden="true" className="size-3.5 shrink-0 text-(--color-muted)" />}
                  </span>
                  <small className={cx(sub, 'ml-4 truncate tabular-nums')}>
                    {floorLabel(data.buildings, p, true)} · {p.author || 'Anonim'} · {fmtAgo(p.createdAt)} lalu
                  </small>
                </button>
                {sel && (
                  <div className="space-y-1.5 px-2.5 pt-0.5 pb-2">
                    {editable && editingPinId === p.id ? (
                      <PinEditForm pin={p} onDone={() => setEditingPinId(null)} />
                    ) : (
                      <>
                        {p.note && <p className="m-0 text-micro leading-snug break-words text-(--color-fg)">{p.note}</p>}
                        {editable && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => setEditingPinId(p.id)}
                            >
                              Ubah
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => useDataStore.getState().resolvePin(p.id, !resolved)}
                            >
                              {resolved ? 'Buka lagi' : 'Tandai selesai'}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="text-(--color-error)"
                              onClick={() => { useDataStore.getState().removePin(p.id); selectPin(null) }}
                            >
                              Hapus
                            </Button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
