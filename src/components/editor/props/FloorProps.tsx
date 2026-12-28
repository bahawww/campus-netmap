import { lazy, useState } from 'react'
import { Selector, Button } from '../../../ui'
import { ChevronDown, ChevronUp, Frame, Layers, Map as MapIcon, Merge, Network, Plus, Route, Router, Wifi } from '../../../icons'
import { FLOOR_H } from '../../../links'
import { DEFAULT_SLAB_DB } from '../../../rf'
import { useDataStore } from '../../../dataStore'
import { shapeSource } from '../../../dataFloor'
import { useOnion } from '../../../floorOps'
import { useAddFloor } from '../../../addFloorActions'
import { resolveStoredColor } from '../../../mapPalette'
import { center, floorShape, insideNear, open, pointInBuilding, pointInRing, type Pt } from '../../../geo'
import { num } from '../../../format'
import { toast } from '../../../toast'
import { webmcpFormProps, webmcpParamProps } from '../../../webmcp'
import type { DeviceType } from '../../../types'
import { useApPlannerOpen } from '../../../apPlannerActions'
import { useStamps } from '../../../stamps'
import { ConfirmAction } from '../../ConfirmAction'
import { ActionRow, Fold, NumScrub, OptionSegment, PropRow, PropSection, Swatches, SwitchRow } from '../kit'
import { type EditorCtx } from '../ctx'
import { DEF } from '../consts'
import FloorShape from '../FloorShape'
import VlanSection from '../VlanSection'
import { Header } from './Header'
import { DangerRow } from './DangerRow'
import { RegRow } from './RegRow'
import { BuildingProps } from './BuildingProps'
import { FLOOR_SWATCHES, joinMeta, swatchValue } from './logic'

// Bagian berat yang jarang dibuka: dimuat saat lipatannya dibuka pertama kali
const ApPlannerSection = lazy(() => import('../ApPlannerSection'))
const StampsSection = lazy(() => import('../StampsSection'))
const PlanPanel = lazy(() => import('../../PlanPanel'))

// Properti tanpa pilihan (mode ruangan): lantai aktif, isi lantai, gedung
export function FloorProps({ ctx, onClose }: { ctx: EditorCtx; onClose?: () => void }) {
  const { level, building, floors, rooms, devs, renameFloor, bsize } = ctx
  const act = floors.find((f) => f.level === level)
  const armed = useStamps((s) => s.armed)
  const wantAp = useApPlannerOpen((s) => s.want)
  const [apOpen, setApOpen] = useState(false)
  if (wantAp && !apOpen) setApOpen(true) // dibuka dari palette
  const vlanCount = ctx.data.vlans?.length ?? 0
  return (
    <>
      <Header
        icon={Layers}
        nameLabel="Nama lantai"
        name={act?.name ?? ''}
        placeholder={`Lantai ${level + 1}`}
        onName={(v) => renameFloor(building.id, level, v)}
        meta={joinMeta(building.name, `${num(bsize.w, 1)} × ${num(bsize.h, 1)} m`, `${rooms.length} ruangan`, `${devs.length} perangkat`)}
        onMinimize={ctx.onMinimizeProps}
        onClose={onClose ?? ctx.onCloseFloor}
      />
      <FloorSection ctx={ctx} />
      <AddFloorForm ctx={ctx} />
      <PropSection title="Isi lantai">
        <Fold icon={Wifi} label="Rencana AP otomatis" open={apOpen} onOpenChange={setApOpen}>
          <ApPlannerSection ctx={ctx} />
        </Fold>
        <RegRow id="link-autoroute-floor" icon={Route} />
        <Fold icon={Frame} label={armed ? 'Stamp, aktif' : 'Stamp'}>
          <StampsSection ctx={ctx} />
        </Fold>
        <Fold icon={Network} label={vlanCount ? `VLAN & subnet (${vlanCount})` : 'VLAN & subnet'}>
          <VlanSection ctx={ctx} />
        </Fold>
        <Fold key={`${building.id}:${level}`} icon={MapIcon} label={act?.plan ? 'Denah latar' : 'Denah latar (impor gambar)'} defaultOpen={!!act?.plan}>
          <PlanPanel building={building} level={level} />
        </Fold>
        <AddDevice key={building.id} ctx={ctx} />
      </PropSection>
      <BuildingProps ctx={ctx} />
    </>
  )
}

