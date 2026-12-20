// Form Tambah/Ubah perangkat (/perangkat?form=baru, /perangkat/:id?form=ubah). Desktop: dialog 880 dua kolom
// (Identitas + Jaringan | Lokasi). Ponsel: lembar penuh, tombol Simpan menempel di bawah.
// Menulis lewat useDataStore (addDevices/updateDevice/removeItems, sinkron ke server lewat Yjs); validasi sama dengan inspektor
// editor (isIPv4, isMac) ditambah IP unik. Pindah gedung/lantai dan titik di denah tetap di Digital twin.
import { useMemo, useState, type FormEvent } from 'react'
import { MapPin, Trash, X } from '../icons'
import { BottomSheet, Button, Dialog, IconButton, SegmentedControl, SegmentedControlItem, Selector, TextInput } from '../ui'
import { useDataStore } from '../dataStore'
import { PRESETS } from '../components/editorConsts'
import { floorShape, inBuilding, type Pt } from '../geo'
import { onLinkClick } from '../router'
import { toast } from '../toast'
import type { DeviceProps, DeviceType } from '../types'
import { TYPE_VALS, validateDraft, type DeviceDraft, type DraftErrors } from './devicesModel'
import { cn } from '../ui/cn'

const TYPE_TEXT: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', ap: 'AP', server: 'Server' }

// Titik tengah sederhana (rata-rata titik sudut). Untuk ruang/lantai cekung bisa jatuh di luar: dicek inBuilding sebelum dipakai.
const mid = (ring: readonly Pt[]): Pt => {
  const n = ring.length || 1
  return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n]
}

