import { redo, undo, useUndo } from '../collab'
import { useDataStore } from '../dataStore'
import { useMapStore } from '../store'
import { useEditorStable, type Tool } from '../editorStore'
import type { DeviceType, StairShape } from '../types'
import { SHAPES } from '../stairs'
import { cx, floating } from '../ui'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Cable, CircleHelp, MoreHorizontal, CornerDownRight, Crosshair, DoorOpen, Focus, Footprints, Frame, Hexagon, Lock, Magnet, MapPin, MousePointer2, Redo2, Router, Ruler, Scissors, Server, Square, SquareDashed, Undo2, Waypoints, Wifi, type Icon } from '../icons'

// Tombol toolbar: ikon, aktif = aksen. Nama + pintasan muncul sebagai tooltip di bawah tombol.
const tb = (on = false, toggle = false) => cx(
  'group/tb relative flex h-9 min-w-9 cursor-pointer items-center justify-center gap-2 rounded-ctl px-2 text-body font-title whitespace-nowrap transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) disabled:cursor-default disabled:opacity-35 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
  on
    ? (toggle
      ? 'bg-(--color-surface-accent) text-(--color-accent) ring-1 ring-(--color-accent)/40 ring-inset'
      : 'bg-(--color-accent-fill) text-(--color-on-fill)')
    : 'text-(--color-muted) enabled:hover:bg-(--color-surface) enabled:hover:text-(--color-fg)',
)
const tbSel = 'h-9 cursor-pointer rounded-ctl border border-(--color-border-strong) bg-(--color-bg) px-3 text-body text-(--color-fg) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:border-(--color-fg)/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) pointer-coarse:min-h-11'
const sep = <span className="mx-0.5 h-6 w-px flex-none bg-(--color-border)" />
// Dock di atas (ponsel) terpotong overflow-x-auto: tooltip tidak dipakai di sana (nama tetap ada di aria-label)
const DockBelow = createContext(false)
function Tip({ label, k }: { label: string; k?: string }) {
  if (useContext(DockBelow)) return null
  return (
    <span className="on-ink pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden -translate-x-1/2 items-center gap-2 rounded-chip bg-(--color-ink) px-2 py-1 text-caption font-title whitespace-nowrap text-(--color-on-ink) shadow-float group-hover/tb:flex group-focus-visible/tb:flex">
      {label}
      {k && <kbd className="rounded-chip bg-(--color-on-ink)/15 px-1 font-mono text-micro text-(--color-on-ink)">{k}</kbd>}
    </span>
  )
}
function TB({ icon: I, label, k, on, text, toggle, ...rest }: { icon: Icon; label: string; k?: string; on?: boolean; text?: boolean; toggle?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={tb(on, toggle)} aria-label={label} aria-pressed={on} {...rest}><I aria-hidden="true" className="size-5 shrink-0" />{text && <span>{label}</span>}<Tip label={label} k={k} /></button>
}
// Kelompok tombol dipisah garis tipis, tanpa judul (nama + pintasan ada di tooltip)
const Group = ({ children }: { children: React.ReactNode }) => <div className="flex items-center gap-0.5">{children}</div>

// Opsi tangga baru: bentuk, lantai tujuan (lantai di antaranya ikut), landai. Tujuan "Otomatis" = lantai di atas (atau di bawah kalau ini lantai teratas).
const NO_FLOORS: { level: number; name: string }[] = []
function StairOptions() {
  const ed = useEditorStable()
  const level = useMapStore((s) => s.level)
  const floors = useDataStore((s) => s.data?.buildings.find((b) => b.id === useMapStore.getState().buildingId)?.floors ?? NO_FLOORS)
  const auto = [level + 1, level - 1].map((l) => floors.find((f) => f.level === l)).find(Boolean) // lantai yang dipakai bila tujuan otomatis
  return (
    <>
      <select className={tbSel} title="Bentuk (T = ganti)" aria-label="Bentuk tangga" value={ed.stairKind} onChange={(e) => ed.setStairKind(e.target.value as StairShape)}>
        {SHAPES.map(([k, t]) => <option key={k} value={k}>Tangga {t.toLowerCase()}</option>)}
      </select>
      <select className={tbSel} title="Lantai tujuan tangga" aria-label="Lantai tujuan tangga" value={ed.stairTo ?? ''} onChange={(e) => ed.setStairTo(e.target.value === '' ? null : Number(e.target.value))}>
        <option value="">Tujuan: {auto ? `${auto.level > level ? 'Naik ke' : 'Turun ke'} ${auto.name} (otomatis)` : 'otomatis'}</option>
        {floors.filter((f) => f.level !== level).map((f) => <option key={f.level} value={f.level}>{f.level > level ? 'Naik ke' : 'Turun ke'} {f.name}</option>)}
      </select>
      <button type="button" className={tb(ed.stairRamp, true)} aria-pressed={ed.stairRamp} title="Landai (ramp) alih-alih anak tangga" onClick={() => ed.setStairRamp(!ed.stairRamp)}>Landai</button>
    </>
  )
}

// Dock editor melayang di tengah bawah peta, tepat di atas bar status (Hud). Tombol Bantu/Tampilan masuk menu "Lainnya" bila lebar area peta (container query, bukan viewport) < 1040px; di bawah ~740px dok membungkus ke baris kedua.
export default function Toolbar({ side = 'top' }: { side?: 'top' | 'bottom' }) {
  // side = posisi dock di layar: 'bottom' (desktop) membuka menu ke atas, 'top' (ponsel) ke bawah
  const below = side === 'top'
  const ed = useEditorStable()
  const past = useUndo((s) => s.canUndo)
  const future = useUndo((s) => s.canRedo)
  const [more, setMore] = useState(false)
  const dockRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!more) return
    const off = (e: MouseEvent) => { if (!dockRef.current?.contains(e.target as Node)) setMore(false) }
    document.addEventListener('mousedown', off)
    return () => document.removeEventListener('mousedown', off)
  }, [more])
  const bmode = ed.mode === 'building'
  const bTarget = ed.shape === 'floor' ? 'Bentuk lantai' : 'Gedung'
  const draw: { id: Tool; label: string; key: string; icon: Icon }[] = [
    { id: bmode ? 'brect' : 'rect', label: bmode ? `${bTarget} kotak` : 'Ruangan kotak', key: 'B', icon: Square },
    { id: bmode ? 'bpoly' : 'poly', label: bmode ? `${bTarget} poligon` : 'Ruangan poligon', key: 'P', icon: Hexagon },
    ...(bmode ? [] : [{ id: 'stair' as Tool, label: 'Tangga', key: 'T', icon: Footprints }, { id: 'void' as Tool, label: 'Void (bukaan)', key: 'O', icon: SquareDashed }, { id: 'door' as Tool, label: 'Pintu', key: 'D', icon: DoorOpen }, { id: 'split' as Tool, label: 'Potong ruangan', key: 'S', icon: Scissors }]),
  ]
  const devs: { id: DeviceType; label: string; icon: Icon }[] = [{ id: 'router', label: 'Router', icon: Router }, { id: 'switch', label: 'Switch', icon: Waypoints }, { id: 'ap', label: 'Access point', icon: Wifi }, { id: 'server', label: 'Server', icon: Server }]
  const helpers = (
    <>
      <TB icon={Crosshair} label="Snap (tahan Alt = mati sementara)" toggle k="F3" on={ed.snapOn} onClick={ed.toggleSnap} />
      <TB icon={CornerDownRight} label="Ortho 45°" toggle k="F8" on={ed.ortho} onClick={ed.toggleOrtho} />
      <TB icon={Magnet} label="Magnet tembok (perangkat & belokan kabel)" toggle on={ed.wallMagnet} onClick={ed.toggleWallMagnet} />
      <label className="group/tb relative flex items-center text-(--color-muted)">
        <select className={tbSel} title="Grid snap" aria-label="Grid snap" value={ed.grid} onChange={(e) => ed.setGrid(Number(e.target.value))}>
          {[0, 0.5, 1, 2, 5].map((g) => <option key={g} value={g}>{g ? `Grid ${g} m` : 'Grid mati'}</option>)}
        </select>
      </label>
      <TB icon={Frame} label="Mode fokus: kanvas grid + penggaris" toggle k="X" on={ed.focus} disabled={bmode} onClick={ed.toggleFocus} />
      <TB icon={Focus} label="Zoom ke pilihan / gedung" k="F" onClick={ed.requestFit} />
      <TB icon={CircleHelp} label="Bantuan & pintasan" toggle k="?" on={ed.help} onClick={() => ed.setHelp(!ed.help)} />
    </>
  )

  return (
    <DockBelow.Provider value={below}>
    <div className="@container pointer-events-none flex w-full flex-col items-center gap-1.5">
      {ed.tool === 'stair' && (
        <div className={cx(floating, 'pointer-events-auto flex w-max max-w-full flex-wrap items-center gap-1.5 p-1')}>
          <span className="px-1 text-caption font-title text-(--color-muted)">Tangga</span>
          <StairOptions />
        </div>
      )}
      <div ref={dockRef} className="pointer-events-auto relative w-max max-w-full">
      <div role="toolbar" aria-label="Alat gambar" className={cx(floating, 'flex w-max max-w-full items-center gap-0.5 p-1 max-[700px]:overflow-x-auto', !below && '@max-[740px]:flex-wrap @max-[740px]:justify-center')}>
        <Group>
          <TB icon={MousePointer2} label="Pilih" k="V" on={ed.tool === 'select'} onClick={() => ed.setTool('select')} />
          <TB icon={Ruler} label="Ukur" k="M" on={ed.tool === 'ruler'} onClick={() => ed.setTool('ruler')} />
          <TB icon={MapPin} label="Pin isu" on={ed.tool === 'pin'} onClick={() => ed.setTool('pin')} />
        </Group>
        {sep}
        <Group>
          {draw.map((t) => <TB key={t.id} icon={t.icon} label={t.label} k={t.key} on={ed.tool === t.id} onClick={() => ed.setTool(t.id)} />)}
          {!bmode && <TB icon={Lock} label="Kunci alat: tetap menggambar sesudah tiap bentuk" toggle k="Q" on={ed.toolLock} onClick={ed.toggleToolLock} />}
        </Group>
        {!bmode && <>
          {sep}
          <Group>
            {devs.map((d, i) => <TB key={d.id} icon={d.icon} label={d.label} k={String(i + 1)} on={ed.tool === 'device' && ed.deviceType === d.id} onClick={() => ed.setTool('device', d.id)} />)}
            <TB icon={Cable} label="Kabel" k="K" on={ed.tool === 'link'} onClick={() => ed.setTool('link')} />
          </Group>
        </>}
        {sep}
        <div className="hidden items-center gap-0.5 @[1040px]:flex">{helpers}{sep}</div>
        <Group>
          <TB icon={Undo2} label="Urungkan" k="Ctrl+Z" disabled={!past} onClick={() => undo()} />
          <TB icon={Redo2} label="Ulangi" k="Ctrl+Y" disabled={!future} onClick={() => redo()} />
        </Group>
        <div className="@[1040px]:hidden">
          {sep}
        </div>
        <div className="@[1040px]:hidden">
          <TB icon={MoreHorizontal} label="Lainnya: snap, ortho, grid, fokus, bantuan" toggle on={more} aria-expanded={more} aria-haspopup="true" onClick={() => setMore((v) => !v)} />
        </div>
      </div>
      {more && (
        <div
          role="group"
          aria-label="Alat bantu"
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setMore(false) } }}
          className={cx(floating, 'enter absolute right-0 z-20 flex w-max max-w-[calc(100vw-2rem)] flex-wrap items-center gap-0.5 p-1 @[1040px]:hidden', below ? 'top-full mt-2' : 'bottom-full mb-2')}
        >
          {helpers}
        </div>
      )}
      </div>
    </div>
    </DockBelow.Provider>
  )
}