function FloorSection({ ctx }: { ctx: EditorCtx }) {
  const { level, setLevel, building, floors, data, updateFloor, swapFloors, removeFloor, mergeFloors, mergeFl, setMergeFl, mergeMode, setMergeMode } = ctx
  const onion = useOnion((s) => s.on)
  const act = floors.find((f) => f.level === level)
  const name = act?.name ?? 'lantai'
  const here = (f: { properties: { building: string; level: number } }) => f.properties.building === building.id && f.properties.level === level
  const nr = data.rooms.features.filter(here).length, nd = data.devices.features.filter(here).length
  const swap = (to: number) => {
    if (!swapFloors(building.id, level, to)) { toast.error('Tidak bisa menukar lantai: ada tangga yang tidak muat di bentuk lantai tengah.'); return }
    setLevel(to)
  }
  const ls = mergeFl.filter((l) => floors.some((f) => f.level === l)).sort((a, b) => a - b)
  const target = floors.find((f) => f.level === ls[0])
  return (
    <PropSection title="Lantai">
      <PropRow label="Tinggi">
        <NumScrub label="" ariaLabel={`Tinggi ${name} (m)`} value={act?.height ?? FLOOR_H} digits={2} step={0.1} min={2} max={20} unit="m" onCommit={(v) => updateFloor(building.id, level, { height: v === FLOOR_H ? undefined : v })} />
      </PropRow>
      <PropRow label="Redaman pelat">
        <NumScrub label="" ariaLabel={`Redaman pelat ${name} (dB)`} value={act?.slabDb ?? DEFAULT_SLAB_DB} step={1} min={0} max={40} unit="dB" onCommit={(v) => updateFloor(building.id, level, { slabDb: v === DEFAULT_SLAB_DB ? undefined : Math.round(v * 10) / 10 })} />
      </PropRow>
      <PropRow label="Warna">
        <Swatches label={`Warna ${name}`} colors={FLOOR_SWATCHES(DEF.floor)} value={resolveStoredColor(act?.color) ?? DEF.floor} onChange={(c) => updateFloor(building.id, level, { color: swatchValue(c, DEF.floor) })} />
      </PropRow>
      {floors.some((f) => f.level < level) && <SwitchRow label="Bayangan lantai bawah" value={onion} onChange={() => useOnion.getState().toggle()} />}
      <FloorShape ctx={ctx} />
      <div className="mt-1 flex flex-col">
        <ActionRow icon={ChevronUp} label="Naikkan urutan" disabled={level === floors.length - 1} onClick={() => swap(level + 1)} />
        <ActionRow icon={ChevronDown} label="Turunkan urutan" disabled={level === 0} onClick={() => swap(level - 1)} />
        <ActionRow icon={Plus} label="Tambah lantai" expanded={useAddFloor((s) => s.want)} onClick={() => (useAddFloor.getState().want ? useAddFloor.getState().clear() : useAddFloor.getState().open())} />
        {floors.length > 1 && <ActionRow icon={Merge} label="Gabung lantai" expanded={mergeMode} onClick={() => { setMergeMode(!mergeMode); setMergeFl(mergeMode ? [] : [level]) }} />}
        {mergeMode && (
          <div className="flex flex-col gap-1 py-1 pl-2">
            <p className="text-caption leading-relaxed text-fg-muted">Centang 2 lantai atau lebih. Isinya pindah ke lantai terendah yang dicentang, lantai lainnya dihapus.</p>
            {[...floors].reverse().map((f) => (
              <SwitchRow key={f.level} label={f.name} value={mergeFl.includes(f.level)} onChange={(v) => setMergeFl(v ? [...mergeFl, f.level] : mergeFl.filter((l) => l !== f.level))} />
            ))}
            <ConfirmAction
              variant="secondary"
              size="sm"
              disabled={ls.length < 2}
              icon={<Merge aria-hidden="true" className="w-4 h-4 shrink-0" />}
              label={ls.length >= 2 ? `Gabungkan ${ls.length} lantai ke ${target?.name}` : 'Gabungkan'}
              question={`Gabungkan ${ls.length} lantai ke "${target?.name}"?`}
              body="Ruangan, perangkat, dan pintu dipindah; lantai lainnya dihapus."
              confirmText="Gabungkan"
              danger
              onConfirm={() => {
                const t = mergeFloors(building.id, ls)
                if (t !== null) { setLevel(t); setMergeFl([]); setMergeMode(false) }
              }}
            />
          </div>
        )}
        <DangerRow label={`Hapus ${name}`} disabled={floors.length < 2} question={`Hapus "${name}"?`} body={`Beserta ${nr} ruangan dan ${nd} perangkatnya.`} confirmText="Hapus" onConfirm={() => { removeFloor(building.id, level); setLevel(Math.max(0, level - 1)) }} />
      </div>
    </PropSection>
  )
}

