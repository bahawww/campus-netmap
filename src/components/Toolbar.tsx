import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Selector } from '../ui'
import { useDataStore } from '../dataStore'
import { useMapStore } from '../store'
import { useEditorStable, type Tool } from '../editorStore'
import { editorActions, type EditorAction } from '../editorActions'
import type { DeviceType, LinkKind } from '../types'
import type { StairPref } from '../../server/stairCalc.ts'
import { SHAPES } from '../stairs'
import { LINKS } from './editorConsts'
import { EDIT_3D_TOOLS, useEdit3d } from './twin3dEdit'
import { Dock, NumScrub, OptionSegment, StatusToggle, ToolButton, ToolGroup } from './editor/kit'
import { getSnapBarEl, subscribeSnapBar } from './Hud'
import { cn } from '../ui/cn'
import './mapChrome.css'

const NO_FLOORS: { level: number; name: string }[] = []
const SHAPE_TOOLS: Tool[] = ['rect', 'poly', 'brect', 'bpoly']
const DEVICE_SHORT: Partial<Record<DeviceType, string>> = { ap: 'AP' }

// Opsi tangga baru: bentuk (bawaan Otomatis: dipilih dari ukuran jejak), lantai tujuan (lantai di antaranya ikut), landai. Tujuan "Otomatis" = lantai di atas (atau di bawah kalau ini lantai teratas).
function StairOptions() {
  const ed = useEditorStable()
  const level = useMapStore((s) => s.level)
  const floors = useDataStore((s) => s.data?.buildings.find((b) => b.id === useMapStore.getState().buildingId)?.floors ?? NO_FLOORS)
  const auto = [level + 1, level - 1].map((l) => floors.find((f) => f.level === l)).find(Boolean) // lantai yang dipakai bila tujuan otomatis
  return (
    <>
      <Selector label="Bentuk tangga (T = ganti)" isLabelHidden size="sm" variant="input" width={150} value={ed.stairKind} onChange={(v) => ed.setStairKind(v as StairPref)} options={SHAPES.map(([k, t]) => ({ value: k, label: `Tangga ${t.toLowerCase()}` }))} />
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
function ToolOptions({ lockAction, bmode, mobile = false }: { lockAction?: EditorAction; bmode: boolean; mobile?: boolean }) {
  const ed = useEditorStable()
  const shapeVariant = ed.tool === 'rect' || ed.tool === 'brect' ? 'rect' : 'poly'
  let body: React.ReactNode = null
  let wide = false
  if (SHAPE_TOOLS.includes(ed.tool)) {
    body = <OptionSegment label="Bentuk" size="sm" mobile={mobile} value={shapeVariant} onChange={(v) => ed.setTool(`${bmode ? 'b' : ''}${v}` as Tool)} options={[{ value: 'rect', label: 'Kotak', kbd: 'B' }, { value: 'poly', label: 'Poligon', kbd: 'P' }]} />
  } else if (ed.tool === 'device') {
    body = <OptionSegment label="Jenis perangkat" size="sm" mobile={mobile} value={ed.deviceType} onChange={(v) => ed.setTool('device', v as DeviceType)} options={DEVICES().map(([t, label, icon, n]) => ({ value: t, label: DEVICE_SHORT[t] ?? label, icon, kbd: n }))} />
  } else if (ed.tool === 'stair') {
    body = <StairOptions />
    wide = true
  } else if (ed.tool === 'door') {
    body = <NumScrub label="Lebar" ariaLabel="Lebar pintu baru" unit="m" value={ed.doorWidth} step={0.1} min={0.4} digits={1} onCommit={ed.setDoorWidth} />
  } else if (ed.tool === 'link') {
    body = <OptionSegment label="Jenis kabel baru" size="sm" mobile={mobile} value={ed.linkKind} onChange={(v) => ed.setLinkKind(v as LinkKind)} options={LINKS.map((l) => ({ value: l.id, label: l.label }))} />
  }
  const lock = !bmode && lockAction && ed.tool !== 'select' && ed.tool !== 'ruler'
  if (!body && !lock) return null
  return (
    // nm-tool-options(-m): selektor anak (shrink-0, snap-start, min-h-11 di ponsel) ada di CSS biasa karena anaknya komponen lain
    <div
      role="group"
      aria-label="Opsi alat"
      // baris sendiri di atas strip alat, bergulir horizontal; kontrol ≥44 px (input/tombol di dalamnya)
      // opsi tidak dipadatkan sampai labelnya terpotong; baris bergulir di ponsel
      className={cn(mobile ? 'nm-tool-options nm-tool-options-m' : 'nm-tool-options',
        mobile ? 'flex w-full short:w-auto min-w-0 snap-x snap-proximity items-center gap-2 overflow-x-auto px-2 py-2 no-scrollbar short:max-w-11/20 border-line border-b short:border-b-0 short:border-l'
          : cn('flex min-w-0 items-center gap-2', wide ? 'basis-full flex-wrap pt-2 border-line border-t phone:overflow-x-auto' : 'nm-tb-opt'))}
    >
      {body}
      {lock && lockAction && <StatusToggle label={lockAction.label} on={ed.toolLock} onChange={() => lockAction.run()} title={`${lockAction.hint ?? lockAction.label} (${lockAction.shortcut})`} />}
    </div>
  )
}

// Alat perangkat dari registry (id tool:device-*): jenis, nama, ikon, nomor pintasan
const DEVICES = () => editorActions().filter((a) => a.id.startsWith('tool:device-')).map((a): [DeviceType, string, NonNullable<EditorAction['icon']>, string] => [a.id.slice('tool:device-'.length) as DeviceType, a.label, a.icon!, a.shortcut ?? ''])

// Dok alat melayang di tengah bawah peta (permukaan 'dock' registry): grup alat + opsi alat aktif sebaris di dok yang sama. Wadah = container query, jadi lebar kolom tengah yang menentukan opsi satu baris atau dua.
export default function Toolbar({ side = 'top', mobile = false }: { side?: 'top' | 'bottom'; mobile?: boolean }) {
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
  const placed = new Set(['select', 'rect', 'poly', 'brect', 'bpoly', 'door', 'stair', 'void', 'split', 'link', 'ruler'])
  const extra = tools.filter((a) => !placed.has(a.id.slice('tool:'.length)))
  const btn = (id: string) => {
    const a = byId(id)
    return a ? <ToolButton key={id} icon={a.icon!} label={a.label} kbd={a.shortcut} active={ed.tool === id} disabled={!a.enabled()} mobile={mobile} onClick={a.run} /> : null
  }
  const drawIds = ['door', 'stair', 'void', 'split']
  // strip mobile: gulir alat aktif ke tampilan saat berubah
  const scrollRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const snapEl = useSyncExternalStore(subscribeSnapBar, getSnapBarEl, () => null)
  const [stackAboveSnap, setStackAboveSnap] = useState(false)
  useEffect(() => {
    if (mobile) scrollRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [ed.tool, mobile])
  const stacked = !mobile && !!snapEl && stackAboveSnap
  // Desktop: angkat Toolbar tepat di atas SnapBar (mb-12 = 40px SnapBar + 8px jeda) bila kotak horizontalnya saling bersinggungan
  useLayoutEffect(() => {
    const bar = barRef.current
    if (mobile || !bar || !snapEl) return
    const measure = () => {
      const tb = bar.getBoundingClientRect()
      const sb = snapEl.getBoundingClientRect()
      if (tb.width === 0 || sb.width === 0) { setStackAboveSnap(false); return }
      const gap = 8
      setStackAboveSnap(tb.left < sb.right + gap && tb.right + gap > sb.left)
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(bar)
    ro?.observe(snapEl)
    const dockWrap = bar.parentElement?.parentElement
    if (dockWrap) ro?.observe(dockWrap)
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [mobile, snapEl, ed.tool, ed.mode, ed.shape, ed.deviceType, ed.linkKind, ed.stairKind, ed.stairTo, ed.stairRamp, ed.toolLock, in3d])
  const dock = (
    <Dock label="Alat gambar" className={mobile ? 'w-max min-w-full flex-nowrap' : 'min-w-0 flex-wrap phone:flex-nowrap'}>
      <ToolGroup>{btn('select')}</ToolGroup>
      {!in3d && <ToolGroup>
        {shapeAct && <ToolButton icon={shapeAct.icon!} label={bmode ? bTarget : 'Ruangan'} kbd="B" hasVariants active={SHAPE_TOOLS.includes(ed.tool)} mobile={mobile} onClick={shapeAct.run} />}
        {!bmode && drawIds.map(btn)}
        {extra.map((a) => btn(a.id.slice('tool:'.length)))}
      </ToolGroup>}
      {!bmode && (
        <ToolGroup>
          {dev && <ToolButton icon={dev[2]} label="Perangkat" kbd="1–4" hasVariants active={ed.tool === 'device'} mobile={mobile} onClick={() => ed.setTool('device', ed.deviceType)} />}
          {btn('link')}
        </ToolGroup>
      )}
      <ToolGroup>{btn('ruler')}</ToolGroup>
    </Dock>
  )
  if (mobile) {
    return (
      <div className="pointer-events-none flex w-full flex-col items-center @container">
        <div className={cn('nm-map-float', 'pointer-events-auto flex w-full min-w-0 flex-col overflow-hidden short:flex-row-reverse short:items-center')}>
          <ToolOptions lockAction={lockAction} bmode={bmode} mobile />
          <div ref={scrollRef} className="w-full min-w-0 snap-x snap-proximity overflow-x-auto px-1 py-1 no-scrollbar short:flex-1">{dock}</div>
        </div>
      </div>
    )
  }
  return (
    <div className={cn('pointer-events-none flex w-full flex-col items-start @container', stacked && 'mb-12')}>
      <div
        ref={barRef}
        className={cn(
          'pointer-events-auto flex min-h-10 w-max phone:w-full max-w-full flex-wrap items-center gap-y-1 border border-line bg-surface p-1 text-fg shadow-popover phone:overflow-x-auto',
          ed.tool === 'stair' ? 'rounded-card' : 'rounded-pill',
          side === 'bottom' && 'nm-tb-bottom',
        )}
      >
        {dock}
        <ToolOptions lockAction={lockAction} bmode={bmode} />
      </div>
    </div>
  )
}
