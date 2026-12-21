// Form Tambah/Ubah perangkat (/perangkat?form=baru, /perangkat/:id?form=ubah). Desktop: dialog 880 dua kolom.
// Ponsel: lembar penuh, tombol Simpan menempel di bawah. Menulis lewat useDataStore (sinkron lewat Yjs).
import { useMemo, useState, type FormEvent } from 'react'
import { MapPin, Trash, X } from '../icons'
import { BottomSheet, Button, Dialog, IconButton, SegmentedControl, SegmentedControlItem, Selector, TextInput } from '../ui'
import { useDataStore } from '../dataStore'
import { PRESETS } from '../components/editorConsts'
import { bbox, center, distToRing, floorShape, inBuilding, open, pointInRing, type Pt } from '../geo'
import { navigate, onLinkClick } from '../router'
import { toast } from '../toast'
import type { Building, DeviceProps, DeviceType, WifiBand } from '../types'
import { EXT_TYPE_VALS, TYPE_LABEL, validateDraft, type DeviceDraft, type DraftErrors, type ExtendedDeviceType } from './devicesModel'
import { cn } from '../ui/cn'

type DevicePropsExt = DeviceProps & { vendor?: string; poweredBy?: string; mgmtVlan?: number }

const BAND_OPTS = [
  { value: '', label: 'Tidak diisi' },
  { value: '2.4', label: '2.4 GHz' },
  { value: '5', label: '5 GHz' },
  { value: '6', label: '6 GHz' },
]
const FACE_OPTS = [
  { value: '', label: 'Depan (bawaan)' },
  { value: 'front', label: 'Depan' },
  { value: 'rear', label: 'Belakang' },
]

// Titik dalam poligon yang aman untuk bentuk cekung (mis. huruf L/U):
// coba rata-rata titik sudut, pusat bbox, lalu kisi 9x9 memilih titik terjauh dari tepi.
export function interiorPoint(ring: readonly Pt[], shape: ReturnType<typeof floorShape>): Pt | null {
  const r = ring.length > 2 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
    ? open(ring as Pt[])
    : (ring as Pt[])
  if (r.length < 3) return null
  const avg: Pt = [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]
  if (pointInRing(avg, r) && inBuilding(avg, shape)) return avg
  const c = center(r)
  if (pointInRing(c, r) && inBuilding(c, shape)) return c
  const bb = bbox(r)
  let best: Pt | null = null
  let bestDist = -1
  const steps = 9
  for (let ix = 1; ix < steps; ix++) {
    for (let iy = 1; iy < steps; iy++) {
      const p: Pt = [bb.minX + ((bb.maxX - bb.minX) * ix) / steps, bb.minY + ((bb.maxY - bb.minY) * iy) / steps]
      if (!pointInRing(p, r) || !inBuilding(p, shape)) continue
      const dist = distToRing(p, r)
      if (dist > bestDist) {
        bestDist = dist
        best = p
      }
    }
  }
  if (best) return best
  return inBuilding(c, shape) ? c : null
}

// Cocokkan nilai device.room lama (bisa name, code, atau id) ke nama ruang kanonis
export function matchRoomName(raw: string | undefined, rooms: readonly { properties: { id: string; name: string; code?: string } }[]): string {
  const t = (raw ?? '').trim()
  if (!t) return ''
  const exact = rooms.find((r) => r.properties.name === t || r.properties.code === t || r.properties.id === t)
  if (exact) return exact.properties.name || exact.properties.id
  const low = t.toLowerCase()
  const fold = rooms.find((r) => r.properties.name.trim().toLowerCase() === low || (r.properties.code ?? '').trim().toLowerCase() === low || r.properties.id.toLowerCase() === low)
  return fold ? (fold.properties.name || fold.properties.id) : t
}

export function buildingFloorShape(building: Building | undefined, level: number) {
  return building ? floorShape(building, level) : null
}