// Formulir "Tambah lantai" sebaris: dibuka dari tombol + segmen lantai (useAddFloor) atau baris aksi di atas
function AddFloorForm({ ctx }: { ctx: EditorCtx }) {
  const { level, setLevel, building, floors, rooms, addFloor, newFloor, setNewFloor, copyFloor, setCopyFloor, sameShape, setSameShape, insertAt, setInsertAt } = ctx
  const want = useAddFloor((s) => s.want)
  if (!want) return null
  const actName = floors.find((f) => f.level === level)?.name ?? 'lantai aktif'
  return (
    <PropSection title="Tambah lantai">
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const fd = new FormData(e.currentTarget)
          const fname = String(fd.get('name') ?? newFloor).trim() || `Lantai ${floors.length + 1}`
          const pos = String(fd.get('position') ?? insertAt)
          // Bentuk sama dengan lantai tepat di bawah posisi sisip (paling bawah: lantai yang akan berada di atasnya); level sebelum bergeser
          const shapeFrom = !sameShape ? undefined : shapeSource(building, level, pos === 'below' ? 'below' : 'top')
          const nl = addFloor(building.id, fname, copyFloor ? level : undefined, pos === 'below' ? level : undefined, shapeFrom)
          if (nl === null) { toast.error('Tidak bisa menyisipkan lantai: ada tangga yang tidak muat di bentuk lantai baru.'); return }
          setLevel(nl)
          setNewFloor('')
          useAddFloor.getState().clear()
          const made = useDataStore.getState().data?.rooms.features.filter((r) => r.properties.building === building.id && r.properties.level === nl).length ?? 0
          if (copyFloor && made < rooms.length) toast.warning(`Lantai "${fname}" ditambahkan. ${rooms.length - made} ruangan tidak muat di bentuk lantai baru dan tidak disalin.`)
          else toast.success(`Lantai "${fname}" ditambahkan.`)
        }}
        {...webmcpFormProps({ name: 'add_floor', description: 'Add a new floor to the currently active building.', autoSubmit: false })}
      >
        <PropRow label="Nama" htmlFor="add-floor-name">
          <input id="add-floor-name" aria-label="Nama lantai baru" name="name" autoFocus {...webmcpParamProps('Name for the new floor (e.g. Lantai 3).')} className="min-w-0 w-full rounded-pill border border-line-strong bg-surface text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-interactive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive disabled:border-line disabled:bg-surface disabled:text-fg-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-status-danger aria-invalid:bg-status-danger-surface/30 placeholder:text-fg-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-status-danger coarse:min-h-11 text-body h-ctl px-3" placeholder={`Lantai ${floors.length + 1}`} value={newFloor} onChange={(e) => setNewFloor(e.target.value)} />
        </PropRow>
        <input type="hidden" name="position" value={insertAt} {...webmcpParamProps('Insert position: top or below current floor.')} />
        <OptionSegment label="Posisi lantai baru" size="sm" value={insertAt} onChange={(v) => setInsertAt(v as 'top' | 'below')} options={[{ value: 'top', label: 'Paling atas' }, { value: 'below', label: `Di bawah ${actName}` }]} />
        {insertAt === 'below' && level === 0 && <p className="text-caption leading-relaxed text-fg-muted">Lantai baru jadi lantai paling bawah (mis. basement); lantai lain naik satu urutan.</p>}
        <SwitchRow label={`Salin denah ${actName}`} value={copyFloor} onChange={setCopyFloor} />
        <SwitchRow label="Samakan ukuran" value={sameShape} onChange={setSameShape} />
        <div className="flex justify-end gap-2 pt-1">
          <Button className="coarse:min-h-11" label="Batal" variant="ghost" size="sm" onClick={() => useAddFloor.getState().clear()} />
          <Button label="Tambah lantai" type="submit" variant="secondary" size="sm" icon={<Plus aria-hidden size={16} />} />
        </div>
      </form>
    </PropSection>
  )
}

const TYPES: { value: DeviceType; label: string }[] = [{ value: 'ap', label: 'AP' }, { value: 'switch', label: 'Switch' }, { value: 'router', label: 'Router' }, { value: 'server', label: 'Server' }]

