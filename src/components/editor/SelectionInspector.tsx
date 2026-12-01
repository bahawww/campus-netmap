import { useMemo } from 'react'
import { usePeerSelections, type PeerInfo } from '../../collab'
import { useDataStore } from '../../dataStore'
import { type Arrange } from '../../editorStore'
import { type DeviceType } from '../../types'
import { SHAPES, shapeOf, stairInfo, stairSpec } from '../../stairs'
import { insideNear, pointInRing, resizeToM, translate, type Pt } from '../../geo'
import { check, chk, cx, err, grid2, h2, h3, hint, input, label as labelCls, row, select as selectCls, summary, tools } from '../../ui'
import { Button, IconButton } from '../ui/Button'
import { Segmented } from '../ui/Segmented'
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
import { type EditorCtx } from './ctx'
import { RotateFlip, ColorPick } from './shared'
import { DEF, KINDS } from './consts'
import { resolveStoredColor } from '../../mapPalette'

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
export default function SelectionInspector({ ctx }: { ctx: EditorCtx }) {
  const { data, updateRoom, setPts, setStairRange, ed, selectedIds, floors, sel, devs, link, dev, door, room, pts, size, c } = ctx
  const peerSelections = usePeerSelections()
  // Gabungkan rekan lain yang memilih salah satu id terpilih kita (unik per peer)
  const conflictPeers = useMemo(() => {
    const byId = new Map<number, PeerInfo>()
    for (const id of selectedIds) {
      for (const p of peerSelections.get(id) ?? []) byId.set(p.id, p)
    }
    return [...byId.values()]
  }, [selectedIds, peerSelections])
  return (
    <>
      {conflictPeers.length > 0 && (
        <div
          role="status"
          className="mb-2 flex flex-wrap items-center gap-1.5 rounded-ctl border border-(--color-warning)/40 bg-(--color-surface-warning) px-2.5 py-1.5 text-caption text-(--color-fg)"
        >
          <span>Sedang diedit juga oleh</span>
          {conflictPeers.map((p, i) => (
            <span key={p.id} className="inline-flex items-center gap-1 font-title">
              <span
                aria-hidden="true"
                className="inline-block size-2 shrink-0 rounded-full"
                style={{ backgroundColor: p.user.color }}
              />
              <span>{p.user.name}{i < conflictPeers.length - 1 ? ',' : ''}</span>
            </span>
          ))}
        </div>
      )}
      {selectedIds.length > 1 && (() => {
        const nDev = selectedIds.filter((id) => devs.some((f) => f.properties.id === id)).length
        const plain = sel.filter((r) => r.properties.kind !== 'stair')
        const allLocked = sel.length > 0 && sel.every((r) => r.properties.locked)
        return (
        <div>
          <h2 className={h2}>{selectedIds.length} item terpilih <small className="ml-1 text-caption text-(--color-muted)">{[sel.length && `${sel.length} ruangan`, nDev && `${nDev} perangkat`].filter(Boolean).join(' · ')}</small></h2>
          {sel.length > 1 && <>
            <h3 className={h3}>Rata &amp; sebar</h3>
            <div className="my-2 flex flex-wrap gap-1.5">
              {ARRANGE.map(([k, Ic, t]) => (
                <IconButton
                  key={k}
                  label={t}
                  variant="secondary"
                  size="md"
                  disabled={k.startsWith('dist') && sel.length < 3}
                  icon={<Ic aria-hidden="true" className="size-4" />}
                  onClick={() => ed.arrange(k)}
                />
              ))}
            </div>
            <div className={tools}>
              <Button variant="secondary" size="md" title="Lebar semua = lebar ruangan pertama yang dipilih" onClick={() => ed.matchSize('w')}>Samakan lebar</Button>
              <Button variant="secondary" size="md" title="Panjang semua = panjang ruangan pertama yang dipilih" onClick={() => ed.matchSize('h')}>Samakan panjang</Button>
            </div>
            <div className={tools}>
              <Button
                variant="secondary"
                size="md"
                icon={<Merge aria-hidden="true" className="size-3.5 shrink-0" />}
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
                  label: <><Ic aria-hidden="true" className="size-3.5" />{t}</>,
                }))}
              />
            )}
            <label className={chk}><input type="checkbox" className={check} checked={allLocked} onChange={ed.toggleLock} /> Kunci semua · L</label>
          </>}
          <div className={tools}>
            <Button variant="secondary" size="md" title="Ctrl+C" onClick={ed.copy}>Salin</Button>
            <Button variant="secondary" size="md" title="Ctrl+D" disabled={!sel.length && !nDev} onClick={ed.duplicate}>Duplikat</Button>
          </div>
          <Button variant="danger" size="md" className="mt-2" title="Delete" onClick={ed.deleteSelected}>Hapus semua terpilih</Button>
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
                  <Lock aria-hidden="true" className="size-3 shrink-0" />
                  <span>terkunci</span>
                </>
              )}
            </small>
          </h2>
          <fieldset disabled={!!rp.locked} className="m-0 min-w-0 border-0 p-0" title={rp.locked ? 'Ruangan terkunci: buka kunci dulu (L)' : undefined}>
          <div className={row}><input className={input} aria-label="Nama ruangan" value={rp.name} placeholder={isStair ? 'Nama (kosong = otomatis)' : 'Nama ruangan'} onChange={(e) => updateRoom(rp.id, { name: e.target.value })} />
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
              label: <><Ic aria-hidden="true" className="size-3.5" />{t}</>,
              title: k === 'stair' && !isStair ? 'Jadikan tangga (lalu pilih lantai tujuan)' : t,
            }))}
          />
          {isStair && it && (() => {
            const fname = (lv: number) => floors.find((f) => f.level === lv)?.name ?? String(lv + 1)
            const lv = it.levels, lo = lv[0], hi = lv[lv.length - 1]
            const spec = stairSpec(rp, room.geometry.coordinates[0], it)
            const range = (a: number, b: number) => { if (a <= b) setStairRange(rp.stair!, a, b) }
            return (
              <div className="mt-2 rounded-ctl border border-(--color-warning)/35 bg-(--color-surface-warning) px-3 py-2">
                {lv.length < 2
                  ? <p className={cx(err, 'flex items-center gap-1')}><AlertTriangle aria-hidden="true" className="size-3.5 shrink-0" /><span><strong>Hanya di satu lantai.</strong> Atur &ldquo;Sampai lantai&rdquo; di bawah.</span></p>
                  : <p className="mb-1 text-body font-title text-(--color-warning)">{fname(lo)} – {fname(hi)}{lv.length > 2 ? ` · ${lv.length} lantai` : ''}</p>}
                {spec && (
                  <p className={hint}>
                    {rp.ramp
                      ? `Naik ${spec.rise.toFixed(2)} m sepanjang ${spec.run.toFixed(1)} m (${((spec.rise / spec.run) * 100).toFixed(0)}%)`
                      : `${spec.risers} anak tangga per lajur · tinggi ${(spec.riser * 100).toFixed(1)} cm · injakan ${(spec.tread * 100).toFixed(0)} cm · lajur ${spec.run.toFixed(1)} m`}
                    {spec.warn && (
                      <>
                        <br />
                        <span className="inline-flex items-center gap-1 font-title text-(--color-error)">
                          <AlertTriangle aria-hidden="true" className="size-3.5 shrink-0" />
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
                  <Button variant="secondary" size="md" icon={<ArrowUpDown aria-hidden="true" className="size-3.5 shrink-0" />} title="Tukar ujung bawah/atas" onClick={() => updateRoom(rp.id, { rev: rp.rev ? undefined : true })}>Balik arah</Button>
                  <Button variant="secondary" size="md" icon={<RotateCw aria-hidden="true" className="size-3.5 shrink-0" />} title="Putar anak tangga 90° (lari sepanjang sisi lain)" onClick={() => updateRoom(rp.id, { axis: rp.axis ? undefined : true })}>Putar anak tangga</Button>
                </div>
                <p className={hint}>Jejak sama di semua lantainya: geser, ubah ukuran, atau ganti bentuk di satu lantai, lantai lain ikut.</p>
              </div>
            )
          })()}
          {(rp.kind === 'room' || rp.kind === 'corridor') && !rp.locked && <>
            <h3 className={h3}>Tambah di {rp.kind === 'room' ? 'ruangan' : 'koridor'} ini</h3>
            <div className="grid grid-cols-5 gap-1">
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
            <datalist id="room-uses">{['Kelas', 'Laboratorium', 'Kantor', 'Ruang dosen', 'Ruang server', 'Ruang rapat', 'Aula', 'Perpustakaan', 'Gudang', 'Toilet', 'Mushola', 'Kantin'].map((u) => <option key={u} value={u} />)}</datalist>
          </>}
          <h3 className={h3}>Ukuran</h3>
          <div className={grid2}>
            <NumField label="Lebar (m)" value={size.w} step="0.5" min="0.5" onCommit={(v) => { if (v > 0) setPts([[rp.id, resizeToM(pts, v, size.h)]]) }} />
            <NumField label="Panjang (m)" value={size.h} step="0.5" min="0.5" onCommit={(v) => { if (v > 0) setPts([[rp.id, resizeToM(pts, size.w, v)]]) }} />
          </div>
          <p className={hint}>Luas ±{(size.w * size.h).toFixed(1)} m². Enter = simpan, Esc = batal. Atau seret pegangan ukuran di peta.</p>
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
          <label className={chk}><input type="checkbox" className={check} checked={!!rp.locked} onChange={ed.toggleLock} /> Kunci (tidak bisa digeser/diubah/dihapus) · L</label>
          <Button
            variant="danger"
            size="md"
            className="mt-2"
            disabled={rp.locked}
            title={rp.locked ? 'Buka kunci dulu (L)' : isStair && segs.length > 1 ? 'Delete · salinan tangga ini di semua lantai ikut terhapus (Ctrl+Z untuk batal)' : 'Delete'}
            onClick={ed.deleteSelected}
          >
            {isStair && segs.length > 1 ? `Hapus tangga (${segs.length} lantai)` : `Hapus ${kindLabel.toLowerCase()}`}
          </Button>
        </div>
        )
      })()}
    </>
  )
}
