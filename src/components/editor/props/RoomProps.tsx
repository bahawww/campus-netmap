import { Selector } from '@astryxdesign/core/Selector'
import { useDataStore } from '../../../dataStore'
import { AlertTriangle, ArrowUpDown, DoorOpen, Footprints, RotateCw, Router as RouterIcon, Server, Waypoints, Wifi, type Icon } from '../../../icons'
import { insideNear, pointInRing, resizeToM, translate, type Pt } from '../../../geo'
import { num, pct, unit } from '../../../format'
import { resolveStoredColor } from '../../../mapPalette'
import { WALL_MAT_LABEL } from '../../../rf'
import { SHAPES, shapeOf, stairInfo, stairSpec } from '../../../stairs'
import { cx, err, hint, input } from '../../../ui'
import type { DeviceType, WallMaterial } from '../../../types'
import { RoomRackSection } from '../../RackSection'
import { hasWalls3d } from '../../storeys3d'
import { ChipButton, NumScrub, OptionSegment, PropRow, PropSection, Swatches, SwitchRow } from '../kit'
import { type EditorCtx } from '../ctx'
import { DEF, KINDS } from '../consts'
import { RotateFlip } from '../shared'
import { SideLengths } from '../SideLengths'
import ArraySection from '../ArraySection'
import { FloorCopySection } from '../FloorCopySection'
import { Header } from './Header'
import { RegRow } from './RegRow'
import { FLOOR_SWATCHES, joinMeta, moveToM, posM, swatchValue } from './logic'

// Tambah cepat dari Properti ruangan: perangkat ditaruh di dalam ruangan, pintu & tangga lewat alatnya
const QUICK: ['door' | 'stair' | DeviceType, Icon, string][] = [['ap', Wifi, 'AP'], ['switch', Waypoints, 'Switch'], ['router', RouterIcon, 'Router'], ['server', Server, 'Server'], ['door', DoorOpen, 'Pintu'], ['stair', Footprints, 'Tangga']]
const USES = ['Kelas', 'Laboratorium', 'Kantor', 'Ruang dosen', 'Ruang server', 'Ruang rapat', 'Aula', 'Perpustakaan', 'Gudang', 'Toilet', 'Mushola', 'Kantin']

