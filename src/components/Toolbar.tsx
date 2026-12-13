import { useEffect, useRef } from 'react'
import { Selector } from '@astryxdesign/core/Selector'
import { useDataStore } from '../dataStore'
import { useMapStore } from '../store'
import { useEditorStable, type Tool } from '../editorStore'
import { editorActions, type EditorAction } from '../editorActions'
import type { DeviceType, LinkKind } from '../types'
import type { StairPref } from '../../server/stairCalc.ts'
import { SHAPES } from '../stairs'
import * as stylex from '@stylexjs/stylex'
import { bp, c } from '../styles/app.stylex'
import { withClass } from '../styles/ui'
import { LINKS } from './editorConsts'
import { EDIT_3D_TOOLS, useEdit3d } from './twin3dEdit'
import { Dock, NumScrub, OptionSegment, StatusToggle, ToolButton, ToolGroup } from './editor/kit'

const NO_FLOORS: { level: number; name: string }[] = []
const SHAPE_TOOLS: Tool[] = ['rect', 'poly', 'brect', 'bpoly']
const DEVICE_SHORT: Partial<Record<DeviceType, string>> = { ap: 'AP' }

// Opsi tangga baru: bentuk (bawaan Otomatis: dipilih dari ukuran jejak), lantai tujuan (lantai di antaranya ikut), landai. Tujuan "Otomatis" = lantai di atas (atau di bawah kalau ini lantai teratas).
function StairOptions({ mobile = false }: { mobile?: boolean }) {
  const ed = useEditorStable()
  const level = useMapStore((s) => s.level)
  const floors = useDataStore((s) => s.data?.buildings.find((b) => b.id === useMapStore.getState().buildingId)?.floors ?? NO_FLOORS)
  const auto = [level + 1, level - 1].map((l) => floors.find((f) => f.level === l)).find(Boolean) // lantai yang dipakai bila tujuan otomatis
  return (
    <>
      <Selector label="Bentuk tangga (T = ganti)" isLabelHidden size={mobile ? 'md' : 'sm'} variant="input" width={150} value={ed.stairKind} onChange={(v) => ed.setStairKind(v as StairPref)} options={SHAPES.map(([k, t]) => ({ value: k, label: `Tangga ${t.toLowerCase()}` }))} />
      <Selector
        label="Lantai tujuan tangga"
        isLabelHidden
        size={mobile ? 'md' : 'sm'}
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
    body = <StairOptions mobile={mobile} />
    wide = true
  } else if (ed.tool === 'door') {
    body = <NumScrub label="Lebar" ariaLabel="Lebar pintu baru" unit="m" value={ed.doorWidth} step={0.1} min={0.4} digits={1} onCommit={ed.setDoorWidth} />
  } else if (ed.tool === 'link') {
    body = <OptionSegment label="Jenis kabel baru" size="sm" mobile={mobile} value={ed.linkKind} onChange={(v) => ed.setLinkKind(v as LinkKind)} options={LINKS.map((l) => ({ value: l.id, label: l.label }))} />
  }
  const lock = !bmode && lockAction && ed.tool !== 'select' && ed.tool !== 'ruler' && ed.tool !== 'pin'
  if (!body && !lock) return null
  return (
    // nm-tool-options(-m): selektor anak (shrink-0, snap-start, min-h-11 di ponsel) ada di CSS biasa karena anaknya komponen lain
    <div
      role="group"
      aria-label="Opsi alat"
      {...withClass(mobile ? 'nm-tool-options nm-tool-options-m' : 'nm-tool-options', stylex.props(
        // baris sendiri di atas strip alat, bergulir horizontal; kontrol ≥44 px (input/tombol di dalamnya)
        // opsi tidak dipadatkan sampai labelnya terpotong; baris bergulir di ponsel
        mobile ? s.optMobile : [s.optDesk, wide ? s.optWide : s.optNarrow],
      ))}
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
  const placed = new Set(['select', 'rect', 'poly', 'brect', 'bpoly', 'door', 'stair', 'void', 'split', 'link', 'ruler', 'pin'])
  const extra = tools.filter((a) => !placed.has(a.id.slice('tool:'.length)))
  const btn = (id: string) => {
    const a = byId(id)
    return a ? <ToolButton key={id} icon={a.icon!} label={a.label} kbd={a.shortcut} active={ed.tool === id} disabled={!a.enabled()} mobile={mobile} onClick={a.run} /> : null
  }
  const drawIds = ['door', 'stair', 'void', 'split']
  // strip mobile: gulir alat aktif ke tampilan saat berubah
  const scrollRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (mobile) scrollRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [ed.tool, mobile])
  const dock = (
    <Dock label="Alat gambar" xstyle={mobile ? s.dockMobile : s.dockDesk}>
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
      <ToolGroup>{btn('ruler')}{btn('pin')}</ToolGroup>
    </Dock>
  )
  if (mobile) {
    return (
      <div {...stylex.props(s.root)}>
        <div {...withClass('nm-map-float', stylex.props(s.floatMobile))}>
          <ToolOptions lockAction={lockAction} bmode={bmode} mobile />
          <div ref={scrollRef} {...stylex.props(s.strip)}>{dock}</div>
        </div>
      </div>
    )
  }
  return (
    <div {...stylex.props(s.root)}>
      <div {...withClass('nm-map-float', stylex.props(s.floatDesk, side === 'bottom' && s.floatBottom))}>
        {dock}
        <ToolOptions lockAction={lockAction} bmode={bmode} />
      </div>
    </div>
  )
}

