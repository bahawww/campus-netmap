import { useState } from 'react'
import { Selector } from '@astryxdesign/core/Selector'
import { Building2, LayoutGrid, Merge, PencilRuler, Plus, SquareDashed, Trash, X } from '../../../icons'
import { sizeM, type Pt } from '../../../geo'
import { num, unit } from '../../../format'
import { resolveStoredColor } from '../../../mapPalette'
import { err, hint, input } from '../../../ui'
import type { ColumnMode, FacadeMode } from '../../../types'
import { ConfirmAction } from '../../ConfirmAction'
import { ActionRow, ChipButton, OptionSegment, PropRow, PropSection, Swatches, SwitchRow } from '../kit'
import { type EditorCtx } from '../ctx'
import { DEF } from '../consts'
import FloorShape from '../FloorShape'
import { RotateFlip } from '../shared'
import { Header } from './Header'
import { FLOOR_SWATCHES, joinMeta, swatchValue } from './logic'

// Bagian "Gedung <nama>" di Properti tanpa pilihan (mode ruangan)
export function BuildingProps({ ctx }: { ctx: EditorCtx }) {
  const { building, renameBuilding, updateBuilding, ed, setTool } = ctx
  const [more, setMore] = useState<'' | 'facade' | 'merge'>('')
  const toggle = (k: 'facade' | 'merge') => setMore(more === k ? '' : k)
  return (
    <PropSection title={`Gedung ${building.name}`}>
      <PropRow label="Nama" htmlFor="bld-name">
        <input id="bld-name" className={input} value={building.name} placeholder="Nama gedung" onChange={(e) => renameBuilding(building.id, e.target.value)} />
      </PropRow>
      <PropRow label="Warna">
        <Swatches label="Warna gedung" colors={FLOOR_SWATCHES(DEF.building)} value={resolveStoredColor(building.color) ?? DEF.building} onChange={(c) => updateBuilding(building.id, { color: swatchValue(c, DEF.building) })} />
      </PropRow>
      <div className="mt-1 flex flex-col">
        <ActionRow icon={Plus} label="Gedung baru" onClick={() => { ed.setMode('building'); setTool('brect') }} />
        <ActionRow icon={Building2} label="Ubah bentuk gedung" onClick={() => ed.setMode('building')} />
        <ActionRow icon={PencilRuler} label="Ubah bentuk lantai" onClick={() => { ed.setMode('building'); ed.setShape('floor') }} />
        <ActionRow icon={LayoutGrid} label="Fasad & kolom 3D" expanded={more === 'facade'} onClick={() => toggle('facade')} />
        {more === 'facade' && <Facade ctx={ctx} />}
        <ActionRow icon={Merge} label="Gabung atau hapus gedung" expanded={more === 'merge'} onClick={() => toggle('merge')} />
        {more === 'merge' && <MergeDelete ctx={ctx} />}
      </div>
    </PropSection>
  )
}

function Facade({ ctx }: { ctx: EditorCtx }) {
  const { building, updateBuilding } = ctx
  return (
    <div className="flex flex-col gap-1.5 py-1 pl-2">
      <Selector label="Fasad kaca 3D" size="sm" value={building.facade ?? 'auto'} onChange={(v) => updateBuilding(building.id, { facade: v === 'auto' ? undefined : (v as FacadeMode) })}
        options={[{ value: 'auto', label: 'Otomatis (gedung ≥ 3 lantai)' }, { value: 'glass', label: 'Selalu kaca' }, { value: 'none', label: 'Tanpa fasad kaca' }]} />
      <Selector label="Kolom struktur 3D" size="sm" value={building.columns ?? 'auto'} onChange={(v) => updateBuilding(building.id, { columns: v === 'auto' ? undefined : (v as ColumnMode) })}
        options={[{ value: 'auto', label: 'Otomatis (sudut & bentang)' }, { value: 'corners', label: 'Sudut utama saja' }, { value: 'none', label: 'Tanpa kolom' }]} />
      <p className={hint}>Ruangan dengan material tembok Kaca tetap dirender berkaca di 3D meski fasad gedung dimatikan.</p>
    </div>
  )
}

