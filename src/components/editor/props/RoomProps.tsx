import { TextInput, Selector } from '../../../ui'
import { useDataStore } from '../../../dataStore'
import { ArrowUpDown, Trash, DoorOpen, Footprints, Maximize2, RotateCw, Router as RouterIcon, Server, Waypoints, Wifi, Copy, Merge, type Icon } from '../../../icons'
import { insideNear, pointInRing, resizeToM, translate, type Pt } from '../../../geo'
import { num, pct, unit } from '../../../format'
import { resolveStoredColor } from '../../../mapPalette'
import { WALL_MAT_LABEL } from '../../../rf'
import { SHAPES, prefOf, stairInfo, stairRise, stairSpec } from '../../../stairs'
import { comfortSize, growStair, stairDims } from '../../../dataStairs'
import type { StairLayout } from '../../../../server/stairCalc.ts'
import type { DeviceType, RoomProps as RoomPropsT, WallMaterial } from '../../../types'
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
import { FLOOR_SWATCHES, joinMeta, moveToM, posM, swatchValue, STACK } from './logic'

// Tambah cepat dari Properti ruangan: perangkat ditaruh di dalam ruangan, pintu & tangga lewat alatnya
const QUICK: ['door' | 'stair' | DeviceType, Icon, string][] = [['ap', Wifi, 'AP'], ['switch', Waypoints, 'Switch'], ['router', RouterIcon, 'Router'], ['server', Server, 'Server'], ['door', DoorOpen, 'Pintu'], ['stair', Footprints, 'Tangga']]
const USES = ['Kelas', 'Laboratorium', 'Kantor', 'Ruang dosen', 'Ruang server', 'Ruang rapat', 'Aula', 'Perpustakaan', 'Gudang', 'Toilet', 'Mushola', 'Kantin']

// Ringkasan netral tangga, mis. "Otomatis: U · 20 anak tangga · tanjakan 17,5 cm · injakan 30 cm · bordes 1,2 m"
const SHAPE_LABEL = Object.fromEntries(SHAPES) as Record<string, string>
export function stairSummary(l: StairLayout): string {
  const shape = `${l.pref === 'auto' ? 'Otomatis: ' : ''}${SHAPE_LABEL[l.shape]}`
  const mid = l.landings.find((x) => x.kind === 'mid'), bordes = mid ? (mid.t1 - mid.t0) * l.lenM : 0
  const parts = l.ramp
    ? [shape, `kemiringan ${pct(l.slope * 100, 0)}`, `naik ${unit(l.rise, 'm', 2)}`]
    : [shape, `${l.risers} anak tangga`, `tanjakan ${num(l.riser * 100, 1)} cm`, `injakan ${num(l.tread * 100, 0)} cm`]
  if (bordes > 0.05) parts.push(`bordes ${unit(bordes, 'm', 1)}`)
  return parts.join(' · ')
}
// Jejak lebih besar yang nyaman dan muat (ujung bawah tetap), atau null kalau tidak perlu / tidak bisa
function growPts(pts: Pt[], p: Pick<RoomPropsT, 'shape' | 'ramp' | 'axis' | 'rev'>, rise: number, fits: (q: Pt[]) => boolean): Pt[] | null {
  const d = stairDims(pts, p), want = comfortSize(d.lenM, d.widthM, rise, prefOf(p), !!p.ramp)
  return want.lenM > d.lenM + 0.01 || want.widthM > d.widthM + 0.01 ? growStair(pts, p, want, fits, 0) : null
}

