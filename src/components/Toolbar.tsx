import { Selector } from '@astryxdesign/core/Selector'
import { useDataStore } from '../dataStore'
import { useMapStore } from '../store'
import { useEditorStable, type Tool } from '../editorStore'
import { editorActions, type EditorAction } from '../editorActions'
import type { DeviceType, LinkKind, StairShape } from '../types'
import { SHAPES } from '../stairs'
import { cx, floating } from '../ui'
import { LINKS } from './editorConsts'
import { EDIT_3D_TOOLS, useEdit3d } from './twin3dEdit'
import { Dock, NumScrub, OptionSegment, StatusToggle, ToolButton, ToolGroup } from './editor/kit'

const NO_FLOORS: { level: number; name: string }[] = []
const SHAPE_TOOLS: Tool[] = ['rect', 'poly', 'brect', 'bpoly']
const DEVICE_SHORT: Partial<Record<DeviceType, string>> = { ap: 'AP' }

// Opsi tangga baru: bentuk, lantai tujuan (lantai di antaranya ikut), landai. Tujuan "Otomatis" = lantai di atas (atau di bawah kalau ini lantai teratas).
function StairOptions() {
  const ed = useEditorStable()
  const level = useMapStore((s) => s.level)
  const floors = useDataStore((s) => s.data?.buildings.find((b) => b.id === useMapStore.getState().buildingId)?.floors ?? NO_FLOORS)
  const auto = [level + 1, level - 1].map((l) => floors.find((f) => f.level === l)).find(Boolean) // lantai yang dipakai bila tujuan otomatis
  return (
    <>
      <Selector label="Bentuk tangga (T = ganti)" isLabelHidden size="sm" variant="input" width={150} value={ed.stairKind} onChange={(v) => ed.setStairKind(v as StairShape)} options={SHAPES.map(([k, t]) => ({ value: k, label: `Tangga ${t.toLowerCase()}` }))} />
      <Selector
        label="Lantai tujuan tangga"
        isLabelHidden
        size="sm"
        variant="input"
        width={200}
        value={ed.stairTo === null ? 'auto' : String(ed.stairTo)}
        onChange={(v) => ed.setStairTo(v === 'auto' ? null : Number(v))}
        options={[
          { value: 'auto', label: `Tujuan: ${auto ? `${auto.level > level ? 'Naik ke' : 'Turun ke'} ${auto.name.trim()}` : 'otomatis'}` },
          ...floors.filter((f) => f.level !== level).map((f) => ({ value: String(f.level), label: `${f.level > level ? 'Naik ke' : 'Turun ke'} ${f.name.trim()}` })),
        ]}
      />
      <StatusToggle label="Landai" on={ed.stairRamp} onChange={ed.setStairRamp} title="Landai (ramp) alih-alih anak tangga" />
    </>
  )
}

// Opsi alat aktif, sebaris di dok yang sama. `wide` = selalu baris kedua.
function ToolOptions({ lockAction, bmode }: { lockAction?: EditorAction; bmode: boolean }) {
  const ed = useEditorStable()
  const shapeVariant = ed.tool === 'rect' || ed.tool === 'brect' ? 'rect' : 'poly'
  let body: React.ReactNode = null
  let wide = false
  if (SHAPE_TOOLS.includes(ed.tool)) {
    body = <OptionSegment label="Bentuk" size="sm" value={shapeVariant} onChange={(v) => ed.setTool(`${bmode ? 'b' : ''}${v}` as Tool)} options={[{ value: 'rect', label: 'Kotak', kbd: 'B' }, { value: 'poly', label: 'Poligon', kbd: 'P' }]} />
  } else if (ed.tool === 'device') {
    body = <OptionSegment label="Jenis perangkat" size="sm" value={ed.deviceType} onChange={(v) => ed.setTool('device', v as DeviceType)} options={DEVICES().map(([t, label, icon, n]) => ({ value: t, label: DEVICE_SHORT[t] ?? label, icon, kbd: n }))} />
  } else if (ed.tool === 'stair') {
    body = <StairOptions />
    wide = true
  } else if (ed.tool === 'door') {
    body = <NumScrub label="Lebar" ariaLabel="Lebar pintu baru" unit="m" value={ed.doorWidth} step={0.1} min={0.4} digits={1} onCommit={ed.setDoorWidth} />
  } else if (ed.tool === 'link') {
    body = <OptionSegment label="Jenis kabel baru" size="sm" value={ed.linkKind} onChange={(v) => ed.setLinkKind(v as LinkKind)} options={LINKS.map((l) => ({ value: l.id, label: l.label }))} />
  }
  const lock = !bmode && lockAction && ed.tool !== 'select' && ed.tool !== 'ruler' && ed.tool !== 'pin'
  if (!body && !lock) return null
  return (
    <div
      role="group"
      aria-label="Opsi alat"
      className={cx(
        'flex min-w-0 items-center gap-2 *:shrink-0', // opsi tidak dipadatkan sampai labelnya terpotong; baris bergulir di ponsel
        wide
          ? 'basis-full border-t border-(--color-border) pt-1.5 max-[700px]:overflow-x-auto'
          : '@max-[699px]:basis-full @max-[699px]:border-t @max-[699px]:border-(--color-border) @max-[699px]:pt-1.5 @min-[700px]:ml-1 @min-[700px]:border-l @min-[700px]:border-(--color-border) @min-[700px]:pl-2 max-[700px]:basis-full max-[700px]:overflow-x-auto',
      )}
    >
      {body}
      {lock && lockAction && <StatusToggle label={lockAction.label} on={ed.toolLock} onChange={() => lockAction.run()} title={`${lockAction.hint ?? lockAction.label} (${lockAction.shortcut})`} />}
    </div>
  )
}