// Pengganti formulir "Tambah perangkat cepat": pilih gedung + ruangan dari daftar (tanpa seret di peta)
function AddDevice({ ctx }: { ctx: EditorCtx }) {
  const { data, building, level, goTo } = ctx
  const [bid, setBid] = useState('')
  const [roomId, setRoomId] = useState('')
  const [type, setType] = useState<DeviceType>('switch')
  const tb = data.buildings.find((b) => b.id === bid) ?? building
  const tRooms = data.rooms.features
    .filter((f) => f.properties.building === tb.id && (f.properties.kind === 'room' || f.properties.kind === 'corridor'))
    .sort((a, b) => a.properties.level - b.properties.level || (a.properties.name ?? '').localeCompare(b.properties.name ?? '', 'id', { numeric: true }))
  const roomOpts = [{ value: '', label: 'Titik bebas' }, ...tb.floors.flatMap((fl) => {
    const rs = tRooms.filter((f) => f.properties.level === fl.level)
    // Selector src/ui tanpa bagian berjudul: nama lantai jadi awalan label (tetap terbaca dan ikut tersaring pencarian)
    return rs.map((f) => ({ value: f.properties.id, label: `${fl.name.trim()}, ${f.properties.name || (f.properties.kind === 'corridor' ? 'Koridor' : 'Tanpa nama')}` }))
  })]
  return (
    <Fold icon={Router} label="Tambah perangkat ke ruangan…">
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const fd = new FormData(e.currentTarget)
            const devType = String(fd.get('type') ?? type) as DeviceType
            const devName = String(fd.get('name') ?? '').trim() || `${devType.toUpperCase()}-Baru`
            const devIp = String(fd.get('ip') ?? '').trim()
            const devMac = String(fd.get('mac') ?? '').trim()
            const r = tRooms.find((f) => f.properties.id === roomId)
            const lv = r ? r.properties.level : tb.id === building.id ? level : tb.floors[0]?.level ?? 0
            let pt: Pt | null
            if (r) {
              const ring = open(r.geometry.coordinates[0])
              const n = data.devices.features.filter((f) => f.properties.building === tb.id && f.properties.level === lv && pointInRing(f.geometry.coordinates as Pt, ring)).length
              pt = insideNear(ring, center(ring), n)
            } else pt = pointInBuilding(floorShape(tb, lv))
            if (!pt) return toast.error('Tidak ada titik kosong di dalam denah gedung. Pilih ruangan.')
            const [id] = useDataStore.getState().addDevices(tb.id, lv, [{ pt, type: devType, name: devName, ...(devIp ? { ip: devIp } : {}), ...(r ? { room: r.properties.name } : {}) }])
            if (!id) return toast.error('Perangkat tidak ditambahkan: titik di luar denah gedung.')
            if (devMac) useDataStore.getState().updateDevice(id, { mac: devMac })
            goTo(tb.id, lv, [id]) // pindah ke gedung + lantai tujuan supaya perangkat baru langsung terlihat & terpilih
            e.currentTarget.reset()
            toast.success(`Perangkat "${devName}" ditambahkan di ${tb.name}${r ? `, ${r.properties.name}` : ''}.`)
          }}
          {...webmcpFormProps({ name: 'add_device', description: 'Add a new network device (router, switch, ap, or server) to a chosen building and room (default: active building and floor).', autoSubmit: false })}
        >
          {data.buildings.length > 1 && <Selector label="Gedung" size="sm" value={tb.id} onChange={(v) => { setBid(v); setRoomId('') }} options={data.buildings.map((b) => ({ value: b.id, label: b.name }))} />}
          <Selector label="Ruangan" size="sm" hasSearch value={roomId} onChange={setRoomId} options={roomOpts} />
          <input type="hidden" name="type" value={type} {...webmcpParamProps('Device type: router, switch, ap, or server.')} />
          <OptionSegment label="Jenis perangkat" size="sm" value={type} onChange={(v) => setType(v as DeviceType)} options={TYPES} />
          <PropRow label="Nama" htmlFor="add-dev-name"><input id="add-dev-name" name="name" required placeholder="SW-L1-01" className="min-w-0 w-full rounded-pill border border-line-strong bg-surface text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-interactive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive disabled:border-line disabled:bg-surface disabled:text-fg-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-status-danger aria-invalid:bg-status-danger-surface/30 placeholder:text-fg-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-status-danger coarse:min-h-11 text-body h-ctl px-3" {...webmcpParamProps('Device hostname or label.')} /></PropRow>
          <PropRow label="IP" htmlFor="add-dev-ip"><input id="add-dev-ip" name="ip" placeholder="192.168.1.10" className="min-w-0 w-full rounded-pill border border-line-strong bg-surface text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-interactive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive disabled:border-line disabled:bg-surface disabled:text-fg-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-status-danger aria-invalid:bg-status-danger-surface/30 placeholder:text-fg-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-status-danger coarse:min-h-11 text-body h-ctl px-3" {...webmcpParamProps('Optional IPv4 address.')} /></PropRow>
          <PropRow label="MAC" htmlFor="add-dev-mac"><input id="add-dev-mac" name="mac" placeholder="AA:BB:CC:DD:EE:FF" className="min-w-0 w-full rounded-pill border border-line-strong bg-surface text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-interactive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive disabled:border-line disabled:bg-surface disabled:text-fg-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-status-danger aria-invalid:bg-status-danger-surface/30 placeholder:text-fg-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-status-danger coarse:min-h-11 text-body h-ctl px-3" {...webmcpParamProps('Optional MAC address.')} /></PropRow>
          <div className="flex justify-end pt-1"><Button label="Tambah perangkat" type="submit" variant="secondary" size="sm" icon={<Plus aria-hidden size={16} />} /></div>
        </form>
    </Fold>
  )
}