export function RoomProps({ ctx }: { ctx: EditorCtx }) {
  const { data, updateRoom, setPts, setStairRange, ed, floors, room, pts, size, c, building } = ctx
  if (!room || !pts || !size || !c) return null
  const rp = room.properties
  const isStair = rp.kind === 'stair'
  const infos = isStair ? stairInfo(data.rooms.features) : undefined
  const it = infos?.get(rp.id)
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
            options={KINDS.filter(([k]) => k !== 'stair' || isStair).map(([k, Ic, t]) => ({ value: k, label: k === 'room' ? 'Ruangan' : t, icon: Ic }))} />
        </PropSection>
        {isStair && it && (() => {
          const lv = it.levels, lo = lv[0], hi = lv[lv.length - 1]
          const spec = stairSpec(rp, room.geometry.coordinates[0], it)
          const range = (a: number, b: number) => { if (a <= b) setStairRange(rp.stair!, a, b) }
          const grow = spec && spec.layout.fit !== 'ok' && !it.absorbed && !it.fp ? growPts(pts, rp, Math.max(...segs.map((f) => stairRise(f.properties, infos?.get(f.properties.id)))), (q) => useDataStore.getState().canPlace([[rp.id, q]])) : null
          return (
            <PropSection title={lv.length < 2 ? kindLabel : `${kindLabel} ${fname(lo)} – ${fname(hi)}`}>
              {lv.length < 2 && <p className="text-caption leading-relaxed text-muted">Tangga ini baru di satu lantai. Pilih lantai tujuan di &ldquo;Sampai lantai&rdquo;.</p>}
              {it.absorbed
                ? <p className="text-caption leading-relaxed text-muted">Bagian dari tangga di sebelahnya: potongan lajur dan bordes yang menempel digabung otomatis jadi satu tangga U.</p>
                : spec && <p className="text-caption leading-relaxed text-muted">{stairSummary(spec.layout)}{it.fp ? '. Digabung otomatis dengan bordes dan lajur yang menempel.' : ''}</p>}
              {grow && <div className="flex flex-wrap gap-2"><ChipButton icon={Maximize2} label="Perbesar otomatis" onClick={() => setPts([[rp.id, grow]])} /></div>}
              <OptionSegment label="Bentuk tangga" size="sm" value={prefOf(rp)} onChange={(k) => updateRoom(rp.id, { shape: k === 'auto' ? undefined : (k as Exclude<ReturnType<typeof prefOf>, 'auto'>) })} options={SHAPES.map(([k, t]) => ({ value: k, label: t }))} />
              <OptionSegment label="Anak tangga atau landai" size="sm" value={rp.ramp ? 'ramp' : 'steps'} onChange={(k) => updateRoom(rp.id, { ramp: k === 'ramp' ? true : undefined })} options={[{ value: 'steps', label: 'Anak tangga' }, { value: 'ramp', label: 'Landai' }]} />
              <div className="grid grid-cols-2 gap-2">
                <Selector label="Dari lantai" size="sm" value={String(lo)} onChange={(v) => range(Number(v), hi)} options={floors.filter((f) => f.level <= hi).map((f) => ({ value: String(f.level), label: f.name }))} />
                <Selector label="Sampai lantai" size="sm" value={String(hi)} onChange={(v) => range(lo, Number(v))} options={floors.filter((f) => f.level >= lo).map((f) => ({ value: String(f.level), label: f.name }))} />
              </div>
              <div className="flex flex-wrap gap-2">
                <ChipButton icon={ArrowUpDown} label="Balik arah naik" onClick={() => updateRoom(rp.id, { rev: rp.rev ? undefined : true })} />
                <ChipButton icon={RotateCw} label="Putar arah tangga" onClick={() => updateRoom(rp.id, { axis: rp.axis ? undefined : true })} />
              </div>
              <p className="text-caption leading-relaxed text-muted">Jejak sama di semua lantainya: geser, ubah ukuran, atau ganti bentuk di satu lantai, lantai lain ikut.</p>
            </PropSection>
          )
        })()}
        <PropSection title="Ukuran & posisi" action="seret label untuk ubah">
          <div className="grid grid-cols-2 gap-2">
            <NumScrub label="L" ariaLabel="Lebar (m)" value={size.w} step={0.5} min={0.5} digits={2} unit="m" onCommit={(v) => setPts([[rp.id, resizeToM(pts, v, size.h)]])} />
            <NumScrub label="P" ariaLabel="Panjang (m)" value={size.h} step={0.5} min={0.5} digits={2} unit="m" onCommit={(v) => setPts([[rp.id, resizeToM(pts, size.w, v)]])} />
            <NumScrub label="X" ariaLabel="Posisi X dari sisi barat denah (m)" value={pos.x} step={0.5} digits={2} unit="m" onCommit={(v) => setPts([[rp.id, moveToM(pts, building.outline as Pt[], 'x', v)]])} />
            <NumScrub label="Y" ariaLabel="Posisi Y dari sisi selatan denah (m)" value={pos.y} step={0.5} digits={2} unit="m" onCommit={(v) => setPts([[rp.id, moveToM(pts, building.outline as Pt[], 'y', v)]])} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><NumScrub label="Sudut" ariaLabel="Putar (derajat)" value={0} step={1} unit="°" onCommit={(v) => { if (v) ed.rotate(v) }} /></div>
          </div>
          <RotateFlip />
        </PropSection>
        {!isStair && <div className={STACK}><SideLengths id={rp.id} pts={pts} locked={rp.locked} /></div>}
        <PropSection title="Koordinat" collapsible open={false}>
          <PropRow label="Bujur"><NumScrub label="" ariaLabel="Bujur (tengah)" value={c[0]} digits={7} step={0.00001} onCommit={(v) => setPts([[rp.id, translate(pts, v - c[0], 0)]])} /></PropRow>
          <PropRow label="Lintang"><NumScrub label="" ariaLabel="Lintang (tengah)" value={c[1]} digits={7} step={0.00001} onCommit={(v) => setPts([[rp.id, translate(pts, 0, v - c[1])]])} /></PropRow>
        </PropSection>
        <PropSection title="Tampilan">
          <PropRow label="Warna"><Swatches label="Warna ruangan" colors={FLOOR_SWATCHES(def)} value={resolveStoredColor(rp.color) ?? def} onChange={(h) => updateRoom(rp.id, { color: swatchValue(h, def) })} /></PropRow>
          {walled && <SwitchRow label="Tembok 3D" value={hasWalls3d(rp)} onChange={(v) => updateRoom(rp.id, { walls3d: v ? undefined : false })} />}
        </PropSection>
      </fieldset>
      <div className="border-b border-border px-4 pb-2"><SwitchRow label="Kunci" kbd="L" value={!!rp.locked} onChange={ed.toggleLock} /></div>
      {walled && !rp.locked && <>
        <PropSection title={`Tambah di ${rp.kind === 'room' ? 'ruangan' : 'koridor'} ini`}>
          <div className="flex flex-wrap gap-2">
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
          <PropRow label="Kode"><TextInput label="Kode ruangan" isLabelHidden size="sm" value={rp.code ?? ''} placeholder="mis. B.201" onChange={(v) => updateRoom(rp.id, { code: v || undefined })} /></PropRow>
          <PropRow label="Kapasitas"><NumScrub label="" ariaLabel="Kapasitas (orang)" value={rp.capacity ?? 0} min={0} onCommit={(v) => updateRoom(rp.id, { capacity: Math.round(v) || undefined })} /></PropRow>
          <PropRow label="Fungsi" htmlFor="room-use"><input id="room-use" className="min-w-0 w-full rounded-pill border border-border-strong bg-bg text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:border-border disabled:bg-surface disabled:text-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-error aria-invalid:bg-surface-error/30 placeholder:text-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-error coarse:min-h-11 text-body h-ctl px-3" list="room-uses" value={rp.use ?? ''} placeholder="pilih atau ketik" onChange={(e) => updateRoom(rp.id, { use: e.target.value || undefined })} /></PropRow>
          <datalist id="room-uses">{USES.map((u) => <option key={u} value={u} />)}</datalist>
          <Selector label="Material tembok" size="sm" value={rp.wallMat ?? ''} onChange={(v) => updateRoom(rp.id, { wallMat: (v || undefined) as WallMaterial | undefined })}
            options={[{ value: '', label: 'Bawaan (5 dB)' }, ...(Object.keys(WALL_MAT_LABEL) as WallMaterial[]).map((k) => ({ value: k, label: WALL_MAT_LABEL[k] }))]} />
        </PropSection>
        <div className={STACK}><RoomRackSection room={rp} pts={pts} data={data} onSelectDevice={(d) => ed.select([d.id])} /></div>
      </>}
      <div className={STACK}>
        <ArraySection ctx={ctx} />
        <FloorCopySection ctx={ctx} />
      </div>
      <PropSection title="Aksi">
        {!isStair && <RegRow id="room-split" />}
        <RegRow id="merge-rooms" label="Gabung dengan ruangan lain" icon={Merge} />
        <RegRow id="duplicate" icon={Copy} />
        <RegRow id="delete" danger label={isStair && segs.length > 1 ? `Hapus tangga (${segs.length} lantai)` : `Hapus ${kindLabel.toLowerCase()}`} icon={Trash} />
      </PropSection>
    </>
  )
}