const optInt = (v: string | undefined): number | undefined => {
  const t = v?.trim() ?? ''
  if (!t) return undefined
  const n = Number(t)
  return Number.isInteger(n) ? n : undefined
}
const optNum = (v: string | undefined): number | undefined => {
  const t = v?.trim() ?? ''
  if (!t) return undefined
  const n = Number(t)
  return Number.isFinite(n) ? n : undefined
}
const strOf = (v: number | undefined) => (v === undefined || v === null ? '' : String(v))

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
  const devExt = device as DevicePropsExt | undefined
  const initRooms = useMemo(() => {
    const bId = device?.building ?? firstB?.id ?? ''
    const lv = device?.level ?? firstB?.floors[0]?.level ?? 0
    return (data?.rooms.features ?? []).filter((r) => r.properties.building === bId && r.properties.level === lv && r.properties.kind === 'room')
  }, [data, device, firstB])

  const [d, setD] = useState<DeviceDraft>(() => device
    ? {
        name: device.name,
        type: device.type as ExtendedDeviceType,
        model: device.model ?? '',
        ip: device.ip,
        mac: device.mac ?? '',
        building: device.building,
        level: device.level,
        room: matchRoomName(device.room, initRooms),
        ports: strOf(device.ports),
        poeBudgetW: strOf(device.poeBudgetW),
        poeDrawW: strOf(device.poeDrawW),
        rack: device.rack ?? '',
        uPos: strOf(device.uPos),
        uHeight: strOf(device.uHeight),
        rackFace: device.rackFace ?? '',
        band: device.band ?? '',
        channel: strOf(device.channel),
        txPower: strOf(device.txPower),
        vendor: devExt?.vendor ?? '',
        librenms: device.librenms ?? '',
        poweredBy: devExt?.poweredBy ?? '',
        mgmtVlan: strOf(devExt?.mgmtVlan),
        notes: device.notes ?? '',
      }
    : {
        name: '',
        type: 'switch',
        model: '',
        ip: '',
        mac: '',
        building: firstB?.id ?? '',
        level: firstB?.floors[0]?.level ?? 0,
        room: '',
        ports: '',
        poeBudgetW: '',
        poeDrawW: '',
        rack: '',
        uPos: '',
        uHeight: '',
        rackFace: '',
        band: '',
        channel: '',
        txPower: '',
        vendor: '',
        librenms: '',
        poweredBy: '',
        mgmtVlan: '',
        notes: '',
      })
  const [tried, setTried] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const set = <K extends keyof DeviceDraft>(k: K, v: DeviceDraft[K]) => setD((x) => ({ ...x, [k]: v }))

  const peers = useMemo(() => (data?.devices.features ?? []).map((f) => f.properties as DevicePropsExt), [data])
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
  const roomOptions = useMemo(() => {
    const seen = new Set<string>()
    const out: { value: string; label: string }[] = []
    for (const r of rooms) {
      const value = r.properties.name || r.properties.id
      if (seen.has(value)) continue
      seen.add(value)
      out.push({ value, label: [r.properties.code, r.properties.name].filter(Boolean).join(', ') || r.properties.id })
    }
    return out
  }, [rooms])
  const selectedRoomValue = useMemo(() => {
    if (!d.room) return undefined
    const matched = matchRoomName(d.room, rooms)
    return roomOptions.some((o) => o.value === matched) ? matched : undefined
  }, [d.room, rooms, roomOptions])

  const upsOptions = useMemo(() => {
    const list = peers.filter((p) => (p.type as string) === 'ups' && p.id !== device?.id)
    return [{ value: '', label: 'Tidak terhubung ke UPS' }, ...list.map((u) => ({ value: u.id, label: `${u.name} (${bName(u.building)})` }))]
  }, [peers, device?.id, buildings]) // eslint-disable-line react-hooks/exhaustive-deps

  const models = useMemo(() => {
    const s = new Set<string>(PRESETS.filter((p) => p.type === d.type).map((p) => p.model))
    for (const p of peers) if ((p.type as string) === d.type && p.model?.trim()) s.add(p.model.trim())
    if (d.model) s.add(d.model)
    return [...s].sort((a, b) => a.localeCompare(b, 'id'))
  }, [peers, d.type, d.model])

  const placePoint = (): Pt | null => {
    if (!building) return null
    const shape = floorShape(building, d.level)
    const room = rooms.find((r) => (r.properties.name || r.properties.id) === d.room || r.properties.id === d.room)
    const ring = (room ? room.geometry.coordinates[0] : shape.outline) as Pt[]
    return interiorPoint(ring, shape)
  }

  const save = (e?: FormEvent) => {
    e?.preventDefault()
    setTried(true)
    if (Object.keys(errors).length) return
    const preset = PRESETS.find((p) => p.type === d.type && p.model === d.model)
    const portsVal = optInt(d.ports) ?? (mode === 'add' ? preset?.ports : device?.ports === undefined ? preset?.ports : undefined)
    const extra: Partial<DevicePropsExt> = {
      model: d.model.trim() || undefined,
      mac: d.mac.trim() || undefined,
      ports: mode === 'edit' && !d.ports?.trim() ? undefined : portsVal,
      poeBudgetW: optNum(d.poeBudgetW),
      poeDrawW: optNum(d.poeDrawW),
      rack: d.rack?.trim() || undefined,
      uPos: optInt(d.uPos),
      uHeight: optInt(d.uHeight),
      rackFace: d.rackFace || undefined,
      band: (d.band || undefined) as WifiBand | undefined,
      channel: optInt(d.channel),
      txPower: optNum(d.txPower),
      vendor: (d.vendor?.trim() || undefined) as DeviceProps['vendor'],
      librenms: d.librenms?.trim() || undefined,
      poweredBy: d.poweredBy || undefined,
      mgmtVlan: optInt(d.mgmtVlan),
      notes: d.notes?.trim() || undefined,
    }
    const roomName = d.room ? matchRoomName(d.room, rooms) : ''
    if (mode === 'edit' && device) {
      store().updateDevice(device.id, {
        name: d.name.trim(),
        type: d.type as DeviceType,
        ip: d.ip.trim(),
        room: roomName,
        ...extra,
      } as Partial<DeviceProps>)
      toast.success(`${d.name.trim()} disimpan`)
      onSaved(device.id)
      return
    }
    const pt = placePoint()
    const ids = pt ? store().addDevices(d.building, d.level, [{
      type: d.type as DeviceType,
      pt,
      name: d.name.trim(),
      ip: d.ip.trim(),
      ...(roomName ? { room: roomName } : {}),
    }]) : []
    if (!ids.length) {
      toast.error('Titik dalam ruang atau lantai di luar denah. Tambahkan perangkat ini di Digital twin.')
      return
    }
    store().updateDevice(ids[0], extra as Partial<DeviceProps>)
    toast.success(`${d.name.trim()} ditambahkan`)
    onSaved(ids[0])
  }

  const remove = () => {
    if (!device) return
    store().removeItems([device.id])
    toast.success(`${device.name} dihapus`)
    navigate('/perangkat')
  }

  const twinHref = device ? `/digital-twin?node=${encodeURIComponent(device.id)}` : '/digital-twin'
  const section = 'text-caption font-emphasis text-fg-muted'
  const pair = cn('grid gap-4', !phone && 'grid-cols-2')
  const size = 'md' as const
  const fieldLabel = 'text-caption font-emphasis text-fg'

  const identity = (
    <div className="flex flex-col gap-3">
      <p className={section}>Identitas</p>
      <TextInput size={size} label="Nama perangkat" isRequired hasAutoFocus={mode === 'add'} value={d.name} onChange={(v) => set('name', v)} description="Nama yang tampil di peta, tabel, dan alarm." status={status('name')} htmlName="name" />
      <div className={pair}>
        <Selector
          size={size}
          label="Jenis"
          isRequired
          value={d.type}
          onChange={(v) => setD((x) => ({ ...x, type: v as ExtendedDeviceType, model: x.type === v ? x.model : '' }))}
          options={EXT_TYPE_VALS.map((t) => ({ value: t, label: TYPE_LABEL[t] ?? t }))}
        />
        <Selector size={size} label="Model" placeholder="Pilih model" hasSearch value={d.model || undefined} onChange={(v) => set('model', v)} options={models.map((m) => ({ value: m, label: m }))} />
      </div>
      <div className={pair}>
        <TextInput size={size} label="Vendor" value={d.vendor ?? ''} onChange={(v) => set('vendor', v)} placeholder="mis. MikroTik, Cisco" htmlName="vendor" />
        <TextInput size={size} label="Host/ID LibreNMS" value={d.librenms ?? ''} onChange={(v) => set('librenms', v)} placeholder="opsional" htmlName="librenms" />
      </div>
    </div>
  )

  const network = (
    <div className="flex flex-col gap-3 pt-5 rule-t">
      <p className={section}>Jaringan</p>
      <div className={pair}>
        <TextInput size={size} label="Alamat IP" isRequired inputMode="decimal" autoComplete="off" value={d.ip} onChange={(v) => set('ip', v)} status={status('ip')} htmlName="ip" controlClassName="tabular-nums slashed-zero" placeholder="10.0.1.17" />
        <TextInput size={size} label="MAC" autoComplete="off" value={d.mac} onChange={(v) => set('mac', v)} status={status('mac')} htmlName="mac" controlClassName="tabular-nums slashed-zero" placeholder="AA:BB:CC:DD:EE:FF" />
      </div>
      <div className={pair}>
        <TextInput size={size} label="VLAN manajemen" inputMode="numeric" value={d.mgmtVlan ?? ''} onChange={(v) => set('mgmtVlan', v)} status={status('mgmtVlan')} htmlName="mgmtVlan" placeholder="mis. 10" />
        <TextInput size={size} label="Jumlah port" inputMode="numeric" value={d.ports ?? ''} onChange={(v) => set('ports', v)} status={status('ports')} htmlName="ports" placeholder="mis. 24" />
      </div>
    </div>
  )

  const powerAndRf = (
    <div className="flex flex-col gap-3 pt-5 rule-t">
      <p className={section}>Daya dan PoE</p>
      <div className={pair}>
        <TextInput size={size} label="Anggaran PoE (W)" inputMode="decimal" value={d.poeBudgetW ?? ''} onChange={(v) => set('poeBudgetW', v)} status={status('poeBudgetW')} htmlName="poeBudgetW" placeholder="mis. 370" />
        <TextInput size={size} label="Konsumsi PoE (W)" inputMode="decimal" value={d.poeDrawW ?? ''} onChange={(v) => set('poeDrawW', v)} status={status('poeDrawW')} htmlName="poeDrawW" placeholder="mis. 15" />
      </div>
      <Selector
        size={size}
        label="Sumber daya UPS"
        placeholder="Tidak terhubung ke UPS"
        value={d.poweredBy || ''}
        onChange={(v) => set('poweredBy', v)}
        options={upsOptions}
      />
      {d.type === 'ap' && (
        <div className="flex flex-col gap-3 pt-4 rule-t">
          <p className={section}>Radio WiFi (AP)</p>
          <div className={cn('grid gap-3', !phone && 'grid-cols-3')}>
            <Selector size={size} label="Pita" value={d.band ?? ''} onChange={(v) => set('band', v as '' | WifiBand)} options={BAND_OPTS} />
            <TextInput size={size} label="Kanal" inputMode="numeric" value={d.channel ?? ''} onChange={(v) => set('channel', v)} status={status('channel')} htmlName="channel" placeholder="mis. 36" />
            <TextInput size={size} label="Daya (dBm)" inputMode="decimal" value={d.txPower ?? ''} onChange={(v) => set('txPower', v)} status={status('txPower')} htmlName="txPower" placeholder="20" />
          </div>
        </div>
      )}
    </div>
  )

  const rack = (
    <div className="flex flex-col gap-3 pt-5 rule-t">
      <p className={section}>Rak server</p>
      <div className={pair}>
        <TextInput size={size} label="Nama rak" value={d.rack ?? ''} onChange={(v) => set('rack', v)} placeholder="mis. MDF-A" htmlName="rack" />
        <Selector size={size} label="Sisi rak" value={d.rackFace ?? ''} onChange={(v) => set('rackFace', v as '' | 'front' | 'rear')} options={FACE_OPTS} />
      </div>
      <div className={pair}>
        <TextInput size={size} label="Posisi U" inputMode="numeric" value={d.uPos ?? ''} onChange={(v) => set('uPos', v)} status={status('uPos')} htmlName="uPos" placeholder="1-52" />
        <TextInput size={size} label="Tinggi U" inputMode="numeric" value={d.uHeight ?? ''} onChange={(v) => set('uHeight', v)} status={status('uHeight')} htmlName="uHeight" placeholder="1" />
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
      <Selector
        size={size}
        label="Ruang"
        placeholder={rooms.length ? 'Pilih ruang' : 'Lantai ini belum punya ruang'}
        isDisabled={!rooms.length}
        hasSearch={rooms.length > 8}
        value={selectedRoomValue}
        onChange={(v) => set('room', v)}
        options={roomOptions}
      />
      <div className="flex items-center gap-3 rounded-inset bg-surface-subtle px-4 py-3 text-caption">
        <MapPin aria-hidden="true" className="size-4 shrink-0 text-fg-muted" />
        <span className={cn('min-w-0 grow', mode === 'edit' ? 'text-fg' : 'text-fg-muted')}>
          {mode === 'edit' ? (d.room ? `Ditempatkan di ${d.room}` : 'Ditempatkan di denah') : d.room ? 'Ditaruh di dalam ruang, geser di twin' : 'Ditaruh di dalam lantai, geser di twin'}
        </span>
        {mode === 'edit' && <a href={twinHref} onClick={(e) => onLinkClick(e)} className="shrink-0 text-interactive hover:underline underline-offset-4">Ubah di twin</a>}
      </div>
      <div className="pt-2">
        <label className="flex flex-col gap-2">
          <span className={fieldLabel}>Catatan</span>
          <textarea
            name="notes"
            rows={3}
            value={d.notes ?? ''}
            onChange={(e) => set('notes', e.target.value)}
            placeholder="Catatan perangkat, lokasi kabel, atau kontak PIC"
            className="min-w-0 w-full rounded-inset border border-line-strong bg-canvas px-3 py-2 text-body text-fg placeholder:text-fg-muted focus-visible:border-interactive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive"
          />
        </label>
      </div>
    </div>
  )

  const title = mode === 'add' ? 'Tambah perangkat' : `Ubah ${device?.name ?? 'perangkat'}`
  const submitLabel = mode === 'add' ? 'Simpan perangkat' : 'Simpan perubahan'
  const deleteBtn = mode === 'edit' && (
    confirmDelete ? (
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-caption text-fg">Hapus {device?.name}?</span>
        <Button size="md" variant="destructive" label="Hapus" holdToConfirm onClick={remove} />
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
          {powerAndRf}
          <div className="pt-5 rule-t">{location}</div>
          {rack}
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
        <div className="flex items-start justify-between gap-4 ps-6 pe-4 py-5 rule-b">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-heading text-fg">{title}</h2>
            <p className="text-caption text-fg-muted">{mode === 'add' ? 'Perangkat baru langsung masuk peta dan pemantauan.' : `${TYPE_LABEL[d.type] ?? d.type} di ${bName(d.building)}`}</p>
          </div>
          <IconButton size="md" variant="ghost" label="Tutup" icon={<X aria-hidden="true" size={20} />} onClick={onClose} />
        </div>
        <div className="grid min-h-0 grid-cols-2 overflow-y-auto">
          <div className="flex flex-col gap-5 px-6 py-5 rule-r">{identity}{network}{powerAndRf}</div>
          <div className="flex flex-col gap-5 px-6 py-5">{location}{rack}</div>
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