// Alat perangkat dari registry (id tool:device-*): jenis, nama, ikon, nomor pintasan
const DEVICES = () => editorActions().filter((a) => a.id.startsWith('tool:device-')).map((a): [DeviceType, string, NonNullable<EditorAction['icon']>, string] => [a.id.slice('tool:device-'.length) as DeviceType, a.label, a.icon!, a.shortcut ?? ''])

// Dok alat melayang di tengah bawah peta (permukaan 'dock' registry): grup alat + opsi alat aktif sebaris di dok yang sama. Wadah = container query, jadi lebar kolom tengah yang menentukan opsi satu baris atau dua.
export default function Toolbar({ side = 'top' }: { side?: 'top' | 'bottom' }) {
  const ed = useEditorStable()
  const bmode = ed.mode === 'building'
  const in3d = useEdit3d((s) => s.on) // edit 3D: hanya alat yang tetap di 3D (alat gambar lain memaksa 2D)
  const all = editorActions()
  const tools = all.filter((a) => a.surfaces.includes('dock') && a.id.startsWith('tool:') && !a.id.startsWith('tool:device-') && (a.when ?? 'both') !== (bmode ? 'rooms' : 'building') && (!in3d || EDIT_3D_TOOLS.has(a.id.slice('tool:'.length) as Tool)))
  const byId = (id: string) => tools.find((a) => a.id === `tool:${id}`)
  const lockAction = all.find((a) => a.id === 'sel-tool-lock')
  const bTarget = ed.shape === 'floor' ? 'Bentuk lantai' : 'Gedung'
  const shapeTool: Tool = SHAPE_TOOLS.includes(ed.tool) ? ed.tool : bmode ? 'brect' : 'rect'
  const shapeAct = byId(shapeTool)
  const dev = DEVICES().find(([t]) => t === ed.deviceType)
  const placed = new Set(['select', 'rect', 'poly', 'brect', 'bpoly', 'door', 'stair', 'void', 'split', 'link', 'ruler', 'pin'])
  const extra = tools.filter((a) => !placed.has(a.id.slice('tool:'.length)))
  const btn = (id: string) => {
    const a = byId(id)
    return a ? <ToolButton key={id} icon={a.icon!} label={a.label} kbd={a.shortcut} active={ed.tool === id} disabled={!a.enabled()} onClick={a.run} /> : null
  }
  const drawIds = ['door', 'stair', 'void', 'split']
  return (
    <div className="@container pointer-events-none flex w-full flex-col items-center">
      <div className={cx(floating, 'pointer-events-auto flex w-max max-w-full flex-wrap items-center gap-y-1 p-1 max-[700px]:w-full max-[700px]:overflow-x-auto', side === 'bottom' && '@max-[699px]:justify-center')}>
        <Dock label="Alat gambar" className="min-w-0 flex-wrap max-[700px]:flex-nowrap">
          <ToolGroup>{btn('select')}</ToolGroup>
          {!in3d && <ToolGroup>
            {shapeAct && <ToolButton icon={shapeAct.icon!} label={bmode ? bTarget : 'Ruangan'} kbd="B" hasVariants active={SHAPE_TOOLS.includes(ed.tool)} onClick={shapeAct.run} />}
            {!bmode && drawIds.map(btn)}
            {extra.map((a) => btn(a.id.slice('tool:'.length)))}
          </ToolGroup>}
          {!bmode && (
            <ToolGroup>
              {dev && <ToolButton icon={dev[2]} label="Perangkat" kbd="1–4" hasVariants active={ed.tool === 'device'} onClick={() => ed.setTool('device', ed.deviceType)} />}
              {btn('link')}
            </ToolGroup>
          )}
          <ToolGroup>{btn('ruler')}{btn('pin')}</ToolGroup>
        </Dock>
        <ToolOptions lockAction={lockAction} bmode={bmode} />
      </div>
    </div>
  )
}
