import { useEffect } from 'react'
import { useDataStore } from '../../dataStore'
import { arrangeItems, type Arrange } from '../../editorStore'
import { type DeviceType, type RoomProps, type WallMaterial } from '../../types'
import { WALL_MAT_LABEL } from '../../rf'
import { SHAPES, shapeOf, stairInfo, stairSpec } from '../../stairs'
import { insideNear, pointInRing, resizeToM, translate, type Pt } from '../../geo'
import { chk, cx, err, grid2, h2, h3, hint, input, label as labelCls, row, select as selectCls, summary, tools } from '../../ui'
import { Button, Check, IconButton } from './controls'
import { Segmented } from './controls'
import {
  AlertTriangle,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  ArrowUpDown,
  DoorOpen,
  Lock,
  Merge,
  RotateCw,
  Router as RouterIcon,
  Server,
  Waypoints,
  Wifi,
  type Icon,
} from '../../icons'
import { DeviceInspector, DoorInspector, LinkInspector, NumField } from '../inspectors'
import { RoomRackSection } from '../RackSection'
import { hasWalls3d } from '../storeys3d'
import { AutoNumber } from './AutoNumber'
import { type EditorCtx } from './ctx'
import { RotateFlip, ColorPick } from './shared'
import { DEF, KINDS } from './consts'
import { resolveStoredColor } from '../../mapPalette'
import { num, pct, unit } from '../../format'
import { runAutoRoute } from '../../cableRouteActions'
import { useRenameFocus } from '../../inspActions'
import { BulkDevice } from './BulkDevice'
import { SideLengths } from './SideLengths'
import { FloorCopySection } from './FloorCopySection'
import CablingSection from './CablingSection'
import ArraySection from './ArraySection'

const ARRANGE: [Arrange, Icon, string][] = [
  ['left', AlignStartVertical, 'Rata kiri'],
  ['cx', AlignCenterVertical, 'Tengah horizontal'],
  ['right', AlignEndVertical, 'Rata kanan'],
  ['top', AlignStartHorizontal, 'Rata atas'],
  ['cy', AlignCenterHorizontal, 'Tengah vertikal'],
  ['bottom', AlignEndHorizontal, 'Rata bawah'],
  ['distH', AlignHorizontalSpaceAround, 'Sebar horizontal (min 3)'],
  ['distV', AlignVerticalSpaceAround, 'Sebar vertikal (min 3)'],
]
// Tambah cepat dari panel ruangan: perangkat ditaruh di dalam ruangan, pintu lewat alat Pintu
const QUICK: ['door' | DeviceType, Icon, string][] = [['door', DoorOpen, 'Pintu'], ['ap', Wifi, 'AP'], ['switch', Waypoints, 'Switch'], ['router', RouterIcon, 'Router'], ['server', Server, 'Server']]
// Bawaan (ada tembok) tidak disimpan
function Walls3dToggle({ label, rooms, update }: { label: string; rooms: RoomProps[]; update: (id: string, patch: Partial<RoomProps>) => void }) {
  const on = hasWalls3d(rooms[0])
  return (
    <div className="my-1">
    <p className={labelCls} aria-hidden="true">Tembok 3D</p>
    <Segmented
      label={label}
      value={rooms.every((r) => hasWalls3d(r) === on) ? (on ? 'on' : 'off') : null}
      onChange={(k) => rooms.forEach((r) => update(r.id, { walls3d: k === 'on' ? undefined : false }))}
      size="sm"
      options={[{ value: 'on', label: 'Ada' }, { value: 'off', label: 'Tanpa' }]}
    />
    </div>
  )
}