function MergeDelete({ ctx }: { ctx: EditorCtx }) {
  const { data, building, mergeBl, setMergeBl, mergeMsg, setMergeMsg, mergeBuildings, removeBuilding, setBuilding } = ctx
  const ids = mergeBl.filter((id) => data.buildings.some((b) => b.id === id))
  return (
    <div className="flex flex-col gap-1.5 py-1 pl-2">
      {data.buildings.length > 1 ? <>
        <p className={hint}>Centang gedung lain untuk digabung ke &ldquo;{building.name}&rdquo;. Denah harus bersentuhan; lantai selevel disatukan.</p>
        {data.buildings.filter((b) => b.id !== building.id).map((b) => (
          <SwitchRow key={b.id} label={b.name} value={mergeBl.includes(b.id)} onChange={(v) => setMergeBl(v ? [...mergeBl, b.id] : mergeBl.filter((x) => x !== b.id))} />
        ))}
        <ConfirmAction
          variant="secondary"
          size="sm"
          disabled={!ids.length}
          icon={<Merge aria-hidden="true" className="size-4 shrink-0" />}
          label={`Gabungkan ${ids.length || ''} gedung`}
          question={`Gabungkan ${ids.length} gedung ke "${building.name}"?`}
          body="Denah disatukan, lantai selevel digabung, gedung lainnya dihapus."
          confirmText="Gabungkan"
          danger
          onConfirm={() => {
            const ok = mergeBuildings(building.id, ids)
            setMergeMsg(ok ? '' : 'Gagal: denah harus bersentuhan/bertumpuk dan tidak menimpa gedung lain')
            if (ok) setMergeBl([])
          }}
        />
        {mergeMsg && <p className={err}>{mergeMsg}</p>}
      </> : <p className={hint}>Gabung butuh minimal 2 gedung.</p>}
      <ConfirmAction
        variant="ghost"
        size="sm"
        triggerClassName="w-full justify-start text-(--color-error)"
        icon={<Trash aria-hidden="true" className="size-4 shrink-0" />}
        disabled={data.buildings.length < 2}
        title={data.buildings.length < 2 ? 'Gedung terakhir tidak bisa dihapus' : undefined}
        label={`Hapus gedung “${building.name}”`}
        question={`Hapus gedung "${building.name}"?`}
        body="Beserta semua lantai, ruangan, dan perangkatnya."
        confirmText="Hapus"
        danger
        onConfirm={() => {
          const next = data.buildings.find((b) => b.id !== building.id)!
          removeBuilding(building.id)
          setBuilding(next.id)
        }}
      />
    </div>
  )
}

// Properti di mode gedung: bentuk gedung (denah, halaman dalam, putar & balik) atau bentuk lantai aktif
export function BuildingModeProps({ ctx }: { ctx: EditorCtx }) {
  const { building, floors, bsize, ed, tool, setTool, draft, renameBuilding, removeHole } = ctx
  const floorShape = ed.shape === 'floor'
  return (
    <>
      <Header icon={Building2} name={building.name} placeholder="Nama gedung" onName={(v) => renameBuilding(building.id, v)}
        meta={joinMeta(`Denah ${num(bsize.w, 1)} × ${unit(bsize.h, 'm', 1)}`, `${floors.length} lantai`)} />
      <PropSection title="Yang diubah">
        <OptionSegment label="Yang diubah" size="sm" value={floorShape ? 'floor' : 'building'} onChange={(v) => ed.setShape(v === 'floor' ? 'floor' : 'building')}
          options={[{ value: 'building', label: 'Bentuk gedung' }, { value: 'floor', label: 'Bentuk lantai' }]} />
        <ActionRow icon={X} label="Kembali ke ruangan" onClick={() => ed.setMode('rooms')} />
      </PropSection>
      {floorShape ? (
        <PropSection title="Bentuk lantai"><FloorShape ctx={ctx} /></PropSection>
      ) : (
        <>
          <PropSection title="Denah gedung">
            <p className={hint}>Ruangan dan perangkat tidak bisa keluar dari denah ini.</p>
            <PropRow label="Gedung baru">
              <ChipButton icon={Plus} label="Kotak" pressed={tool === 'brect' && !ed.holeMode} onClick={() => setTool('brect')} />
              <ChipButton icon={Plus} label="Poligon" pressed={tool === 'bpoly' && !ed.holeMode} onClick={() => setTool('bpoly')} />
            </PropRow>
            <PropRow label="Halaman dalam">
              <ChipButton icon={SquareDashed} label="Kotak" pressed={tool === 'brect' && ed.holeMode} onClick={() => ed.startHole(false)} />
              <ChipButton icon={SquareDashed} label="Poligon" pressed={tool === 'bpoly' && ed.holeMode} onClick={() => ed.startHole(true)} />
            </PropRow>
            {(tool === 'brect' || tool === 'bpoly') && <p className={hint}>
              {ed.holeMode ? 'Gambar halaman dalam (area terbuka di tengah gedung) di dalam denah gedung ini. Tidak boleh menimpa ruangan atau perangkat. ' : ''}
              {tool === 'brect' ? 'Klik dua sudut.' : 'Klik tiap sudut. Enter atau klik dua kali = selesai.'}
            </p>}
            {tool === 'bpoly' && (
              <div className="flex gap-1.5">
                <ChipButton label={`Selesai (${draft.length} titik)`} disabled={draft.length < 3} onClick={ed.finishPoly} />
                <ChipButton label="Batal" onClick={ed.cancelDraft} />
              </div>
            )}
            {(building.holes ?? []).map((h, i) => {
              const z = sizeM(h as Pt[])
              return <ActionRow key={i} icon={X} label={`Hapus halaman dalam ${i + 1} · ${num(z.w, 1)} × ${unit(z.h, 'm', 1)}`} onClick={() => removeHole(building.id, i)} />
            })}
          </PropSection>
          <PropSection title="Putar & balik">
            <RotateFlip title="Putar denah gedung (seluruh lantai ikut) mengelilingi titik tengah" />
          </PropSection>
        </>
      )}
    </>
  )
}