export function RoomProps({ ctx }: { ctx: EditorCtx }) {
  const { data, updateRoom, setPts, setStairRange, ed, floors, room, pts, size, c, building } = ctx
  if (!room || !pts || !size || !c) return null
  const rp = room.properties
  const isStair = rp.kind === 'stair'
  const it = isStair ? stairInfo(data.rooms.features).get(rp.id) : undefined
  const segs = it?.segs ?? []
  const kindLabel = isStair ? (rp.ramp ? 'Landai' : 'Tangga') : KINDS.find((k) => k[0] === rp.kind)![2]
  const fname = (lv: number) => floors.find((f) => f.level === lv)?.name ?? String(lv + 1)
  const inside = data.devices.features.filter((f) => f.properties.building === rp.building && f.properties.level === rp.level && pointInRing(f.geometry.coordinates as Pt, pts))
  const nAp = inside.filter((f) => f.properties.type === 'ap').length
  const walled = rp.kind === 'room' || rp.kind === 'corridor'
  const pos = posM(pts, building.outline as Pt[])
  const def = rp.kind === 'corridor' ? DEF.corridor : DEF.room
  const KindIcon = KINDS.find((k) => k[0] === rp.kind)?.[1] ?? Footprints
  return (
    <>
      <Header
        icon={KindIcon}
        name={rp.name}
        placeholder={isStair ? 'Nama (kosong = otomatis)' : 'Nama ruangan'}
        onName={rp.locked ? undefined : (v) => updateRoom(rp.id, { name: v })}
        rename
        nameLabel={isStair ? `Nama ${kindLabel.toLowerCase()}` : 'Nama ruangan'}
        meta={joinMeta(kindLabel, fname(rp.level), `${num(size.w * size.h, 1)} m²`, nAp > 0 && `${nAp} AP`, rp.locked && 'terkunci')}
        onClose={() => ed.select([])}
      />
      <fieldset disabled={!!rp.locked} className="m-0 min-w-0 border-0 p-0" title={rp.locked ? 'Ruangan terkunci: buka kunci dulu (L)' : undefined}>
        <PropSection title="Jenis">
          <OptionSegment label="Jenis" size="sm" value={rp.kind} onChange={(k) => { if (k !== rp.kind) updateRoom(rp.id, { kind: k as typeof rp.kind }) }}
            options={KINDS.filter(([k]) => k !== 'stair' || isStair).map(([k, Ic, t]) => ({ value: k, label: t, icon: Ic }))} />
        </PropSection>
        {isStair && it && (() => {
          const lv = it.levels, lo = lv[0], hi = lv[lv.length - 1]
          const spec = stairSpec(rp, room.geometry.coordinates[0], it)
          const range = (a: number, b: number) => { if (a <= b) setStairRange(rp.stair!, a, b) }
          return (
            <PropSection title={lv.length < 2 ? kindLabel : `${kindLabel} ${fname(lo)} – ${fname(hi)}`}>
              {lv.length < 2 && <p className={cx(err, 'flex items-center gap-1')}><AlertTriangle aria-hidden className="size-4 shrink-0" /><span><strong>Hanya di satu lantai.</strong> Atur &ldquo;Sampai&rdquo; di bawah.</span></p>}
              {spec && <p className={hint}>
                {rp.ramp
                  ? `Naik ${unit(spec.rise, 'm', 2)} sepanjang ${unit(spec.run, 'm', 1)} (${pct((spec.rise / spec.run) * 100, 0)})`
                  : `${spec.risers} anak tangga per lajur · tinggi ${num(spec.riser * 100, 1)} cm · injakan ${num(spec.tread * 100, 0)} cm · lajur ${unit(spec.run, 'm', 1)}`}
                {spec.warn && <span className="mt-0.5 flex items-center gap-1 font-title text-(--color-error)"><AlertTriangle aria-hidden className="size-4 shrink-0" />{spec.warn}</span>}
              </p>}
              <OptionSegment label="Bentuk tangga" size="sm" value={shapeOf(rp)} onChange={(k) => updateRoom(rp.id, { shape: k === 'straight' ? undefined : (k as ReturnType<typeof shapeOf>) })} options={SHAPES.map(([k, t]) => ({ value: k, label: t }))} />
              <OptionSegment label="Anak tangga atau landai" size="sm" value={rp.ramp ? 'ramp' : 'steps'} onChange={(k) => updateRoom(rp.id, { ramp: k === 'ramp' ? true : undefined })} options={[{ value: 'steps', label: 'Anak tangga' }, { value: 'ramp', label: 'Landai' }]} />
              <div className="grid grid-cols-2 gap-1.5">
                <Selector label="Dari lantai" size="sm" value={String(lo)} onChange={(v) => range(Number(v), hi)} options={floors.filter((f) => f.level <= hi).map((f) => ({ value: String(f.level), label: f.name }))} />
                <Selector label="Sampai lantai" size="sm" value={String(hi)} onChange={(v) => range(lo, Number(v))} options={floors.filter((f) => f.level >= lo).map((f) => ({ value: String(f.level), label: f.name }))} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                <ChipButton icon={ArrowUpDown} label="Balik arah" onClick={() => updateRoom(rp.id, { rev: rp.rev ? undefined : true })} />
                <ChipButton icon={RotateCw} label="Putar anak tangga" onClick={() => updateRoom(rp.id, { axis: rp.axis ? undefined : true })} />
              </div>
              <p className={hint}>Jejak sama di semua lantainya: geser, ubah ukuran, atau ganti bentuk di satu lantai, lantai lain ikut.</p>
            </PropSection>
          )
        })()}
        <PropSection title="Ukuran & posisi" action="seret label untuk ubah">
          <div className="grid grid-cols-2 gap-1.5">
            <NumScrub label="L" ariaLabel="Lebar (m)" value={size.w} step={0.5} min={0.5} digits={2} unit="m" onCommit={(v) => setPts([[rp.id, resizeToM(pts, v, size.h)]])} />
            <NumScrub label="P" ariaLabel="Panjang (m)" value={size.h} step={0.5} min={0.5} digits={2} unit="m" onCommit={(v) => setPts([[rp.id, resizeToM(pts, size.w, v)]])} />
            <NumScrub label="X" ariaLabel="Posisi X dari sisi barat denah (m)" value={pos.x} step={0.5} digits={2} unit="m" onCommit={(v) => setPts([[rp.id, moveToM(pts, building.outline as Pt[], 'x', v)]])} />
            <NumScrub label="Y" ariaLabel="Posisi Y dari sisi selatan denah (m)" value={pos.y} step={0.5} digits={2} unit="m" onCommit={(v) => setPts([[rp.id, moveToM(pts, building.outline as Pt[], 'y', v)]])} />
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-[120px] shrink-0"><NumScrub label="Sudut" ariaLabel="Putar (derajat)" value={0} step={1} unit="°" onCommit={(v) => { if (v) ed.rotate(v) }} /></div>
            <RotateFlip />
          </div>
        </PropSection>
        {!isStair && <div className="border-b border-(--color-border) px-3.5 py-1"><SideLengths id={rp.id} pts={pts} locked={rp.locked} /></div>}
        <PropSection title="Koordinat" collapsible open={false}>
          <PropRow label="Bujur"><NumScrub label="" ariaLabel="Bujur (tengah)" value={c[0]} digits={7} step={0.00001} onCommit={(v) => setPts([[rp.id, translate(pts, v - c[0], 0)]])} /></PropRow>
          <PropRow label="Lintang"><NumScrub label="" ariaLabel="Lintang (tengah)" value={c[1]} digits={7} step={0.00001} onCommit={(v) => setPts([[rp.id, translate(pts, 0, v - c[1])]])} /></PropRow>
        </PropSection>
        <PropSection title="Tampilan">
          <PropRow label="Warna"><Swatches label="Warna ruangan" colors={FLOOR_SWATCHES(def)} value={resolveStoredColor(rp.color) ?? def} onChange={(h) => updateRoom(rp.id, { color: swatchValue(h, def) })} /></PropRow>
          {walled && <SwitchRow label="Tembok 3D" value={hasWalls3d(rp)} onChange={(v) => updateRoom(rp.id, { walls3d: v ? undefined : false })} />}
        </PropSection>
      </fieldset>
      <div className="border-b border-(--color-border) px-3.5 pb-2"><SwitchRow label="Kunci" kbd="L" value={!!rp.locked} onChange={ed.toggleLock} /></div>
      {walled && !rp.locked && <>
        <PropSection title={`Tambah di ${rp.kind === 'room' ? 'ruangan' : 'koridor'} ini`}>
          <div className="flex flex-wrap gap-1.5">
            {QUICK.map(([t, I, text]) => (
              <ChipButton key={t} icon={I} label={text} onClick={() => {
                if (t === 'door' || t === 'stair') return ed.setTool(t)
                const ids = useDataStore.getState().addDevices(rp.building, rp.level, [{ type: t, pt: insideNear(pts, c, inside.length), room: rp.name }])
                if (ids.length) ed.select(ids)
              }} />
            ))}
          </div>
        </PropSection>
        <PropSection title="Info ruangan" collapsible open={false}>
          <PropRow label="Kode" htmlFor="room-code"><input id="room-code" className={input} value={rp.code ?? ''} placeholder="mis. B.201" onChange={(e) => updateRoom(rp.id, { code: e.target.value || undefined })} /></PropRow>
          <PropRow label="Kapasitas" htmlFor="room-cap"><input id="room-cap" className={input} type="number" min="0" value={rp.capacity ?? ''} onChange={(e) => updateRoom(rp.id, { capacity: e.target.value === '' ? undefined : Number(e.target.value) })} /></PropRow>
          <PropRow label="Fungsi" htmlFor="room-use"><input id="room-use" className={input} list="room-uses" value={rp.use ?? ''} placeholder="pilih atau ketik" onChange={(e) => updateRoom(rp.id, { use: e.target.value || undefined })} /></PropRow>
          <datalist id="room-uses">{USES.map((u) => <option key={u} value={u} />)}</datalist>
          <Selector label="Material tembok" size="sm" value={rp.wallMat ?? ''} onChange={(v) => updateRoom(rp.id, { wallMat: (v || undefined) as WallMaterial | undefined })}
            options={[{ value: '', label: 'Bawaan (5 dB)' }, ...(Object.keys(WALL_MAT_LABEL) as WallMaterial[]).map((k) => ({ value: k, label: WALL_MAT_LABEL[k] }))]} />
        </PropSection>
        <div className="border-b border-(--color-border) px-3.5 py-1"><RoomRackSection room={rp} pts={pts} data={data} onSelectDevice={(d) => ed.select([d.id])} /></div>
      </>}
      <div className="border-b border-(--color-border) px-3.5 py-1">
        <ArraySection ctx={ctx} />
        <FloorCopySection ctx={ctx} />
      </div>
      <PropSection title="Aksi">
        {!isStair && <RegRow id="room-split" />}
        <RegRow id="merge-rooms" label="Gabung dengan ruangan lain" />
        <RegRow id="duplicate" />
        <RegRow id="delete" danger label={isStair && segs.length > 1 ? `Hapus tangga (${segs.length} lantai)` : `Hapus ${kindLabel.toLowerCase()}`} />
      </PropSection>
    </>
  )
}
