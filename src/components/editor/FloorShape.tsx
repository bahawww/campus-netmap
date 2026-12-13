import { useState } from 'react'
import { Building2, Check, Copy, PencilRuler, Plus, SquareDashed } from '../../icons'
import { currentShape, floorAbove, floorBelow, floorOutlineError } from '../../dataFloor'
import type { Pt } from '../../geo'
import * as stylex from '@stylexjs/stylex'
import { c } from '../../styles/app.stylex'
import { t } from '../../styles/ui'
import { kit } from '../../styles/kit'
import { ActionRow, ChipButton, PropRow } from './kit'
import { type EditorCtx } from './ctx'

// Bentuk lantai aktif (Floor.outline): status, ubah, samakan dengan lantai tetangga, kembali ikut denah gedung.
// Dipakai di Properti lantai (mode ruangan) dan di mode Bentuk lantai (+ alat gambar).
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
      <PropRow label="Bentuk">
        <span {...stylex.props(t.caption, s.fg)} title={own ? 'Garis putus-putus = denah gedung (selubung), bayangan = lantai di bawah.' : 'Lantai ini seluas denah gedung. Buat bentuk sendiri bila lantai ini lebih kecil atau beda bentuk (mis. podium).'}>{own ? 'Bentuk sendiri' : 'Ikut gedung'}</span>
      </PropRow>
      {/* aksi di baris sendiri: status + tombol dalam satu baris terpotong di lebar panel */}
      {fmode
        ? <ActionRow icon={Check} label="Selesai ubah bentuk" onClick={() => ed.setMode('rooms')} />
        : <ActionRow icon={PencilRuler} label="Ubah bentuk lantai" onClick={() => { ed.setMode('building'); ed.setShape('floor') }} />}
      {near !== undefined && <ActionRow icon={Copy} label={`Samakan dengan ${nearName || `lantai ${nearWord}`}`} onClick={() => apply((floors.find((f) => f.level === near)?.outline as Pt[] | undefined) ?? null)} />}
      {own && <ActionRow icon={Building2} label="Ikuti denah gedung" onClick={() => apply(null)} />}
      {msg && <p {...stylex.props(kit.err)}>{msg}</p>}
      {fmode && (
        <>
          <PropRow label={own ? 'Gambar ulang' : 'Gambar'}>
            <ChipButton icon={Plus} label="Kotak" pressed={tool === 'brect'} onClick={() => setTool('brect')} />
            <ChipButton icon={Plus} label="Poligon" pressed={tool === 'bpoly'} onClick={() => setTool('bpoly')} />
          </PropRow>
          {!own && <ActionRow icon={SquareDashed} label="Mulai dari denah gedung" onClick={() => apply(currentShape(building, level))} />}
          {tool === 'bpoly' && (
            <div {...stylex.props(s.chips)}>
              <ChipButton label={`Selesai (${draft.length} titik)`} disabled={draft.length < 3} onClick={ed.finishPoly} />
              <ChipButton label="Batal" onClick={ed.cancelDraft} />
            </div>
          )}
          <p {...stylex.props(kit.hint)}>
            {tool === 'brect' ? 'Klik dua sudut bentuk lantai.' : tool === 'bpoly' ? 'Klik tiap sudut. Enter atau klik dua kali = selesai.' : own ? 'Seret titik bulat = bentuk, kotak aksen = ukuran, lingkaran tengah = geser.' : 'Pilih cara membuat bentuk lantai.'}
            {' '}Bentuk harus di dalam denah gedung dan memuat semua ruangan, tangga, dan perangkat lantai ini. Ruangan tidak ikut bergeser.
          </p>
        </>
      )}
    </>
  )
}

const s = stylex.create({
  fg: { color: c.fg },
  chips: { display: 'flex', gap: '0.375rem' },
})
