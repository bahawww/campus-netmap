import { useDataStore } from '../../dataStore'
import { useEditor, type Arrange } from '../../editorStore'
import { type DeviceType } from '../../types'
import { joinOrder, stairIndex, stairInfo, stairSpec } from '../../stairs'
import { mPerDeg, open, pointInRing, resizeToM, translate, type Pt } from '../../geo'
import { btn, check, chk, cx, err, grid2, h2, h3, hint, input, label as labelCls, row, seg, segBtn, select as selectCls, summary, tools } from '../../ui'
import { DoorOpen, Router as RouterIcon, Server, Waypoints, Wifi, type LucideIcon } from 'lucide-react'
import { DeviceInspector, DoorInspector, LinkInspector, NumField } from '../inspectors'
import { type EditorCtx } from './ctx'
import { RotateFlip, ColorPick } from './shared'
import { DEF, KINDS } from './consts'

const ARRANGE: [Arrange, string, string][] = [['left', '⇤', 'Rata kiri'], ['cx', '↔', 'Tengah horizontal'], ['right', '⇥', 'Rata kanan'], ['top', '⤒', 'Rata atas'], ['cy', '↕', 'Tengah vertikal'], ['bottom', '⤓', 'Rata bawah'], ['distH', '⇹', 'Sebar horizontal (min 3)'], ['distV', '⥮', 'Sebar vertikal (min 3)']]
// Tambah cepat dari panel ruangan: perangkat ditaruh di dalam ruangan, pintu lewat alat Pintu
const QUICK: ['door' | DeviceType, LucideIcon, string][] = [['door', DoorOpen, 'Pintu'], ['ap', Wifi, 'AP'], ['switch', Waypoints, 'Switch'], ['router', RouterIcon, 'Router'], ['server', Server, 'Server']]
// Titik di dalam ruangan dekat titik tengah; perangkat ke-n digeser 1 m ke kanan (bergantian kiri) supaya tidak bertumpuk
function insideNear(ring: Pt[], c: Pt, n: number): Pt {
  const m = mPerDeg(c[1])
  for (const k of [n, n + 1, n + 2, 0]) {
    const dx = (k % 2 ? -1 : 1) * Math.ceil(k / 2)
    const p: Pt = [c[0] + dx / m.x, c[1]]
    if (pointInRing(p, ring)) return p
  }
  return pointInRing(c, ring) ? c : ring[0]
}
export default function SelectionInspector({ ctx }: { ctx: EditorCtx }) {
  const { data, updateRoom, setPts, joinStairs, detachStair, setStairTo, flipStair, ed, selectedIds, building, floors, sel, devs, link, dev, door, room, pts, size, c, goTo } = ctx
  return (
    <>
      {selectedIds.length > 1 && (() => {
        const nDev = selectedIds.filter((id) => devs.some((f) => f.properties.id === id)).length
        const plain = sel.filter((r) => r.properties.kind !== 'stair')
        const allLocked = sel.length > 0 && sel.every((r) => r.properties.locked)
        return (
        <div>
          <h2 className={h2}>{selectedIds.length} item terpilih <small className="ml-1 text-xs text-slate-400">{[sel.length && `${sel.length} ruangan`, nDev && `${nDev} perangkat`].filter(Boolean).join(' · ')}</small></h2>
          {sel.length > 1 && <>
            <h3 className={h3}>Rata & sebar</h3>
            <div className={tools}>{ARRANGE.map(([k, ic, t]) => <button className={btn()} key={k} title={t} disabled={k.startsWith('dist') && sel.length < 3} onClick={() => ed.arrange(k)}>{ic}</button>)}</div>
            <div className={tools}>
              <button className={btn()} title="Lebar semua = lebar ruangan pertama yang dipilih" onClick={() => ed.matchSize('w')}>Samakan lebar</button>
              <button className={btn()} title="Panjang semua = panjang ruangan pertama yang dipilih" onClick={() => ed.matchSize('h')}>Samakan panjang</button>
            </div>
            <div className={tools}><button className={btn()} title="Gabungkan ruangan terpilih jadi satu (Ctrl+J). Harus satu lantai dan bersentuhan/bertumpuk" onClick={ed.mergeRooms}>⊕ Gabungkan ruangan · Ctrl+J</button></div>
          </>}
          {sel.length > 0 && <>
            <h3 className={h3}>Putar & balik</h3>
            <RotateFlip />
            <h3 className={h3}>Ubah semua ruangan terpilih</h3>
            <label className={chk}>Warna <ColorPick value={undefined} fallback={DEF.room} onChange={(c) => sel.forEach((r) => updateRoom(r.properties.id, { color: c }))} /></label>
            {plain.length > 0 && <div className={cx(seg, 'my-1 flex w-full')} role="group" aria-label="Jenis semua ruangan terpilih (tangga tidak ikut)">
              {KINDS.filter(([k]) => k !== 'stair').map(([k, Ic, t]) => <button key={k} className={cx(segBtn(plain.every((r) => r.properties.kind === k)), 'flex-1 py-1.5')} onClick={() => plain.forEach((r) => updateRoom(r.properties.id, { kind: k }))}><Ic className="mr-1 inline size-3.5 align-[-2px]" />{t}</button>)}
            </div>}
            <label className={chk}><input type="checkbox" className={check} checked={allLocked} onChange={ed.toggleLock} /> Kunci semua · L</label>
          </>}
          <div className={tools}>
            <button className={btn()} title="Ctrl+C" onClick={ed.copy}>Salin</button>
            <button className={btn()} title="Ctrl+D" disabled={!sel.length && !nDev} onClick={ed.duplicate}>Duplikat</button>
          </div>
          <button className={cx(btn('danger'), 'mt-2')} title="Delete" onClick={ed.deleteSelected}>Hapus semua terpilih</button>
        </div>
        )
      })()}
      {link && <LinkInspector link={link} />}
      {door && <DoorInspector door={door} />}
      {dev && <DeviceInspector dev={dev} />}
      {room && pts && size && c && (() => {
        const rp = room.properties
        const isStair = rp.kind === 'stair'
        const info = isStair ? stairInfo(data.rooms.features) : null
        const it = info?.get(rp.id)
        const segs = it?.segs ?? []
        const kindLabel = isStair ? (rp.flat ? 'Bordes' : rp.ramp ? 'Landai' : 'Tangga') : KINDS.find((k) => k[0] === rp.kind)![2]
        return (
        <div>
          <h2 className={h2}>{kindLabel} terpilih <small className="ml-1 text-xs text-slate-400">· {floors.find((f) => f.level === rp.level)?.name ?? rp.level}{rp.locked ? ' · 🔒 terkunci' : ''}</small></h2>
          <fieldset disabled={!!rp.locked} className="m-0 min-w-0 border-0 p-0" title={rp.locked ? 'Ruangan terkunci: buka kunci dulu (L)' : undefined}>
          <div className={row}><input className={input} value={rp.name} placeholder={isStair ? 'Nama (kosong = otomatis)' : 'Nama ruangan'} onChange={(e) => updateRoom(rp.id, { name: e.target.value })} />
            <ColorPick value={rp.color} fallback={rp.kind === 'corridor' ? DEF.corridor : DEF.room} onChange={(c) => updateRoom(rp.id, { color: c })} /></div>
          <div className={cx(seg, 'my-1 flex w-full')} role="group" aria-label="Jenis">
            {KINDS.map(([k, Ic, t]) => <button key={k} className={cx(segBtn(rp.kind === k), 'flex-1 py-1.5')} title={k === 'stair' && !isStair ? 'Jadikan tangga (lalu pilih lantai tujuan)' : t} onClick={() => { if (k !== rp.kind) updateRoom(rp.id, { kind: k }) }}><Ic className="mr-1 inline size-3.5 align-[-2px]" />{t}</button>)}
          </div>
          {isStair && info && (() => {
            const dest = it?.dest
            const fname = (lv: number) => floors.find((f) => f.level === lv)?.name ?? lv
            const flightLevels = [...new Set(segs.filter((f) => !f.properties.flat).map((f) => f.properties.level))].sort((a, b) => a - b)
            const spec = stairSpec(rp, room.geometry.coordinates[0], dest, !!it?.viaLanding)
            // segmen lajur yang sama di lantai tujuan (terdekat di urutan)
            const me = segs.findIndex((f) => f.properties.id === rp.id)
            const twin = dest === undefined ? undefined : segs.filter((f) => !f.properties.flat && f.properties.level === dest).sort((a, b) => Math.abs(segs.indexOf(a) - me) - Math.abs(segs.indexOf(b) - me))[0]
            // tangga lain di gedung ini yang sah digabung (satu pilihan per tangga)
            const others = [...stairIndex(data.rooms.features)].filter(([sid, l]) => sid !== rp.stair && l[0].properties.building === building.id && typeof joinOrder(data.rooms.features, rp.stair!, sid) !== 'string')
            const label = (l: typeof segs) => { const lv = [...new Set(l.map((f) => f.properties.level))].sort((a, b) => a - b); return `${lv.map(fname).join(' ↔ ')} · ${l.find((f) => !f.properties.flat)?.properties.name ?? 'Bordes'}${l.every((f) => f.properties.flat) ? ' (bordes)' : ''}` }
            const join = (sid: string) => { const id = stairIndex(data.rooms.features).get(sid)?.[0]?.properties.id; const err = id ? joinStairs(rp.id, id) : 'Tangga tidak ditemukan'; useEditor.setState({ notice: err ?? '' }) }
            const segKind = rp.flat ? 'flat' : rp.ramp ? 'ramp' : 'steps'
            return (
              <div className="mt-2 rounded-lg border border-orange-200 bg-orange-50/60 px-3 py-2">
                {!rp.flat && (dest === undefined
                  ? <p className={err}><b>⚠ Belum punya lantai tujuan.</b> Pilih di "Menuju lantai" di bawah, atau gabungkan dengan tangga lain.</p>
                  : <p className="mb-1 text-sm font-semibold text-orange-700">{fname(rp.level)} {dest > rp.level ? '↑ naik ke' : '↓ turun ke'} {fname(dest)}</p>)}
                {rp.flat && <p className="mb-1 text-sm font-semibold text-orange-700">Bordes{flightLevels.length ? ` · ${flightLevels.map(fname).join(' ↔ ')}` : ''}</p>}
                {spec && <p className={hint}>{rp.ramp ? `Naik ${spec.rise.toFixed(2)} m sepanjang ${spec.run.toFixed(1)} m (${((spec.rise / spec.run) * 100).toFixed(0)}%)` : `${spec.risers} anak tangga · tinggi ${(spec.riser * 100).toFixed(1)} cm · injakan ${(spec.tread * 100).toFixed(0)} cm · lajur ${spec.run.toFixed(1)} m`}{spec.warn && <><br /><b style={{ color: '#e03131' }}>⚠ {spec.warn}</b></>}</p>}
                <div className={cx(seg, 'my-1 flex w-full')} role="group" aria-label="Jenis segmen">
                  <button className={cx(segBtn(segKind === 'steps'), 'flex-1 py-1.5')} onClick={() => updateRoom(rp.id, { flat: undefined, ramp: undefined })}>Anak tangga</button>
                  <button className={cx(segBtn(segKind === 'ramp'), 'flex-1 py-1.5')} onClick={() => updateRoom(rp.id, { flat: undefined, ramp: true })}>Landai</button>
                  <button className={cx(segBtn(segKind === 'flat'), 'flex-1 py-1.5')} title="Bordes / ruang istirahat tanpa anak tangga" onClick={() => updateRoom(rp.id, { flat: true, ramp: undefined })}>Bordes</button>
                </div>
                {!rp.flat && (flightLevels.length > 2
                  ? <p className={hint}>Tangga menerus {fname(flightLevels[0])} → {fname(flightLevels[flightLevels.length - 1])}. Untuk mengubah lantainya, hapus lalu gambar ulang.</p>
                  : <label className={labelCls}>Menuju lantai
                    <select className={selectCls} value={dest ?? ''} title={dest !== undefined ? 'Segmen di lantai tujuan lama ikut pindah' : 'Segmen pasangannya dibuat di lantai yang dipilih'} onChange={(e) => { if (e.target.value !== '') setStairTo(rp.id, Number(e.target.value)) }}>
                      {dest === undefined && <option value="">(pilih lantai)</option>}
                      {floors.filter((f) => f.level !== rp.level).map((f) => <option key={f.level} value={f.level}>{f.level > rp.level ? '↑' : '↓'} {f.name}</option>)}
                    </select>
                  </label>)}
                {!rp.flat && <div className={tools}>
                  <button className={btn()} title="Tukar ujung bawah/atas (semua lajur tangga ini ikut)" onClick={() => flipStair(rp.id)}>⇅ Balik arah</button>
                  <button className={btn()} title="Putar anak tangga 90° (lari sepanjang sisi lain)" onClick={() => updateRoom(rp.id, { axis: rp.axis ? undefined : true })}>⟲ Putar anak tangga</button>
                </div>}
                {twin && <div className={tools}><button className={btn()} title={`Salin posisi, bentuk, dan arah dari segmennya di ${fname(twin.properties.level)}`} onClick={() => { setPts([[rp.id, open(twin.geometry.coordinates[0])]]); updateRoom(rp.id, { axis: twin.properties.axis, rev: twin.properties.rev }) }}>≡ Samakan bentuk dengan {fname(twin.properties.level)}</button></div>}
                <details className="group mt-2 text-xs" open={!rp.flat && dest === undefined}>
                  <summary className={summary}>Susunan tangga · {segs.length} segmen</summary>
                  <p className={hint}>Urut dari bawah ke atas. Klik untuk membuka segmen di lantainya.</p>
                  {segs.map((f) => (
                    <div className={row} key={f.properties.id}>
                      <button className={btn(f.properties.id === rp.id ? 'on' : 'default')} title="Buka segmen ini" onClick={() => goTo(f.properties.building, f.properties.level, [f.properties.id])}>{f.properties.flat ? '▭' : '☰'} {fname(f.properties.level)} · {f.properties.name || '(tanpa nama)'}</button>
                      {segs.length > 1 && <button className={btn()} title="Lepas dari tangga ini (jadi tangga sendiri)" onClick={() => detachStair(f.properties.id)}>✕</button>}
                    </div>
                  ))}
                  <label className={labelCls}>Gabungkan dengan tangga lain
                    <select className={selectCls} value="" disabled={!others.length} onChange={(e) => { if (e.target.value) join(e.target.value) }}>
                      <option value="">{others.length ? '(pilih tangga / bordes)' : '(tidak ada yang cocok)'}</option>
                      {others.map(([sid, l]) => <option key={sid} value={sid}>{label(l)}</option>)}
                    </select>
                  </label>
                </details>
              </div>
            )
          })()}
          {(rp.kind === 'room' || rp.kind === 'corridor') && !rp.locked && <>
            <h3 className={h3}>Tambah di {rp.kind === 'room' ? 'ruangan' : 'koridor'} ini</h3>
            <div className="grid grid-cols-5 gap-1">
              {QUICK.map(([t, I, text]) => (
                <button key={t} className={cx(btn('default', 'sm'), 'flex-col gap-0.5 py-1.5 text-[11px]')} title={t === 'door' ? 'Klik sisi ruangan di peta untuk menaruh pintu' : `Taruh ${text} di tengah ${rp.name || 'ruangan'} (bisa digeser sesudahnya)`} onClick={() => {
                  if (t === 'door') return ed.setTool('door')
                  const here = data.devices.features.filter((f) => f.properties.building === rp.building && f.properties.level === rp.level && pointInRing(f.geometry.coordinates as Pt, pts)).length
                  const ids = useDataStore.getState().addDevices(rp.building, rp.level, [{ type: t, pt: insideNear(pts, c, here), room: rp.name }])
                  if (ids.length) ed.select(ids)
                }}><I className="size-4" />{text}</button>
              ))}
            </div>
            <h3 className={h3}>Info ruangan</h3>
            <div className={grid2}>
              <label className={labelCls}>Kode / nomor <input className={input} value={rp.code ?? ''} placeholder="mis. B.201" onChange={(e) => updateRoom(rp.id, { code: e.target.value || undefined })} /></label>
              <label className={labelCls}>Kapasitas (orang) <input className={input} type="number" min="0" value={rp.capacity ?? ''} onChange={(e) => updateRoom(rp.id, { capacity: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
            </div>
            <label className={labelCls}>Fungsi <input className={input} list="room-uses" value={rp.use ?? ''} placeholder="pilih atau ketik" onChange={(e) => updateRoom(rp.id, { use: e.target.value || undefined })} /></label>
            <datalist id="room-uses">{['Kelas', 'Laboratorium', 'Kantor', 'Ruang dosen', 'Ruang server', 'Ruang rapat', 'Aula', 'Perpustakaan', 'Gudang', 'Toilet', 'Mushola', 'Kantin'].map((u) => <option key={u} value={u} />)}</datalist>
          </>}
          <h3 className={h3}>Ukuran</h3>
          <div className={grid2}>
            <NumField label="Lebar (m)" value={size.w} step="0.5" min="0.5" onCommit={(v) => { if (v > 0) setPts([[rp.id, resizeToM(pts, v, size.h)]]) }} />
            <NumField label="Panjang (m)" value={size.h} step="0.5" min="0.5" onCommit={(v) => { if (v > 0) setPts([[rp.id, resizeToM(pts, size.w, v)]]) }} />
          </div>
          <p className={hint}>Luas ±{(size.w * size.h).toFixed(1)} m². Enter = simpan, Esc = batal. Atau seret kotak biru di peta.</p>
          <h3 className={h3}>Putar & balik</h3>
          <RotateFlip title="Putar mengelilingi titik tengah. Pintasan: R / Shift+R = ±90°, , / . = ±15°" />
          <details className="group mt-2 text-xs">
            <summary className={summary}>Lanjutan: putar presisi & koordinat</summary>
            <div className={row} title="Putar sedikit demi sedikit">
              <button className={btn()} onClick={() => ed.rotate(-1)}>−1°</button><button className={btn()} onClick={() => ed.rotate(1)}>+1°</button>
              <input className={input} type="number" step="5" placeholder="sudut°" style={{ width: 80 }} onKeyDown={(e) => { if (e.key === 'Enter') { const v = Number(e.currentTarget.value); if (v) ed.rotate(v); e.currentTarget.value = '' } }} title="Ketik sudut lalu Enter" />
            </div>
            <div className={grid2}>
              <NumField label="Bujur (tengah)" value={c[0]} digits={7} step="0.00001" onCommit={(v) => setPts([[rp.id, translate(pts, v - c[0], 0)]])} />
              <NumField label="Lintang (tengah)" value={c[1]} digits={7} step="0.00001" onCommit={(v) => setPts([[rp.id, translate(pts, 0, v - c[1])]])} />
            </div>
          </details>
          </fieldset>
          <label className={chk}><input type="checkbox" className={check} checked={!!rp.locked} onChange={ed.toggleLock} /> Kunci (tidak bisa digeser/diubah/dihapus) · L</label>
          <button className={cx(btn('danger'), 'mt-2')} disabled={rp.locked} title={rp.locked ? 'Buka kunci dulu (L)' : isStair && !rp.flat && segs.length > 1 ? 'Delete · semua segmen tangga ini di semua lantai ikut terhapus (Ctrl+Z untuk batal)' : 'Delete'} onClick={ed.deleteSelected}>
            {isStair && !rp.flat && segs.length > 1 ? `Hapus tangga (${segs.length} segmen, semua lantai)` : `Hapus ${kindLabel.toLowerCase()}`}
          </button>
        </div>
        )
      })()}
    </>
  )
}