const s = stylex.create({
  root: { containerType: 'inline-size', pointerEvents: 'none', display: 'flex', width: '100%', flexDirection: 'column', alignItems: 'center' },
  floatMobile: {
    pointerEvents: 'auto', display: 'flex', width: '100%', minWidth: 0, flexDirection: { default: 'column', [bp.short]: 'row-reverse' },
    overflow: 'hidden', alignItems: { default: null, [bp.short]: 'center' },
  },
  floatDesk: {
    pointerEvents: 'auto', display: 'flex', width: { default: 'max-content', '@media (width < 700px)': '100%' }, maxWidth: '100%',
    flexWrap: 'wrap', alignItems: 'center', rowGap: '0.25rem', padding: '0.25rem',
    overflowX: { default: null, '@media (width < 700px)': 'auto' },
  },
  floatBottom: { justifyContent: { default: null, '@container (width < 699px)': 'center' } },
  // [scrollbar-width:none] + ::-webkit-scrollbar hidden
  strip: {
    width: '100%', minWidth: 0, scrollSnapType: 'x proximity', overflowX: 'auto', paddingInline: '0.25rem', paddingBlock: '0.25rem',
    scrollbarWidth: 'none', '::-webkit-scrollbar': { display: 'none' }, flex: { default: null, [bp.short]: 1 },
  },
  dockMobile: { width: 'max-content', minWidth: '100%', flexWrap: 'nowrap' },
  dockDesk: { minWidth: 0, flexWrap: { default: 'wrap', '@media (width < 700px)': 'nowrap' } },
  optMobile: {
    display: 'flex', width: { default: '100%', [bp.short]: 'auto' }, minWidth: 0, scrollSnapType: 'x proximity', alignItems: 'center', gap: '0.5rem',
    overflowX: 'auto', paddingInline: '0.5rem', paddingBlock: '0.375rem', scrollbarWidth: 'none',
    maxWidth: { default: null, [bp.short]: '55%' },
    borderColor: c.border,
    borderBottomWidth: { default: 1, [bp.short]: 0 },
    borderBottomStyle: 'solid',
    borderLeftWidth: { default: null, [bp.short]: 1 },
    borderLeftStyle: { default: null, [bp.short]: 'solid' },
  },
  optDesk: { display: 'flex', minWidth: 0, alignItems: 'center', gap: '0.5rem' },
  optWide: {
    flexBasis: '100%', paddingTop: '0.375rem', borderColor: c.border, borderTopWidth: 1, borderTopStyle: 'solid',
    overflowX: { default: null, '@media (width < 700px)': 'auto' },
  },
  optNarrow: {
    flexBasis: { default: null, '@container (width < 699px)': '100%', '@media (width < 700px)': '100%' },
    paddingTop: { default: null, '@container (width < 699px)': '0.375rem' },
    paddingLeft: { default: null, '@container (width >= 700px)': '0.5rem' },
    marginLeft: { default: null, '@container (width >= 700px)': '0.25rem' },
    borderColor: c.border,
    borderTopWidth: { default: null, '@container (width < 699px)': 1 },
    borderTopStyle: { default: null, '@container (width < 699px)': 'solid' },
    borderLeftWidth: { default: null, '@container (width >= 700px)': 1 },
    borderLeftStyle: { default: null, '@container (width >= 700px)': 'solid' },
    overflowX: { default: null, '@media (width < 700px)': 'auto' },
  },
})
