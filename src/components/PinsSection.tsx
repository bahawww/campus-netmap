import { useMemo, useState } from 'react'
import { Check, MapPin } from '../icons'
import { canEdit, useMe } from '../collab'
import { useDataStore, type Data } from '../dataStore'
import { floorLabel } from '../dataUtil'
import { fmtAgo } from '../live'
import { filterPins, usePinUi, type SpatialPin } from '../pins'
import { useMapStore } from '../store'
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../styles/app.stylex'
import { kit } from '../styles/kit'
import { t, fw, u } from '../styles/ui'
import { Badge } from '@astryxdesign/core/Badge'
import PinEditForm from './PinEditForm'
import { Button } from '@astryxdesign/core/Button'

const NO_PINS: SpatialPin[] = []

const styles = stylex.create({
  root: { marginTop: '1rem', paddingTop: '0.75rem' },
  head: { marginBottom: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
  title: { display: 'flex', alignItems: 'center', gap: '0.375rem', color: c.muted },
  icon: { width: 14, height: 14, flexShrink: 0 },
  tools: { display: 'flex', alignItems: 'center', gap: '0.25rem' },
  toggle: {
    cursor: 'pointer',
    borderRadius: r.ctl,
    paddingInline: '0.375rem',
    paddingBlock: '0.125rem',
    color: { default: c.muted, ':hover': { default: c.muted, [bp.hover]: c.fg } },
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } },
  },
  placing: {
    marginBottom: '0.5rem',
    borderRadius: r.ctl,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'color-mix(in oklab, var(--color-warning) 40%, transparent)',
    backgroundColor: c.surfaceWarning,
    paddingInline: '0.625rem',
    paddingBlock: '0.375rem',
    color: c.warning,
  },
  // Bekas space-y-1 / space-y-1.5: margin bawah semua anak kecuali yang terakhir (':nth-last-child(1)', bukan ':last-child')
  gap1: { marginBlockEnd: { default: '0.25rem', ':nth-last-child(1)': 0 } },
  gap15: { marginBlockEnd: { default: '0.375rem', ':nth-last-child(1)': 0 } },
  card: { borderRadius: r.ctl },
  cardSel: { backgroundColor: c.surface, boxShadow: '0 0 0 1px var(--color-border)' },
  itemBtn: { display: 'block', width: '100%', textAlign: 'left' },
  line: { display: 'flex', alignItems: 'center', gap: '0.5rem' },
  dot: { width: 8, height: 8, flexShrink: 0, borderRadius: 9999, backgroundColor: c.warning },
  dotResolved: { backgroundColor: c.muted },
  name: { minWidth: 0, flex: 1 },
  nameResolved: { textDecorationLine: 'line-through', opacity: 0.7 },
  check: { width: 14, height: 14, flexShrink: 0, color: c.muted },
  sub: { marginLeft: '1rem', fontVariantNumeric: 'tabular-nums' },
  detail: { paddingInline: '0.625rem', paddingTop: '0.125rem', paddingBottom: '0.5rem' },
  note: { margin: 0, lineHeight: 1.375, overflowWrap: 'break-word', color: c.fg },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.375rem' },
})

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
    <section aria-label="Daftar pin isu" {...stylex.props(styles.root, u.ruleT)}>
      <div {...stylex.props(styles.head)}>
        <div {...stylex.props(styles.title, t.micro, fw.title)}>
          <MapPin aria-hidden="true" {...stylex.props(styles.icon)} />
          <span>Pin isu</span>
          {openCount > 0 && <Badge variant="warning" label={`${openCount} aktif`} />}
        </div>
        <div {...stylex.props(styles.tools)}>
          {totalScope > openCount && (
            <button
              type="button"
              {...stylex.props(styles.toggle, t.micro)}
              onClick={() => setShowResolved((v) => !v)}
            >
              {showResolved ? 'Aktif saja' : `Semua (${totalScope})`}
            </button>
          )}
        </div>
      </div>

      {placing && (
        <p {...stylex.props(styles.placing, t.micro)}>
          Klik lokasi di peta untuk menaruh pin isu baru.
        </p>
      )}

      {list.length === 0 ? (
        <p {...stylex.props(kit.hint)}>{showResolved ? 'Belum ada pin isu.' : 'Tidak ada isu aktif.'}</p>
      ) : (
        <div>
          {list.map((p) => {
            const sel = p.id === selectedPinId
            const resolved = p.status === 'resolved'
            return (
              <div key={p.id} {...stylex.props(styles.card, sel && styles.cardSel, styles.gap1)}>
                <button
                  type="button"
                  {...stylex.props(kit.item, sel ? kit.itemOn : kit.itemOff, styles.itemBtn)}
                  onClick={() => flyToPin(p)}
                >
                  <span {...stylex.props(styles.line, fw.title)}>
                    <span
                      aria-hidden="true"
                      {...stylex.props(styles.dot, resolved && styles.dotResolved)}
                    />
                    <span {...stylex.props(styles.name, u.truncate, resolved && styles.nameResolved)}>{p.title}</span>
                    {resolved && <Check aria-hidden="true" {...stylex.props(styles.check)} />}
                  </span>
                  <small {...stylex.props(kit.sub, u.truncate, styles.sub)}>
                    {floorLabel(data.buildings, p, true)} · {p.author || 'Anonim'} · {fmtAgo(p.createdAt)} lalu
                  </small>
                </button>
                {sel && (
                  <div {...stylex.props(styles.detail)}>
                    {editable && editingPinId === p.id ? (
                      <PinEditForm pin={p} onDone={() => setEditingPinId(null)} />
                    ) : (
                      <>
                        {p.note && <p {...stylex.props(t.micro, styles.note, styles.gap15)}>{p.note}</p>}
                        {editable && (
                          <div {...stylex.props(styles.actions, styles.gap15)}>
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