export default function SelectionInspector({ ctx }: { ctx: EditorCtx }) {
  const { data, updateRoom, setPts, setStairRange, ed, selectedIds, floors, sel, devs, link, dev, door, room, pts, size, c } = ctx
  // F2: isian nama ([data-rename]) baru ada setelah inspektor tampil, jadi fokus di sini lalu kosongkan permintaan
  const wantRename = useRenameFocus((s) => s.want)
  useEffect(() => {
    if (!wantRename) return
    const el = document.querySelector<HTMLInputElement>('[data-rename]')
    if (el) { el.focus(); el.select() }
    useRenameFocus.getState().clear()
  }, [wantRename])
  return (
    <>
      {selectedIds.length > 1 && (() => {
        const devIds = selectedIds.filter((id) => devs.some((f) => f.properties.id === id)), nDev = devIds.length
        const selLinks = data.links.filter((l) => selectedIds.includes(l.id))
        const plain = sel.filter((r) => r.properties.kind !== 'stair')
        const walls = sel.map((r) => r.properties).filter((r) => r.kind === 'room' || r.kind === 'corridor')
        const allLocked = sel.length > 0 && sel.every((r) => r.properties.locked)
        const ar = arrangeItems(selectedIds), nAr = ar.rooms.length + ar.devices.length
        return (
        <div>
          {/* Ringkasan per jenis sebaris dengan judul: klik = pilihan dipersempit ke jenis itu */}
          <div className="mt-5 mb-1 flex flex-wrap items-center gap-1">
            <h2 className={cx(h2, 'my-0 mr-1')}>{selectedIds.length} item terpilih</h2>
            {([[sel.map((r) => r.properties.id), 'ruangan'], [devIds, 'perangkat'], [selLinks.map((l) => l.id), 'kabel']] as [string[], string][]).filter(([ids]) => ids.length).map(([ids, t]) => (
              <Button key={t} variant="secondary" size="sm" title={`Pilih hanya ${t}`} disabled={ids.length === selectedIds.length} onClick={() => ed.select(ids)}>{ids.length} {t}</Button>
            ))}
          </div>
          {nAr > 1 && <>
            <h3 className={h3}>Rata &amp; sebar</h3>
            <div className="my-2 flex flex-wrap gap-1.5">
              {ARRANGE.map(([k, Ic, t]) => (
                <IconButton
                  key={k}
                  label={t}
                  variant="secondary"
                  size="md"
                  disabled={k.startsWith('dist') && nAr < 3}
                  icon={<Ic aria-hidden="true" className="size-4" />}
                  onClick={() => ed.arrange(k)}
                />
              ))}
            </div>
          </>}
          {sel.length > 1 && <>
            <div className={tools}>
              <Button variant="secondary" size="md" title="Lebar semua = lebar ruangan pertama yang dipilih" onClick={() => ed.matchSize('w')}>Samakan lebar</Button>
              <Button variant="secondary" size="md" title="Panjang semua = panjang ruangan pertama yang dipilih" onClick={() => ed.matchSize('h')}>Samakan panjang</Button>
            </div>
            <div className={tools}>
              <Button
                variant="secondary"
                size="md"
                icon={<Merge aria-hidden="true" className="size-4 shrink-0" />}
                title="Gabungkan ruangan terpilih jadi satu (Ctrl+J). Harus satu lantai dan bersentuhan/bertumpuk"
                onClick={ed.mergeRooms}
              >
                Gabungkan ruangan · Ctrl+J
              </Button>
            </div>
          </>}
          {sel.length > 0 && <>
            <h3 className={h3}>Putar &amp; balik</h3>
            <RotateFlip />
            <h3 className={h3}>Ubah semua ruangan terpilih</h3>
            <label className={chk}>Warna <ColorPick value={undefined} fallback={DEF.room} onChange={(c) => sel.forEach((r) => updateRoom(r.properties.id, { color: c }))} /></label>
            {plain.length > 0 && (
              <Segmented
                label="Jenis semua ruangan terpilih (tangga tidak ikut)"
                value={KINDS.filter(([k]) => k !== 'stair').find(([k]) => plain.every((r) => r.properties.kind === k))?.[0] ?? null}
                onChange={(k) => plain.forEach((r) => updateRoom(r.properties.id, { kind: k }))}
                size="sm"
                block
                className="my-1"
                options={KINDS.filter(([k]) => k !== 'stair').map(([k, Ic, t]) => ({
                  value: k,
                  label: t,
                  icon: <Ic aria-hidden="true" className="size-4 shrink-0" />,
                }))}
              />
            )}
            {walls.length > 0 && <Walls3dToggle label="Tembok 3D semua ruangan & koridor terpilih" rooms={walls} update={updateRoom} />}
            <Check checked={allLocked} onChange={ed.toggleLock}>Kunci semua · L</Check>
          </>}
          {selLinks.length === 1 && ( // ≥2 kabel: CablingSection
            <div className={tools}>
              <Button variant="secondary" size="md" onClick={() => runAutoRoute(selLinks.map((l) => l.id))}>Rute lewat koridor</Button>
            </div>
          )}
          <div className={tools}>
            <Button variant="secondary" size="md" title="Ctrl+C" onClick={ed.copy}>Salin</Button>
            <Button variant="secondary" size="md" title="Ctrl+D" disabled={!sel.length && !nDev} onClick={ed.duplicate}>Duplikat</Button>
          </div>
          {/* Aksi massal: satu kelompok baris tertutup (tanpa garis/jarak per bagian), tiap baris hanya tampil bila pilihan cocok */}
          <div className="mt-3 border-t border-(--color-border) pt-1 [&>details]:mt-0 [&>details]:border-t-0 [&>details]:pt-2">
            <BulkDevice ctx={ctx} />
            <CablingSection ctx={ctx} />
            <AutoNumber ctx={ctx} />
            <ArraySection ctx={ctx} />
            <FloorCopySection ctx={ctx} />
          </div>
          <Button variant="danger" size="md" className="mt-2" onClick={ed.deleteSelected}>Hapus semua terpilih</Button>
        </div>
        )
      })()}
      {link && <LinkInspector link={link} />}
      {door && <DoorInspector door={door} />}
      {dev && <DeviceInspector dev={dev} />}
      {dev && <CablingSection ctx={ctx} />}
      {room && pts && size && c && (() => {
        const rp = room.properties
        const isStair = rp.kind === 'stair'
        const info = isStair ? stairInfo(data.rooms.features) : null
        const it = info?.get(rp.id)
        const segs = it?.segs ?? []
        const kindLabel = isStair ? (rp.ramp ? 'Landai' : 'Tangga') : KINDS.find((k) => k[0] === rp.kind)![2]
        return (
        <div>
          <h2 className={h2}>
            {kindLabel} terpilih{' '}
            <small className="ml-1 inline-flex items-center gap-1 text-caption text-(--color-muted)">
              · {floors.find((f) => f.level === rp.level)?.name ?? rp.level}
              {rp.locked && (
                <>
                  <span>·</span>
                  <Lock aria-hidden="true" className="size-4 shrink-0" />
                  <span>terkunci</span>
                </>
              )}
            </small>
          </h2>
          <fieldset disabled={!!rp.locked} className="m-0 min-w-0 border-0 p-0" title={rp.locked ? 'Ruangan terkunci: buka kunci dulu (L)' : undefined}>
          <div className={row}><input className={input} data-rename aria-label="Nama ruangan" value={rp.name} placeholder={isStair ? 'Nama (kosong = otomatis)' : 'Nama ruangan'} onChange={(e) => updateRoom(rp.id, { name: e.target.value })} />
            <ColorPick value={resolveStoredColor(rp.color) ?? undefined} fallback={rp.kind === 'corridor' ? DEF.corridor : DEF.room} onChange={(c) => updateRoom(rp.id, { color: c })} /></div>
          <Segmented
            label="Jenis"
            value={rp.kind}
            onChange={(k) => { if (k !== rp.kind) updateRoom(rp.id, { kind: k }) }}
            size="sm"
            block
            className="my-1"
            options={KINDS.map(([k, Ic, t]) => ({
              value: k,
              label: t,
              icon: <Ic aria-hidden="true" className="size-4 shrink-0" />,
            }))}
          />
          {isStair && it && (() => {
            const fname = (lv: number) => floors.find((f) => f.level === lv)?.name ?? String(lv + 1)
            const lv = it.levels, lo = lv[0], hi = lv[lv.length - 1]
            const spec = stairSpec(rp, room.geometry.coordinates[0], it)
            const range = (a: number, b: number) => { if (a <= b) setStairRange(rp.stair!, a, b) }
            return (
              <div className="mt-2 rounded-card border border-(--color-warning)/35 bg-(--color-surface-warning) px-3 py-2">
                {lv.length < 2
                  ? <p className={cx(err, 'flex items-center gap-1')}><AlertTriangle aria-hidden="true" className="size-4 shrink-0" /><span><strong>Hanya di satu lantai.</strong> Atur &ldquo;Sampai lantai&rdquo; di bawah.</span></p>
                  : <p className="mb-1 text-body font-title text-(--color-warning)">{fname(lo)} – {fname(hi)}{lv.length > 2 ? ` · ${lv.length} lantai` : ''}</p>}
                {spec && (
                  <p className={hint}>
                    {rp.ramp
                      ? `Naik ${unit(spec.rise, 'm', 2)} sepanjang ${unit(spec.run, 'm', 1)} (${pct(((spec.rise / spec.run) * 100), 0)})`
                      : `${spec.risers} anak tangga per lajur · tinggi ${num((spec.riser * 100), 1)} cm · injakan ${num((spec.tread * 100), 0)} cm · lajur ${unit(spec.run, 'm', 1)}`}
                    {spec.warn && (
                      <>
                        <br />
                        <span className="inline-flex items-center gap-1 font-title text-(--color-error)">
                          <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
                          <span>{spec.warn}</span>
                        </span>
                      </>
                    )}
                  </p>
                )}
                <Segmented
                  label="Bentuk tangga"
                  value={shapeOf(rp)}
                  onChange={(k) => updateRoom(rp.id, { shape: k === 'straight' ? undefined : k })}
                  size="sm"
                  block
                  className="my-1"
                  options={SHAPES.map(([k, t]) => ({ value: k, label: t }))}
                />
                <Segmented
                  label="Anak tangga atau landai"
                  value={rp.ramp ? 'ramp' : 'steps'}
                  onChange={(k) => updateRoom(rp.id, { ramp: k === 'ramp' ? true : undefined })}
                  size="sm"
                  block
                  className="my-1"
                  options={[
                    { value: 'steps', label: 'Anak tangga' },
                    { value: 'ramp', label: 'Landai' },
                  ]}
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className={labelCls}>Dari lantai
                    <select className={selectCls} value={lo} onChange={(e) => range(Number(e.target.value), hi)}>
                      {floors.filter((f) => f.level <= hi).map((f) => <option key={f.level} value={f.level}>{f.name}</option>)}
                    </select>
                  </label>
                  <label className={labelCls}>Sampai lantai
                    <select className={selectCls} value={hi} onChange={(e) => range(lo, Number(e.target.value))}>
                      {floors.filter((f) => f.level >= lo).map((f) => <option key={f.level} value={f.level}>{f.name}</option>)}
                    </select>
                  </label>
                </div>
                <div className={tools}>
                  <Button variant="secondary" size="md" icon={<ArrowUpDown aria-hidden="true" className="size-4 shrink-0" />} title="Tukar ujung bawah/atas" onClick={() => updateRoom(rp.id, { rev: rp.rev ? undefined : true })}>Balik arah</Button>
                  <Button variant="secondary" size="md" icon={<RotateCw aria-hidden="true" className="size-4 shrink-0" />} title="Putar anak tangga 90° (lari sepanjang sisi lain)" onClick={() => updateRoom(rp.id, { axis: rp.axis ? undefined : true })}>Putar anak tangga</Button>
                </div>
                <p className={hint}>Jejak sama di semua lantainya: geser, ubah ukuran, atau ganti bentuk di satu lantai, lantai lain ikut.</p>
              </div>
            )
          })()}
          {(rp.kind === 'room' || rp.kind === 'corridor') && !rp.locked && <>
            <h3 className={h3}>Tambah di {rp.kind === 'room' ? 'ruangan' : 'koridor'} ini</h3>
            <div className="grid grid-cols-3 gap-1">
              {QUICK.map(([t, I, text]) => (
                <Button
                  key={t}
                  variant="secondary"
                  size="sm"
                  className="h-auto! flex-col gap-0.5 py-1.5 text-micro"
                  title={t === 'door' ? 'Klik sisi ruangan di peta untuk menaruh pintu' : `Taruh ${text} di tengah ${rp.name || 'ruangan'} (bisa digeser sesudahnya)`}
                  onClick={() => {
                    if (t === 'door') return ed.setTool('door')
                    const here = data.devices.features.filter((f) => f.properties.building === rp.building && f.properties.level === rp.level && pointInRing(f.geometry.coordinates as Pt, pts)).length
                    const ids = useDataStore.getState().addDevices(rp.building, rp.level, [{ type: t, pt: insideNear(pts, c, here), room: rp.name }])
                    if (ids.length) ed.select(ids)
                  }}
                >
                  <I aria-hidden="true" className="size-4" />
                  {text}
                </Button>
              ))}
            </div>
            <h3 className={h3}>Info ruangan</h3>
            <div className={grid2}>
              <label className={labelCls}>Kode / nomor <input className={input} value={rp.code ?? ''} placeholder="mis. B.201" onChange={(e) => updateRoom(rp.id, { code: e.target.value || undefined })} /></label>
              <label className={labelCls}>Kapasitas (orang) <input className={input} type="number" min="0" value={rp.capacity ?? ''} onChange={(e) => updateRoom(rp.id, { capacity: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
            </div>
            <label className={labelCls}>Fungsi <input className={input} list="room-uses" value={rp.use ?? ''} placeholder="pilih atau ketik" onChange={(e) => updateRoom(rp.id, { use: e.target.value || undefined })} /></label>
            <label className={labelCls}>Material tembok
              <select className={selectCls} value={rp.wallMat ?? ''} onChange={(e) => updateRoom(rp.id, { wallMat: (e.target.value || undefined) as WallMaterial | undefined })}>
                <option value="">Bawaan (5 dB)</option>
                {(Object.keys(WALL_MAT_LABEL) as WallMaterial[]).map((k) => <option key={k} value={k}>{WALL_MAT_LABEL[k]}</option>)}
              </select>
            </label>
            <Walls3dToggle label="Tembok 3D" rooms={[rp]} update={updateRoom} />
            <p className={hint}>Hanya tampilan 3D. Sisi yang berbagi dengan tetangga bertembok tetap terlihat.</p>
            <datalist id="room-uses">{['Kelas', 'Laboratorium', 'Kantor', 'Ruang dosen', 'Ruang server', 'Ruang rapat', 'Aula', 'Perpustakaan', 'Gudang', 'Toilet', 'Mushola', 'Kantin'].map((u) => <option key={u} value={u} />)}</datalist>
            <RoomRackSection room={rp} pts={pts} data={data} onSelectDevice={(d) => ed.select([d.id])} />
          </>}
          <h3 className={h3}>Ukuran</h3>
          <div className={grid2}>
            <NumField label="Lebar (m)" value={size.w} step="0.5" min="0.5" onCommit={(v) => { if (v > 0) setPts([[rp.id, resizeToM(pts, v, size.h)]]) }} />
            <NumField label="Panjang (m)" value={size.h} step="0.5" min="0.5" onCommit={(v) => { if (v > 0) setPts([[rp.id, resizeToM(pts, size.w, v)]]) }} />
          </div>
          <p className={hint}>Luas ±{unit((size.w * size.h), 'm', 1)}². Enter = simpan, Esc = batal. Atau seret pegangan ukuran di peta.</p>
          {!isStair && <SideLengths id={rp.id} pts={pts} locked={rp.locked} />}
          <h3 className={h3}>Putar &amp; balik</h3>
          <RotateFlip title="Putar mengelilingi titik tengah. Pintasan: R / Shift+R = ±90°, , / . = ±15°" />
          <details className="group mt-2 text-caption">
            <summary className={summary}>Lanjutan: putar presisi &amp; koordinat</summary>
            <div className={row} title="Putar sedikit demi sedikit">
              <Button variant="secondary" size="md" onClick={() => ed.rotate(-1)}>−1°</Button>
              <Button variant="secondary" size="md" onClick={() => ed.rotate(1)}>+1°</Button>
              <input className={input} aria-label="Sudut putar (derajat)" type="number" step="5" placeholder="sudut°" style={{ width: 80 }} onKeyDown={(e) => { if (e.key === 'Enter') { const v = Number(e.currentTarget.value); if (v) ed.rotate(v); e.currentTarget.value = '' } }} title="Ketik sudut lalu Enter" />
            </div>
            <div className={grid2}>
              <NumField label="Bujur (tengah)" value={c[0]} digits={7} step="0.00001" onCommit={(v) => setPts([[rp.id, translate(pts, v - c[0], 0)]])} />
              <NumField label="Lintang (tengah)" value={c[1]} digits={7} step="0.00001" onCommit={(v) => setPts([[rp.id, translate(pts, 0, v - c[1])]])} />
            </div>
          </details>
          </fieldset>
          <Check checked={!!rp.locked} onChange={ed.toggleLock}>Kunci (tidak bisa digeser/diubah/dihapus) · L</Check>
          <Button
            variant="danger"
            size="md"
            className="mt-2"
            disabled={rp.locked}
            title={rp.locked ? 'Buka kunci dulu (L)' : isStair && segs.length > 1 ? 'Hapus · salinan tangga ini di semua lantai ikut terhapus (Ctrl+Z untuk batal)' : 'Hapus'}
            onClick={ed.deleteSelected}
          >
            {isStair && segs.length > 1 ? `Hapus tangga (${segs.length} lantai)` : `Hapus ${kindLabel.toLowerCase()}`}
          </Button>
        </div>
        )
      })()}
      {selectedIds.length === 1 && (
        <div className="[&>details]:mt-2 [&>details]:border-t-0 [&>details]:pt-0">
          <ArraySection ctx={ctx} />
          <FloorCopySection ctx={ctx} />
        </div>
      )}
    </>
  )
}
