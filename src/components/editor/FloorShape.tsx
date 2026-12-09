import { useState } from 'react'
import { PencilRuler, Plus, SquareDashed } from '../../icons'
import { currentShape, floorAbove, floorBelow, floorOutlineError } from '../../dataFloor'
import type { Pt } from '../../geo'
import { err, h3, hint, row, sub, tools } from '../../ui'
import { Button } from './controls'
import { type EditorCtx } from './ctx'

// Bentuk lantai aktif (Floor.outline): status, ubah, samakan dengan lantai tetangga, kembali ikut denah gedung.
// Dipakai di tab Struktur (mode lantai & ruangan) dan di mode Bentuk lantai (+ alat gambar).
export default function FloorShape({ ctx }: { ctx: EditorCtx }) {
  const { building, level, floors, data, ed, tool, setTool, draft, setFloorOutline } = ctx
  const [msg, setMsg] = useState('')
  const cur = floors.find((f) => f.level === level)
  const own = !!cur?.outline
  const fmode = ed.mode === 'building' && ed.shape === 'floor'
  const near = floorBelow(building, level) ?? floorAbove(building, level)
  const nearName = near === undefined ? '' : floors.find((f) => f.level === near)?.name ?? ''
  const nearWord = near !== undefined && near < level ? 'bawah' : 'atas'
  // Terapkan bentuk baru (null = ikut denah gedung); alasan penolakan tampil di panel
  const apply = (pts: Pt[] | null) => {
    const why = pts ? floorOutlineError(data, building.id, level, pts) : null
    setMsg(why ?? '')
    if (!why) setFloorOutline(building.id, level, pts)
    return !why
  }
  return (
    <>
      <h3 className={h3}>Bentuk {cur?.name ?? 'lantai'}</h3>
      <p className={hint}>
        <strong>{own ? 'Bentuk sendiri' : 'Ikut denah gedung'}</strong>
        {own ? ' · garis putus-putus = denah gedung (selubung), bayangan = lantai di bawah.' : ' · lantai ini seluas denah gedung. Buat bentuk sendiri bila lantai ini lebih kecil atau beda bentuk (mis. podium).'}
      </p>
      <div className={tools}>
        {fmode ? (
          <Button variant="secondary" size="md" onClick={() => ed.setMode('rooms')}>Selesai</Button>
        ) : (
          <Button variant="secondary" size="md" icon={<PencilRuler aria-hidden="true" className="size-4 shrink-0" />} title="Gambar atau seret sudut bentuk lantai ini di peta" onClick={() => { ed.setMode('building'); ed.setShape('floor') }}>Ubah bentuk lantai</Button>
        )}
        <Button
          variant="secondary"
          size="md"
          disabled={near === undefined}
          title={near === undefined ? 'Gedung ini hanya punya satu lantai' : `Bentuk & posisi sama dengan ${nearName}`}
          onClick={() => apply((floors.find((f) => f.level === near)?.outline as Pt[] | undefined) ?? null)}
        >
          Samakan dengan lantai {nearWord}
        </Button>
        <Button variant="secondary" size="md" disabled={!own} title="Hapus bentuk sendiri: lantai ini seluas denah gedung lagi" onClick={() => apply(null)}>Ikuti denah gedung</Button>
      </div>
      {msg && <p className={err}>{msg}</p>}
      {fmode && (
        <>
          <div className={tools}>
            <Button variant="secondary" size="md" pressed={tool === 'brect'} icon={own ? undefined : <Plus aria-hidden="true" className="size-4 shrink-0" />} onClick={() => setTool('brect')}>{own ? 'Gambar ulang (kotak)' : 'Bentuk (kotak)'}</Button>
            <Button variant="secondary" size="md" pressed={tool === 'bpoly'} icon={own ? undefined : <Plus aria-hidden="true" className="size-4 shrink-0" />} onClick={() => setTool('bpoly')}>{own ? 'Gambar ulang (poligon)' : 'Bentuk (poligon)'}</Button>
          </div>
          {!own && (
            <div className={tools}>
              <Button variant="secondary" size="md" icon={<SquareDashed aria-hidden="true" className="size-4 shrink-0" />} title="Salin denah gedung jadi bentuk lantai ini, lalu ubah sudutnya" onClick={() => apply(currentShape(building, level))}>Mulai dari denah gedung</Button>
            </div>
          )}
          {tool === 'bpoly' && (
            <div className={row}>
              <Button variant="secondary" size="md" disabled={draft.length < 3} onClick={ed.finishPoly}>Selesai ({draft.length} titik)</Button>
              <Button variant="secondary" size="md" onClick={ed.cancelDraft}>Batal</Button>
            </div>
          )}
          <p className={hint}>
            {tool === 'brect' ? 'Klik dua sudut bentuk lantai.' : tool === 'bpoly' ? 'Klik tiap sudut. Enter atau klik dua kali = selesai.' : own ? 'Seret titik bulat = bentuk, kotak aksen = ukuran, lingkaran tengah = geser.' : 'Pilih cara membuat bentuk lantai.'}
            <small className={sub}>Bentuk harus di dalam denah gedung dan memuat semua ruangan, tangga, dan perangkat lantai ini. Ruangan tidak ikut bergeser.</small>
          </p>
        </>
      )}
    </>
  )
}
