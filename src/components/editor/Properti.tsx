import { useEffect } from 'react'
import { useDataStore } from '../../dataStore'
import { useRenameFocus } from '../../inspActions'
import { useAddFloor } from '../../addFloorActions'
import { Cable, DoorOpen, Router, Server, Waypoints, Wifi, Zap } from '../../icons'
import { num } from '../../format'
import { DEVICE_FORM, DeviceInspector, DoorInspector, LinkInspector } from '../inspectors'
import { type EditorCtx } from './ctx'
import CablingSection from './CablingSection'
import ArraySection from './ArraySection'
import { FloorCopySection } from './FloorCopySection'
import { Header } from './props/Header'
import { ActionFoot } from './props/ActionFoot'
import { FloorProps } from './props/FloorProps'
import { BuildingModeProps } from './props/BuildingProps'
import { RoomProps } from './props/RoomProps'
import { MultiProps } from './props/MultiProps'
import { joinMeta, STACK } from './props/logic'

const DEV_ICON = { router: Router, switch: Waypoints, ap: Wifi, server: Server, ups: Zap, patch: Cable } as const
const DEV_LABEL = { router: 'Router', switch: 'Switch', ap: 'AP', server: 'Server', ups: 'UPS', patch: 'Patch' } as const

// Panel kanan "Properti": satu-satunya tempat mengubah sesuatu. Tanpa pilihan = lantai + gedung; ada pilihan = objek + aksinya.
export default function Properti({ ctx }: { ctx: EditorCtx }) {
  const { bmode, selectedIds, link, door, dev, room, ed, devName, floorLabel } = ctx
  // F2: isian nama ([data-rename]) ada di kepala; fokus lalu kosongkan permintaan
  const wantRename = useRenameFocus((s) => s.want)
  useEffect(() => {
    if (!wantRename) return
    const el = document.querySelector<HTMLInputElement>('[data-rename]')
    if (el && !el.closest('[inert]')) {
      el.focus()
      el.select()
      useRenameFocus.getState().clear()
      return
    }
    if (!el) return
    const raf = requestAnimationFrame(() => {
      const next = document.querySelector<HTMLInputElement>('[data-rename]')
      if (next && !next.closest('[inert]')) { next.focus(); next.select() }
      useRenameFocus.getState().clear()
    })
    return () => cancelAnimationFrame(raf)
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
    <Header icon={Cable} name="Kabel" meta={joinMeta(`${devName(link.a)} - ${devName(link.b)}`, link.kind)} onMinimize={ctx.onMinimizeProps} onClose={close} />
    <div className="border-b border-line px-4 py-3"><LinkInspector link={link} /></div>
    <ActionFoot deleteLabel="Hapus kabel" duplicate={false} />
  </>
  else if (door) content = <>
    <Header icon={DoorOpen} name="Pintu" meta={joinMeta(`${num(door.properties.width, 2)} m`, floorLabel(door))} onMinimize={ctx.onMinimizeProps} onClose={close} />
    <div className="border-b border-line px-4 py-3"><DoorInspector door={door} /></div>
    <ActionFoot deleteLabel="Hapus pintu" duplicate={false} />
  </>
  else if (dev) content = <>
    <Header icon={DEV_ICON[dev.properties.type]} name={dev.properties.name} onName={(v) => useDataStore.getState().updateDevice(dev.properties.id, { name: v })} valid={(v) => v.trim() !== ''} rename nameLabel="Nama perangkat" form={DEVICE_FORM}
      meta={joinMeta(DEV_LABEL[dev.properties.type], floorLabel(dev), dev.properties.room || 'di luar ruangan', dev.properties.ip)} onMinimize={ctx.onMinimizeProps} onClose={close} />
    <div className="border-b border-line px-4 py-3"><DeviceInspector dev={dev} /></div>
    <div className={STACK}>
      <CablingSection ctx={ctx} />
      <ArraySection ctx={ctx} />
      <FloorCopySection ctx={ctx} />
    </div>
    <ActionFoot deleteLabel="Hapus perangkat" />
  </>
  else if (room) content = <RoomProps ctx={ctx} />
  else content = <FloorProps ctx={ctx} />
  return <div aria-label="Properti" role="region" className="flex min-h-0 flex-col">{content}</div>
}
