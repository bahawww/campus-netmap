import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../../../styles/app.stylex'
import { k as kb } from '../kit/base'
import { lazy, useState } from 'react'
import { useAutoNumberOpen } from '../../../autoNumberActions'
import { arrangeItems, type Arrange } from '../../../editorStore'
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround,
  AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceAround, ArrowUpDown, Copy, LayoutGrid, Merge, MoveHorizontal, Route, Trash, type Icon,
} from '../../../icons'
import { hasWalls3d } from '../../storeys3d'
import { ChipButton, Fold, OptionSegment, PropRow, PropSection, Swatches, SwitchRow } from '../kit'
import { type EditorCtx } from '../ctx'
import { DEF, KINDS } from '../consts'
import { RotateFlip } from '../shared'
import { BulkDevice } from '../BulkDevice'
import CablingSection from '../CablingSection'
import ArraySection from '../ArraySection'
import { FloorCopySection } from '../FloorCopySection'
import { Header } from './Header'
import { RegRow } from './RegRow'
import { FLOOR_SWATCHES, narrowChips, swatchValue, stackStyles } from './logic'

// Jarang dibuka: dimuat saat lipatannya dibuka pertama kali
const AutoNumber = lazy(() => import('../AutoNumber'))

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

export function MultiProps({ ctx }: { ctx: EditorCtx }) {
  const { data, updateRoom, ed, selectedIds, sel, devs } = ctx
  const devIds = selectedIds.filter((id) => devs.some((f) => f.properties.id === id))
  const selLinks = data.links.filter((l) => selectedIds.includes(l.id))
  const plain = sel.filter((r) => r.properties.kind !== 'stair')
  const walls = sel.map((r) => r.properties).filter((r) => r.kind === 'room' || r.kind === 'corridor')
  const ar = arrangeItems(selectedIds), nAr = ar.rooms.length + ar.devices.length
  const chips = narrowChips([['ruangan', sel.map((r) => r.properties.id)], ['perangkat', devIds], ['kabel', selLinks.map((l) => l.id)]], selectedIds.length)
  const wantNum = useAutoNumberOpen((s) => s.want)
  const [numOpen, setNumOpen] = useState(false)
  if (wantNum && !numOpen) setNumOpen(true) // dibuka dari menu/palette
  const kindNow = KINDS.filter(([k]) => k !== 'stair').find(([k]) => plain.every((r) => r.properties.kind === k))?.[0] ?? ''
  return (
    <>
      <Header icon={LayoutGrid} name={`${selectedIds.length} item`} onClose={() => ed.select([])} extra={chips.length > 1 && (
        <div role="group" aria-label="Persempit pilihan" {...stylex.props(ps.narrow)}>
          {chips.map(({ name, ids, current }) => <ChipButton key={name} label={`${ids.length} ${name}`} disabled={current} onClick={() => ed.select(ids)} />)}
        </div>
      )} />
      {nAr > 1 && (
        <PropSection title="Rata & sebar">
          <div role="group" aria-label="Rata & sebar" {...stylex.props(ps.arrange)}>
            {ARRANGE.map(([k, Ic, t]) => (
              <button key={k} type="button" aria-label={t} title={t} disabled={k.startsWith('dist') && nAr < 3} onClick={() => ed.arrange(k)} {...stylex.props(ps.iconBtn, kb.colorsFast, kb.ring0)}><Ic aria-hidden {...stylex.props(kb.i16)} /></button>
            ))}
          </div>
          {sel.length > 1 && <>
            <RegRow id="match-w" icon={MoveHorizontal} />
            <RegRow id="match-h" icon={ArrowUpDown} />
          </>}
        </PropSection>
      )}
      {sel.length > 0 && (
        <PropSection title={`${sel.length} ruangan`}>
          <PropRow label="Putar">
            <RotateFlip />
          </PropRow>
          {plain.length > 0 && (
            <OptionSegment label="Jenis semua ruangan terpilih (tangga tidak ikut)" size="sm" value={kindNow} onChange={(k) => plain.forEach((r) => updateRoom(r.properties.id, { kind: k as typeof r.properties.kind }))}
              options={KINDS.filter(([k]) => k !== 'stair').map(([k, Ic, t]) => ({ value: k, label: t, icon: Ic }))} />
          )}
          <PropRow label="Warna"><Swatches label="Warna semua ruangan terpilih" colors={FLOOR_SWATCHES(DEF.room)} onChange={(h) => sel.forEach((r) => updateRoom(r.properties.id, { color: swatchValue(h, DEF.room) }))} /></PropRow>
          {walls.length > 0 && <SwitchRow label="Tembok 3D" value={walls.every(hasWalls3d)} onChange={(v) => walls.forEach((r) => updateRoom(r.id, { walls3d: v ? undefined : false }))} />}
          <SwitchRow label="Kunci semua" kbd="L" value={sel.every((r) => r.properties.locked)} onChange={ed.toggleLock} />
        </PropSection>
      )}
      <div {...stylex.props(stackStyles.stack)}>
        <BulkDevice ctx={ctx} />
        <CablingSection ctx={ctx} />
        <Fold icon={ArrowUpDown} label="Penomoran otomatis" open={numOpen} onOpenChange={setNumOpen}><AutoNumber ctx={ctx} /></Fold>
        <ArraySection ctx={ctx} />
        <FloorCopySection ctx={ctx} />
      </div>
      <PropSection title="Aksi">
        {sel.length > 1 && <RegRow id="merge-rooms" icon={Merge} />}
        {selLinks.length === 1 && <RegRow id="link-autoroute" icon={Route} />}
        <RegRow id="copy" icon={Copy} />
        <RegRow id="duplicate" icon={Copy} />
        <RegRow id="delete" danger label="Hapus semua terpilih" icon={Trash} />
      </PropSection>
    </>
  )
}

const ps = stylex.create({
  narrow: { marginTop: '0.375rem', display: 'flex', flexWrap: 'wrap', gap: '0.25rem' },
  arrange: { display: 'flex', flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'space-between' },
  iconBtn: {
    display: 'grid',
    width: { default: 30, [bp.coarse]: '2.75rem' },
    height: { default: 30, [bp.coarse]: '2.75rem' },
    flexShrink: 0,
    placeItems: 'center',
    cursor: { default: 'pointer', ':disabled': 'default' },
    borderRadius: r.ctl,
    color: c.fg,
    backgroundColor: { default: null, ':enabled:hover': { default: null, [bp.hover]: c.surface } },
    opacity: { default: null, ':disabled': 0.4 },
  },
})
