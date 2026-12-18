import { useMemo, useState } from 'react'
import { Check, MapPin } from '../icons'
import { canEdit, useMe } from '../collab'
import { useDataStore, type Data } from '../dataStore'
import { floorLabel } from '../dataUtil'
import { fmtAgo } from '../live'
import { filterPins, usePinUi, type SpatialPin } from '../pins'
import { useMapStore } from '../store'
import { Badge, Button } from '../ui'
import PinEditForm from './PinEditForm'
import { cn } from '../ui/cn'

const NO_PINS: SpatialPin[] = []

// Daftar pin isu spasial di panel samping: klik = terbang ke posisi + pulihkan sudut 3D.
export default function PinsSection({ data }: { data: Data }) {
  const pins = data.pins ?? NO_PINS
  const buildingId = useMapStore((s) => s.buildingId)
  const role = useMe((s) => s.role)
  const editable = canEdit(role)
  const placing = usePinUi((s) => s.placing)
  const selectedPinId = usePinUi((s) => s.selectedPinId)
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
    <section aria-label="Daftar pin isu" className="mt-4 pt-3 rule-t">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-muted text-micro font-title">
          <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span>Pin isu</span>
          {openCount > 0 && <Badge variant="warning" label={`${openCount} aktif`} />}
        </div>
        <div className="flex items-center gap-1">
          {totalScope > openCount && (
            <Button label={showResolved ? 'Aktif saja' : `Semua (${totalScope})`} type="button" variant="ghost" size="sm" onClick={() => setShowResolved((v) => !v)} />
          )}
        </div>
      </div>

      {placing && (
        <p className="mb-2 rounded-ctl border border-warning/40 bg-surface-warning px-3 py-2 text-warning text-micro">
          Klik lokasi di peta untuk menaruh pin isu baru.
        </p>
      )}

      {list.length === 0 ? (
        <p className="text-caption leading-relaxed text-muted">{showResolved ? 'Belum ada pin isu.' : 'Tidak ada isu aktif.'}</p>
      ) : (
        <div>
          {list.map((p) => {
            const sel = p.id === selectedPinId
            const resolved = p.status === 'resolved'
            return (
              <div key={p.id} className={cn('rounded-ctl mb-1 last:mb-0', sel && 'bg-surface ring-1 ring-border')}>
                <button
                  type="button"
                  className={cn('text-body cursor-pointer rounded-ctl px-3 py-2 transition-colors duration-fast ease-out block w-full text-left', sel ? 'bg-surface-accent text-accent ring-1 ring-accent/30' : 'text-fg hover:bg-surface')}
                  onClick={() => flyToPin(p)}
                >
                  <span className="flex items-center gap-2 font-title">
                    <span
                      aria-hidden="true"
                      className={cn('w-2 h-2 shrink-0 rounded-pill', !resolved && 'bg-warning', resolved && 'bg-muted')}
                    />
                    <span className={cn('min-w-0 flex-1 truncate', resolved && 'line-through opacity-70')}>{p.title}</span>
                    {resolved && <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted" />}
                  </span>
                  <small className="block truncate ml-4 tabular-nums text-caption text-muted" style={{ marginTop: 2 }}>
                    {floorLabel(data.buildings, p, true)} · {p.author || 'Anonim'} · {fmtAgo(p.createdAt)} lalu
                  </small>
                </button>
                {sel && (
                  <div className="p-0.5 px-3 pb-2">
                    {editable && editingPinId === p.id ? (
                      <PinEditForm pin={p} onDone={() => setEditingPinId(null)} />
                    ) : (
                      <>
                        {p.note && <p className="text-micro m-0 break-words text-fg mb-2 last:mb-0" style={{ lineHeight: 1.375 }}>{p.note}</p>}
                        {editable && (
                          <div className="flex flex-wrap items-center gap-2 mb-2 last:mb-0">
                            <Button label="Ubah" type="button" variant="secondary" size="sm" onClick={() => setEditingPinId(p.id)} />
                            <Button label={resolved ? 'Buka lagi' : 'Tandai selesai'} type="button" variant="secondary" size="sm" onClick={() => useDataStore.getState().resolvePin(p.id, !resolved)} />
                            <Button label="Hapus" type="button" variant="destructive" size="sm" onClick={() => { useDataStore.getState().removePin(p.id); selectPin(null) }} />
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