export function DeviceForm({ mode, device, phone, onClose, onSaved }: {
  mode: 'add' | 'edit'
  device?: DeviceProps // wajib untuk edit
  phone: boolean
  onClose: () => void
  onSaved: (id: string) => void
}) {
  const data = useDataStore((s) => s.data)
  const store = useDataStore.getState
  const buildings = data?.buildings ?? []
  const firstB = buildings[0]
  const [d, setD] = useState<DeviceDraft>(() => device
    ? { name: device.name, type: device.type, model: device.model ?? '', ip: device.ip, mac: device.mac ?? '', building: device.building, level: device.level, room: device.room }
    : { name: '', type: 'switch', model: '', ip: '', mac: '', building: firstB?.id ?? '', level: firstB?.floors[0]?.level ?? 0, room: '' })
  const [tried, setTried] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const set = <K extends keyof DeviceDraft>(k: K, v: DeviceDraft[K]) => setD((x) => ({ ...x, [k]: v }))

  const peers = useMemo(() => (data?.devices.features ?? []).map((f) => f.properties), [data])
  const bName = (id: string) => buildings.find((b) => b.id === id)?.name.trim() ?? id
  const errors = validateDraft(d, peers, device?.id ?? null, bName)
  const shown = (k: keyof DraftErrors) => (tried || (k === 'ip' && d.ip.trim().length >= 7) || (k === 'mac' && d.mac.length >= 17) ? errors[k] : undefined)
  const status = (k: keyof DraftErrors) => { const m = shown(k); return m ? { type: 'error' as const, message: m } : undefined }

  const building = buildings.find((b) => b.id === d.building)
  const floors = building?.floors ?? []
  const rooms = useMemo(
    () => (data?.rooms.features ?? []).filter((r) => r.properties.building === d.building && r.properties.level === d.level && r.properties.kind === 'room'),
    [data, d.building, d.level],
  )
  const roomText = (id: string) => { const r = rooms.find((x) => x.properties.id === id)?.properties; return r ? [r.code, r.name].filter(Boolean).join(', ') : '' }
  const models = useMemo(() => {
    const set = new Set<string>(PRESETS.filter((p) => p.type === d.type).map((p) => p.model))
    for (const p of peers) if (p.type === d.type && p.model?.trim()) set.add(p.model.trim())
    if (d.model) set.add(d.model)
    return [...set].sort((a, b) => a.localeCompare(b, 'id'))
  }, [peers, d.type, d.model])

  const placePoint = (): Pt | null => {
    if (!building) return null
    const shape = floorShape(building, d.level)
    const room = rooms.find((r) => r.properties.id === d.room)
    const ring = (room ? room.geometry.coordinates[0] : shape.outline) as Pt[]
    const pt = mid(ring)
    return inBuilding(pt, shape) ? pt : null
  }

  const save = (e?: FormEvent) => {
    e?.preventDefault()
    setTried(true)
    if (Object.keys(errors).length) return
    const preset = PRESETS.find((p) => p.type === d.type && p.model === d.model)
    const extra: Partial<DeviceProps> = { model: d.model || undefined, mac: d.mac.trim() || undefined }
    if (mode === 'edit' && device) {
      store().updateDevice(device.id, { name: d.name.trim(), type: d.type, ip: d.ip.trim(), ...extra, ...(preset && device.ports === undefined ? { ports: preset.ports } : {}) })
      toast.success(`${d.name.trim()} disimpan`)
      onSaved(device.id)
      return
    }
    const pt = placePoint()
    const ids = pt ? store().addDevices(d.building, d.level, [{ type: d.type, pt, name: d.name.trim(), ip: d.ip.trim(), ...(d.room ? { room: d.room } : {}) }]) : []
    if (!ids.length) {
      toast.error('Titik tengah ruang atau lantai di luar denah. Tambahkan perangkat ini di Digital twin.')
      return
    }
    store().updateDevice(ids[0], { ...extra, ...(preset ? { ports: preset.ports } : {}) })
    toast.success(`${d.name.trim()} ditambahkan`)
    onSaved(ids[0])
  }

  const remove = () => {
    if (!device) return
    store().removeItems([device.id])
    toast.success(`${device.name} dihapus`)
    onClose()
  }

  const twinHref = device ? `/digital-twin?node=${encodeURIComponent(device.id)}` : '/digital-twin'
  // Mockup .fsec: label bagian 12/500 abu, isi berjarak 12. Kontrol md (sentuh: 44 lewat coarse, aturan repo tanpa lg)
  const section = 'text-caption font-emphasis text-fg-muted'
  const pair = cn('grid gap-4', !phone && 'grid-cols-2')
  const size = 'md' as const
  const fieldLabel = 'text-caption font-emphasis text-fg'

  const identity = (
    <div className="flex flex-col gap-3">
      <p className={section}>Identitas</p>
      <TextInput size={size} label="Nama perangkat" isRequired hasAutoFocus={mode === 'add'} value={d.name} onChange={(v) => set('name', v)} description="Nama yang tampil di peta, tabel, dan alarm." status={status('name')} htmlName="name" />
      <div className="flex flex-col gap-2">
        <span className={fieldLabel}>Jenis <span aria-hidden="true" className="text-fg-subtle">*</span></span>
        <SegmentedControl label="Jenis perangkat" size={size} layout="fill" value={d.type} onChange={(v) => setD((x) => ({ ...x, type: v as DeviceType, model: x.type === v ? x.model : '' }))}>
          {TYPE_VALS.map((t) => <SegmentedControlItem key={t} value={t} label={TYPE_TEXT[t]} />)}
        </SegmentedControl>
      </div>
      <Selector size={size} label="Model" placeholder="Pilih model" hasSearch value={d.model || undefined} onChange={(v) => set('model', v)} options={models.map((m) => ({ value: m, label: m }))} />
    </div>
  )
  const network = (
    <div className="flex flex-col gap-3 pt-5 rule-t">
      <p className={section}>Jaringan</p>
      <div className={pair}>
        <TextInput size={size} label="Alamat IP" isRequired inputMode="decimal" autoComplete="off" value={d.ip} onChange={(v) => set('ip', v)} status={status('ip')} htmlName="ip" controlClassName="tabular-nums slashed-zero" placeholder="10.0.1.17" />
        {/* "Opsional" sejajar label di kanan (mockup), bukan keterangan di bawah isian */}
        <div className="relative">
          <TextInput size={size} label="MAC" aria-description="Opsional" autoComplete="off" value={d.mac} onChange={(v) => set('mac', v)} status={status('mac')} htmlName="mac" controlClassName="tabular-nums slashed-zero" placeholder="AA:BB:CC:DD:EE:FF" />
          <span aria-hidden="true" className="absolute end-0 top-0 text-caption text-fg-subtle">Opsional</span>
        </div>
      </div>
    </div>
  )
  const location = (
    <div className="flex flex-col gap-3">
      <p className={section}>Lokasi</p>
      <div className={pair}>
        <Selector size={size} label="Gedung" isDisabled={mode === 'edit'} value={d.building || undefined} status={tried && errors.building ? { type: 'error', message: errors.building } : undefined}
          onChange={(v) => { const b = buildings.find((x) => x.id === v); setD((x) => ({ ...x, building: v, level: b?.floors[0]?.level ?? 0, room: '' })) }}
          options={buildings.map((b) => ({ value: b.id, label: b.name.trim() }))} />
        {floors.length > 1 && floors.length <= 3 ? (
          <div className="flex flex-col gap-2">
            <span className={fieldLabel}>Lantai</span>
            <SegmentedControl label="Lantai" size={size} layout="fill" isDisabled={mode === 'edit'} value={String(d.level)} onChange={(v) => setD((x) => ({ ...x, level: Number(v), room: '' }))}>
              {floors.map((f) => <SegmentedControlItem key={f.level} value={String(f.level)} label={f.name.trim()} />)}
            </SegmentedControl>
          </div>
        ) : (
          <Selector size={size} label="Lantai" isDisabled={mode === 'edit' || floors.length < 2} value={String(d.level)} onChange={(v) => setD((x) => ({ ...x, level: Number(v), room: '' }))}
            options={floors.map((f) => ({ value: String(f.level), label: f.name.trim() }))} />
        )}
      </div>
      <Selector size={size} label="Ruang" placeholder={rooms.length ? 'Pilih ruang' : 'Lantai ini belum punya ruang'} isDisabled={mode === 'edit' || !rooms.length} hasSearch={rooms.length > 8}
        value={d.room && rooms.some((r) => r.properties.id === d.room) ? d.room : undefined} onChange={(v) => set('room', v)}
        options={rooms.map((r) => ({ value: r.properties.id, label: roomText(r.properties.id) || r.properties.id }))} />
      {/* Mockup .pinbox: r8, padding 12/16, teks 13 abu (ubah: teks utama) */}
      <div className="flex items-center gap-3 rounded-inset bg-surface-subtle px-4 py-3 text-caption">
        <MapPin aria-hidden="true" className="size-4 shrink-0 text-fg-muted" />
        <span className={cn('min-w-0 grow', mode === 'edit' ? 'text-fg' : 'text-fg-muted')}>
          {mode === 'edit' ? (roomText(d.room) ? `Ditempatkan di ${roomText(d.room)}` : 'Ditempatkan di denah') : d.room ? 'Ditaruh di tengah ruang, geser di twin' : 'Ditaruh di tengah lantai, geser di twin'}
        </span>
        {mode === 'edit' && <a href={twinHref} onClick={(e) => onLinkClick(e)} className="shrink-0 text-interactive hover:underline underline-offset-4">Ubah di twin</a>}
      </div>
    </div>
  )

  const title = mode === 'add' ? 'Tambah perangkat' : `Ubah ${device?.name ?? 'perangkat'}`
  const submitLabel = mode === 'add' ? 'Simpan perangkat' : 'Simpan perubahan'
  const deleteBtn = mode === 'edit' && (
    confirmDelete ? (
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-caption text-fg">Hapus {device?.name}?</span>
        <Button size="md" variant="destructive" label="Hapus" onClick={remove} />
        <Button size="md" variant="ghost" label="Batal" onClick={() => setConfirmDelete(false)} />
      </span>
    ) : (
      <Button size="md" variant="ghost" className="-ms-4 text-status-danger" icon={<Trash aria-hidden="true" size={16} />} label="Hapus perangkat" onClick={() => setConfirmDelete(true)} />
    )
  )

  if (phone) {
    return (
      <BottomSheet label={title} isOpen onOpenChange={(o) => { if (!o) onClose() }} height="100svh">
        <form onSubmit={save} noValidate aria-label={title} className="flex min-h-full flex-col gap-5">
          <div className="-mx-4 flex items-center gap-3 px-2 pb-3 rule-b">
            <IconButton size="md" variant="ghost" label="Tutup" icon={<X aria-hidden="true" size={20} />} onClick={onClose} />
            <h2 className="text-body font-emphasis text-fg">{title}</h2>
          </div>
          {identity}
          {network}
          <div className="pt-5 rule-t">{location}</div>
          {deleteBtn && <div className="pt-5 rule-t">{deleteBtn}</div>}
          <div className="sticky bottom-0 -mx-4 mt-auto bg-surface px-4 pt-3 pb-2 rule-t">
            <Button size="md" variant="primary" type="submit" label={submitLabel} className="h-12 w-full" />
          </div>
        </form>
      </BottomSheet>
    )
  }

  return (
    <Dialog label={title} isOpen onOpenChange={(o) => { if (!o) onClose() }} width={880} maxHeight={typeof window === 'undefined' ? undefined : window.innerHeight - 64}>
      <form onSubmit={save} noValidate aria-label={title} className="flex min-h-0 flex-col">
        {/* Mockup .sh-head: padding 20/16/20/24, judul 20/28, sub 13 */}
        <div className="flex items-start justify-between gap-4 ps-6 pe-4 py-5 rule-b">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-heading text-fg">{title}</h2>
            <p className="text-caption text-fg-muted">{mode === 'add' ? 'Perangkat baru langsung masuk peta dan pemantauan.' : `${TYPE_TEXT[d.type]} di ${bName(d.building)}`}</p>
          </div>
          <IconButton size="md" variant="ghost" label="Tutup" icon={<X aria-hidden="true" size={20} />} onClick={onClose} />
        </div>
        <div className="grid min-h-0 grid-cols-2 overflow-y-auto">
          <div className="flex flex-col gap-5 px-6 py-5 rule-r">{identity}{network}</div>
          <div className="flex flex-col gap-5 px-6 py-5">{location}</div>
        </div>
        <div className="flex items-center justify-between gap-4 px-6 py-4 rule-t">
          {deleteBtn || <span className="text-caption text-fg-muted">Kolom bertanda * wajib diisi.</span>}
          <span className="flex items-center gap-2">
            <Button size="md" variant="secondary" label="Batal" onClick={onClose} />
            <Button size="md" variant="primary" type="submit" label={submitLabel} />
          </span>
        </div>
      </form>
    </Dialog>
  )
}
