import * as stylex from '@stylexjs/stylex'
import { c } from '../../styles/app.stylex'
import { useEffect } from 'react'
import { useDataStore } from '../../dataStore'
import { useRenameFocus } from '../../inspActions'
import { useAddFloor } from '../../addFloorActions'
import { Cable, DoorOpen, Router, Server, Waypoints, Wifi, Copy, Trash } from '../../icons'
import { num } from '../../format'
import { DEVICE_FORM, DeviceInspector, DoorInspector, LinkInspector } from '../inspectors'
import { type EditorCtx } from './ctx'
import { PropSection } from './kit'
import CablingSection from './CablingSection'
import ArraySection from './ArraySection'
import { FloorCopySection } from './FloorCopySection'
import { Header } from './props/Header'
import { RegRow } from './props/RegRow'
import { FloorProps } from './props/FloorProps'
import { BuildingModeProps } from './props/BuildingProps'
import { RoomProps } from './props/RoomProps'
import { MultiProps } from './props/MultiProps'
import { joinMeta, stackStyles } from './props/logic'

const DEV_ICON = { router: Router, switch: Waypoints, ap: Wifi, server: Server } as const
const DEV_LABEL = { router: 'Router', switch: 'Switch', ap: 'AP', server: 'Server' } as const

// Panel kanan "Properti": satu-satunya tempat mengubah sesuatu. Tanpa pilihan = lantai + gedung; ada pilihan = objek + aksinya.
export default function Properti({ ctx }: { ctx: EditorCtx }) {
  const { bmode, selectedIds, link, door, dev, room, ed, devName, floorLabel } = ctx
  // F2: isian nama ([data-rename]) ada di kepala; fokus lalu kosongkan permintaan
  const wantRename = useRenameFocus((s) => s.want)
  useEffect(() => {
    if (!wantRename) return
    const el = document.querySelector<HTMLInputElement>('[data-rename]')
    if (el) { el.focus(); el.select() }
    useRenameFocus.getState().clear()
  }, [wantRename])
  // Tambah lantai dari segmen lantai: formulirnya ada di Properti tanpa pilihan
  const wantFloor = useAddFloor((s) => s.want)
  const select = ctx.select
  useEffect(() => { if (wantFloor) select([]) }, [wantFloor, select])

  const close = () => ed.select([])
  let content
  if (bmode) content = <BuildingModeProps ctx={ctx} />
  else if (selectedIds.length > 1) content = <MultiProps ctx={ctx} />
  else if (link) content = <>
    <Header icon={Cable} name="Kabel" meta={joinMeta(`${devName(link.a)} ↔ ${devName(link.b)}`, link.kind)} onClose={close} />
    <div {...stylex.props(ps.body)}><LinkInspector link={link} /></div>
    <PropSection title="Aksi"><RegRow id="delete" danger label="Hapus kabel" icon={Trash} /></PropSection>
  </>
  else if (door) content = <>
    <Header icon={DoorOpen} name="Pintu" meta={joinMeta(`${num(door.properties.width, 2)} m`, floorLabel(door))} onClose={close} />
    <div {...stylex.props(ps.body)}><DoorInspector door={door} /></div>
    <PropSection title="Aksi"><RegRow id="delete" danger label="Hapus pintu" icon={Trash} /></PropSection>
  </>
  else if (dev) content = <>
    <Header icon={DEV_ICON[dev.properties.type]} name={dev.properties.name} onName={(v) => useDataStore.getState().updateDevice(dev.properties.id, { name: v })} valid={(v) => v.trim() !== ''} rename nameLabel="Nama perangkat" form={DEVICE_FORM}
      meta={joinMeta(DEV_LABEL[dev.properties.type], floorLabel(dev), dev.properties.room || 'di luar ruangan', dev.properties.ip)} onClose={close} />
    <div {...stylex.props(ps.body)}><DeviceInspector dev={dev} /></div>
    <div {...stylex.props(stackStyles.stack)}>
      <CablingSection ctx={ctx} />
      <ArraySection ctx={ctx} />
      <FloorCopySection ctx={ctx} />
    </div>
    <PropSection title="Aksi">
      <RegRow id="duplicate" icon={Copy} />
      <RegRow id="delete" danger label="Hapus perangkat" icon={Trash} />
    </PropSection>
  </>
  else if (room) content = <RoomProps ctx={ctx} />
  else content = <FloorProps ctx={ctx} />
  return <div aria-label="Properti" role="region" {...stylex.props(ps.root)}>{content}</div>
}

const ps = stylex.create({
  body: { borderBottomWidth: 1, borderBottomStyle: 'solid', borderColor: c.border, paddingInline: '0.875rem', paddingBlock: '0.625rem' },
  root: { display: 'flex', minHeight: 0, flexDirection: 'column' },
})
