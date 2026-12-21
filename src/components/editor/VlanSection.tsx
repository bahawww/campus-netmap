import { useState } from 'react'
import { Button, IconButton, Selector, TextInput } from '../../ui'
import { useDataStore } from '../../dataStore'
import { Pencil, Plus, Trash } from '../../icons'
import { resolveStoredColor } from '../../mapPalette'
import type { VlanDef } from '../../types'
import { ConfirmAction } from '../ConfirmAction'
import type { EditorCtx } from './ctx'
import { DEF } from './consts'
import { PropRow, Swatches } from './kit'
import { FLOOR_SWATCHES, swatchValue } from './props/logic'

interface Draft {
  vid: string
  name: string
  cidr: string
  gateway: string
  building: string
  color: string
}

const SWATCHES = FLOOR_SWATCHES(DEF.room)
const EMPTY: Draft = { vid: '', name: '', cidr: '', gateway: '', building: '', color: DEF.room }

const toDraft = (v: VlanDef): Draft => ({
  vid: String(v.vid),
  name: v.name,
  cidr: v.cidr ?? '',
  gateway: v.gateway ?? '',
  building: v.building ?? '',
  color: resolveStoredColor(v.color) ?? DEF.room,
})

function VlanForm({
  draft,
  setDraft,
  buildings,
  error,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  draft: Draft
  setDraft: (d: Draft) => void
  buildings: { id: string; name: string }[]
  error: string
  submitLabel: string
  onSubmit: () => void
  onCancel: () => void
}) {
  return (
    <form
      className="flex flex-col gap-2 rounded-card border border-line bg-surface-subtle p-2"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <PropRow label="VID">
        <TextInput
          label="VLAN ID"
          isLabelHidden
          size="sm"
          placeholder="10"
          value={draft.vid}
          onChange={(v) => setDraft({ ...draft, vid: v.replace(/\D+/g, '').slice(0, 4) })}
        />
      </PropRow>
      <PropRow label="Nama">
        <TextInput
          label="Nama VLAN"
          isLabelHidden
          size="sm"
          placeholder="Manajemen"
          value={draft.name}
          onChange={(v) => setDraft({ ...draft, name: v.slice(0, 48) })}
        />
      </PropRow>
      <PropRow label="CIDR">
        <TextInput
          label="Subnet CIDR"
          isLabelHidden
          size="sm"
          placeholder="10.10.10.0/24"
          value={draft.cidr}
          onChange={(v) => setDraft({ ...draft, cidr: v.trim().slice(0, 32) })}
        />
      </PropRow>
      <PropRow label="Gateway">
        <TextInput
          label="Gateway"
          isLabelHidden
          size="sm"
          placeholder="10.10.10.1"
          value={draft.gateway}
          onChange={(v) => setDraft({ ...draft, gateway: v.trim().slice(0, 32) })}
        />
      </PropRow>
      <PropRow label="Gedung">
        <Selector
          label="Cakupan gedung"
          isLabelHidden
          size="sm"
          value={draft.building}
          onChange={(v) => setDraft({ ...draft, building: v })}
          options={[
            { value: '', label: 'Semua gedung' },
            ...buildings.map((b) => ({ value: b.id, label: b.name })),
          ]}
        />
      </PropRow>
      <PropRow label="Warna">
        <Swatches
          label="Warna VLAN"
          colors={SWATCHES}
          value={draft.color}
          onChange={(c) => setDraft({ ...draft, color: c })}
        />
      </PropRow>
      {error && <p role="alert" className="text-caption text-status-danger">{error}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <Button className="coarse:min-h-11" label="Batal" variant="ghost" size="sm" onClick={onCancel} />
        <Button className="coarse:min-h-11" label={submitLabel} type="submit" variant="secondary" size="sm" />
      </div>
    </form>
  )
}

export default function VlanSection({ ctx }: { ctx: EditorCtx }) {
  const vlans = [...(ctx.data.vlans ?? [])].sort((a, b) => a.vid - b.vid)
  const addVlan = useDataStore((s) => s.addVlan)
  const updateVlan = useDataStore((s) => s.updateVlan)
  const removeVlan = useDataStore((s) => s.removeVlan)
  const buildings = ctx.data.buildings
  const [adding, setAdding] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [error, setError] = useState('')

  const validate = (excludeId?: string): { vid: number } | string => {
    const vid = Number(draft.vid)
    if (!draft.vid || !Number.isInteger(vid) || vid < 1 || vid > 4094) return 'VID harus bilangan bulat 1 sampai 4094.'
    if (vlans.some((v) => v.id !== excludeId && v.vid === vid)) return `VLAN ${vid} sudah ada.`
    return { vid }
  }

  const buildingName = (id?: string) => (id ? buildings.find((b) => b.id === id)?.name ?? id : 'Semua gedung')

  const saveNew = () => {
    const res = validate()
    if (typeof res === 'string') return setError(res)
    const id = addVlan({
      vid: res.vid,
      name: draft.name.trim() || `VLAN ${res.vid}`,
      cidr: draft.cidr.trim() || undefined,
      gateway: draft.gateway.trim() || undefined,
      building: draft.building || undefined,
      color: swatchValue(draft.color, DEF.room),
    })
    if (!id) return setError('Tidak bisa menambahkan VLAN.')
    setDraft(EMPTY)
    setError('')
    setAdding(false)
  }

  const saveEdit = (id: string) => {
    const res = validate(id)
    if (typeof res === 'string') return setError(res)
    updateVlan(id, {
      vid: res.vid,
      name: draft.name.trim() || `VLAN ${res.vid}`,
      cidr: draft.cidr.trim() || undefined,
      gateway: draft.gateway.trim() || undefined,
      building: draft.building || undefined,
      color: swatchValue(draft.color, DEF.room),
    })
    setEditId(null)
    setError('')
  }

  return (
    <div className="flex flex-col gap-2">
      {!vlans.length && !adding && (
        <p className="text-caption leading-relaxed text-fg-muted">Belum ada VLAN yang terdaftar.</p>
      )}
      {vlans.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {vlans.map((v) => {
            if (editId === v.id) {
              return (
                <li key={v.id}>
                  <VlanForm
                    draft={draft}
                    setDraft={setDraft}
                    buildings={buildings}
                    error={error}
                    submitLabel="Simpan"
                    onSubmit={() => saveEdit(v.id)}
                    onCancel={() => { setEditId(null); setError('') }}
                  />
                </li>
              )
            }
            const meta = [v.cidr, v.gateway && `GW ${v.gateway}`, buildingName(v.building)].filter(Boolean).join(', ')
            return (
              <li key={v.id} className="flex items-start gap-2 rounded-card border border-line p-2">
                <span
                  aria-hidden="true"
                  className="mt-1 h-3 w-3 shrink-0 rounded-pill border border-line"
                  style={{ background: resolveStoredColor(v.color) ?? DEF.room }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <span className="shrink-0 text-caption font-emphasis text-fg tabular-nums slashed-zero">VLAN {v.vid}</span>
                    <span className="min-w-0 truncate text-caption text-fg">{v.name}</span>
                  </div>
                  <p className="truncate text-caption text-fg-muted">{meta}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <IconButton
                    label={`Ubah VLAN ${v.vid}`}
                    variant="ghost"
                    size="sm"
                    icon={<Pencil aria-hidden="true" className="h-4 w-4 shrink-0" />}
                    onClick={() => { setAdding(false); setEditId(v.id); setDraft(toDraft(v)); setError('') }}
                  />
                  <ConfirmAction
                    iconOnly
                    iconVariant="ghost"
                    size="sm"
                    danger
                    label={`Hapus VLAN ${v.vid}`}
                    icon={<Trash aria-hidden="true" className="h-4 w-4 shrink-0" />}
                    question={`Hapus VLAN ${v.vid} "${v.name}"?`}
                    confirmText="Hapus"
                    onConfirm={() => removeVlan(v.id)}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {adding ? (
        <VlanForm
          draft={draft}
          setDraft={setDraft}
          buildings={buildings}
          error={error}
          submitLabel="Tambah VLAN"
          onSubmit={saveNew}
          onCancel={() => { setAdding(false); setDraft(EMPTY); setError('') }}
        />
      ) : (
        <Button
          className="coarse:min-h-11"
          label="Tambah VLAN"
          variant="secondary"
          size="sm"
          width="100%"
          icon={<Plus aria-hidden="true" className="h-4 w-4 shrink-0" />}
          onClick={() => { setEditId(null); setDraft(EMPTY); setError(''); setAdding(true) }}
        />
      )}
    </div>
  )
}
