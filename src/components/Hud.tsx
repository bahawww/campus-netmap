import { useMemo, useSyncExternalStore } from 'react'
import { CircleAlert, Crosshair, Keyboard, Lock, Magnet, Maximize2, Minus, MousePointer2, Move, Plus } from '../icons'
import { BrickWall, Grid3x3 } from '../icons'
import { IconButton } from '../ui'
import { StatusToggle } from './editor/kit'
import { useEditorMap } from './editor/editorHost'
import { useSync } from '../collab'
import { useEditor, usePointer } from '../editorStore'
import { useDataStore } from '../dataStore'
import { bbox, mPerDeg, type Pt } from '../geo'
import { FLOAT } from './mapFloat'
import './mapChrome.css'
import { useMapStore } from '../store'
import { unit } from '../format'
import { toolHint } from '../editorTools'
import { cn } from '../ui/cn'

// Kalimat panduan sesuai alat dan langkah yang sedang berjalan
function hint(ed: ReturnType<typeof useEditor.getState>, nSel: number): string {
  const n = ed.draft.length
  // muat satu baris di 1280–1920; rincian lengkap ada di bantuan (?)
  switch (ed.tool) {
    case 'stair': return n ? 'Klik lagi di titik sama / Enter = ukuran pas, atau klik sudut seberang, Esc batal' : toolHint('tool:stair')
    case 'void': return n ? 'Klik sudut seberang void, Esc batal' : toolHint('tool:void')
    case 'rect': case 'brect':
      return n ? 'Sudut seberang, ketik 5x3 Enter, Shift persegi, Esc batal' : ed.tool === 'brect' && ed.shape === 'floor' ? 'Klik sudut pertama bentuk lantai, snap sudut/tengah' : toolHint(`tool:${ed.tool}`)
    case 'poly': case 'bpoly':
      return n ? `Titik ${n + 1}: klik/ketik 4 atau 4a90, ${n >= 3 ? 'Enter selesai, ' : ''}Backspace undo` : toolHint(`tool:${ed.tool}`)
    case 'split': return n ? 'Klik akhir garis belah, ketik 4 atau 4a90, Esc batal' : toolHint('tool:split')
    case 'door': return toolHint('tool:door')
    case 'device': return toolHint(`tool:device-${ed.deviceType}`)
    case 'link': return ed.linkFrom ? 'Klik tujuan, Shift+klik banyak kabel, klik asal selesai' : toolHint('tool:link')
    case 'ruler': return n === 1 ? 'Klik titik kedua, atau ketik jarak lalu Enter' : toolHint('tool:ruler')
    default:
      return ed.mode === 'building' ? (ed.shape === 'floor' ? 'Bentuk lantai: seret handle, B/P gambar ulang, F zoom' : 'Mode gedung: seret handle denah, klik gedung lain, F zoom')
        : nSel ? `${nSel} terpilih, panah geser, R putar, L kunci, Delete hapus` : toolHint('tool:select')
  }
}

// Versi sentuh (ponsel): tanpa kata Klik/Esc/Enter/Shift, tanpa pintasan keyboard
function hintTouch(ed: ReturnType<typeof useEditor.getState>, nSel: number): string {
  const n = ed.draft.length
  switch (ed.tool) {
    case 'stair': return n ? 'Ketuk Taruh di sini untuk ukuran pas, atau ketuk sudut seberang' : 'Ketuk ujung bawah tangga'
    case 'void': return n ? 'Ketuk sudut seberang void' : 'Ketuk sudut pertama void'
    case 'rect': case 'brect':
      return n ? 'Ketuk sudut seberang, atau ketik ukuran 5x3' : ed.tool === 'brect' && ed.shape === 'floor' ? 'Ketuk sudut pertama bentuk lantai' : 'Ketuk sudut pertama ruangan'
    case 'poly': case 'bpoly': return n ? `Ketuk titik ${n + 1}, atau ketik panjang 4 atau 4a90` : 'Ketuk titik pertama poligon'
    case 'split': return n ? 'Ketuk ujung garis belah' : 'Ketuk awal garis belah'
    case 'door': return 'Ketuk sisi ruangan untuk menaruh pintu'
    case 'device': return `Ketuk peta untuk menaruh ${ed.deviceType}`
    case 'link': return ed.linkFrom ? 'Ketuk perangkat tujuan kabel' : 'Ketuk perangkat asal kabel'
    case 'ruler': return n === 1 ? 'Ketuk titik kedua, atau ketik jarak' : 'Ketuk titik pertama untuk mengukur'
    default:
      if (ed.mode === 'building') return ed.shape === 'floor' ? 'Seret handle bentuk lantai, selesai lewat Properti' : 'Seret handle denah, ketuk gedung lain, kembali lewat Properti'
      return nSel ? `${nSel} terpilih, seret untuk geser` : ed.multiTap ? 'Ketuk objek untuk menambah ke pilihan' : 'Ketuk objek untuk memilih'
  }
}

// Tombol langkah gambar sentuh: pemanggil fungsi store yang sama dengan Enter (finishPoly), Backspace (popDraft), Esc (cancelDraft)
type Step = { label: string; disabled?: boolean; primary?: boolean; run: () => void }
type Ed = ReturnType<typeof useEditor.getState>
function touchSteps(ed: Ed): Step[] {
  const n = ed.draft.length
  if (ed.tool === 'link' && ed.linkFrom) return [
    { label: 'Selesai kabel', primary: true, run: () => { ed.setMultiTap(false); ed.cancelDraft() } },
    { label: 'Batal', run: () => ed.cancelDraft() },
  ]
  if (!n) return []
  if (ed.tool === 'poly' || ed.tool === 'bpoly') return [
    { label: 'Undo titik', run: () => { ed.setNumInput(''); ed.popDraft() } },
    // ukuran yang sudah diketik dijadikan titik dulu (seperti Enter), lalu bentuk ditutup
    { label: 'Buat', primary: true, disabled: n < 3, run: () => { if (useEditor.getState().numInput) useEditor.getState().commitTyped(); useEditor.getState().finishPoly() } },
    { label: 'Batal', run: () => ed.cancelDraft() },
  ]
  if (ed.tool === 'split' || ed.tool === 'ruler') return [
    { label: 'Undo titik', run: () => { ed.setNumInput(''); ed.popDraft() } },
    { label: 'Batal', run: () => ed.cancelDraft() },
  ]
  if (ed.tool === 'stair') return [
    { label: 'Taruh di sini', primary: true, run: () => useEditor.getState().finishPoly() }, // tangga ukuran pas di titik pertama
    { label: 'Batal', run: () => ed.cancelDraft() },
  ]
  return [{ label: 'Batal', run: () => ed.cancelDraft() }] // rect, brect, void: baru satu sudut
}
// Alat yang menerima ukuran ketikan (sama dengan daftar di editorStore.typeKey)
const NUMERIC = ['rect', 'brect', 'stair', 'void', 'poly', 'bpoly', 'ruler', 'split']
const RECT = ['rect', 'brect', 'stair', 'void']

const GRIDS = [0, 0.5, 1, 2, 5]
const nextGrid = (g: number) => GRIDS[(GRIDS.indexOf(g) + 1) % GRIDS.length]
const fmtGrid = (g: number) => unit(g, 'm', g % 1 ? 1 : 0)

// Bilah status satu baris di bawah dok: petunjuk alat aktif di kiri; kanan = sakelar Snap, Grid (klik bergilir), Ortho, Magnet, lalu bantuan
export default function Hud({ mobile = false }: { mobile?: boolean }) {
  const ed = useEditor()
  const p = usePointer((s) => s.p)
  const sync = useSync((s) => s.status)
  const nSel = ed.selectedIds.length
  // Mode fokus: posisi kursor dalam meter dari pojok kiri-bawah gedung (titik nol penggaris), bukan lintang/bujur
  const buildingId = useMapStore((s) => s.buildingId)
  const outline = useDataStore((s) => s.data?.buildings.find((b) => b.id === buildingId)?.outline) as Pt[] | undefined
  const local = ed.focus && p && outline?.length ? (() => { const b = bbox(outline), m = mPerDeg((b.minY + b.maxY) / 2); return [(p[0] - b.minX) * m.x, (p[1] - b.minY) * m.y] })() : null
  const text = mobile ? hintTouch(ed, nSel) : hint(ed, nSel)
  const steps = mobile ? touchSteps(ed) : []
  const typed = mobile && NUMERIC.includes(ed.tool) && ed.draft.length > 0 // ukuran diketik lewat kolom, bukan chip
  const btn = { className: cn(BTN, BTN_PLAIN) }
  const btnPrimary = { className: cn(BTN, BTN_PRIMARY) }
  const chips = (
    <>
      {ed.numInput && !typed && (
        <span className={cn(CHIP, 'text-body font-emphasis bg-action text-on-action')}>
          <Keyboard aria-hidden="true" size={16} className="shrink-0" />
          {ed.numInput}
        </span>
      )}
      {ed.snapLabel && (
        <span className={cn(CHIP, 'font-emphasis bg-status-ok-surface text-status-ok')}>
          <Crosshair aria-hidden="true" size={16} className="shrink-0" />
          {ed.snapLabel}
        </span>
      )}
      {ed.toolLock && (
        <span className={cn(CHIP, 'font-emphasis bg-surface-selected text-interactive')}>
          <Lock aria-hidden="true" size={16} className="shrink-0" />
          Alat ditahan
        </span>
      )}
      {ed.notice && (
        <span role="status" className="flex-none rounded-pill bg-status-danger-surface p-1 px-2 text-status-danger font-emphasis">
          {ed.notice}
        </span>
      )}
      {local && <span className="flex-none text-fg-muted tabular-nums">x {unit(local[0], 'm', 2)}, y {unit(local[1], 'm', 2)}</span>}
      {sync !== 'online' && <span className="flex-none text-status-danger font-emphasis">Offline</span>}
    </>
  )

  const hasChips = !!((ed.numInput && !typed) || ed.snapLabel || ed.toolLock || ed.notice || local || sync !== 'online')
  // Ponsel diam (alat Pilih, tanpa pilihan, tanpa langkah): tanpa petunjuk, peta tetap lapang seperti desain
  const idle = ed.tool === 'select' && !nSel && ed.mode !== 'building' && !ed.multiTap
  if (mobile && idle && !hasChips && !steps.length) return null
  if (mobile) return (
    // Ponsel: petunjuk + chip, lalu satu baris langkah gambar dan ukuran ketikan; sakelar bantu dan "Tahan alat" ada di Lainnya / baris opsi alat
    <div className="pointer-events-auto w-full">
      <div className={cn('nm-material', FLOAT, 'enter flex flex-col gap-2 px-3 py-2 text-caption')}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 grow shrink basis-48" title={text}>{text}</span>
          {chips}
        </div>
        {(steps.length > 0 || typed) && (
          <div role="group" aria-label="Langkah gambar" className="flex items-center gap-2">
            {typed && (
              <>
                {/* native: isian ukuran, kontrol per-ketik di editor */}
                <input
                  type="text"
                  inputMode="decimal"
                  enterKeyHint="done"
                  aria-label="Ukuran ketikan"
                  placeholder={RECT.includes(ed.tool) ? 'Ukuran, mis. 5x3' : 'Jarak, mis. 4a90'}
                  value={ed.numInput}
                  onChange={(e) => ed.setNumInput(e.target.value.toLowerCase().replace(',', '.').replace(/[^0-9.xa]/g, ''))}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ed.commitTyped() } }}
                  className="h-11 w-0 min-w-0 flex-1 rounded-pill border-line-strong border bg-canvas px-3 text-fg tabular-nums focus-visible:outline-2 focus-visible:outline-interactive"
                />
                {/* papan angka desimal tidak punya huruf x / a */}
                <button type="button" aria-label={RECT.includes(ed.tool) ? 'Pemisah lebar dan tinggi (x)' : 'Pemisah panjang dan sudut (a)'} onClick={() => ed.setNumInput(ed.numInput + (RECT.includes(ed.tool) ? 'x' : 'a'))} {...btn}>
                  {RECT.includes(ed.tool) ? '×' : '∠'}
                </button>
                {ed.numInput && <button type="button" onClick={() => ed.commitTyped()} {...btnPrimary}>OK</button>}
              </>
            )}
            {!typed && <span className="flex-1" />}
            {/* native: tombol langkah gambar target sentuh 44 px berbingkai; Button lg 38 px tanpa bingkai (dicoba, lebih buruk) */}
            {steps.map((st) => (
              <button key={st.label} type="button" disabled={st.disabled} onClick={st.run} {...(st.primary ? btnPrimary : btn)}>
                {st.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )

  // Desktop: petunjuk ada di pil kiri atas (HintPill), sakelar bantu di bilah kanan bawah (SnapBar); di sini pil status tunggal mengambang tepat di atas Toolbar
  if (!hasChips) return null
  const pill = 'enter pointer-events-auto inline-flex h-8 max-w-full flex-none items-center gap-2 rounded-pill border px-3 text-caption shadow-popover'
  return (
    <div className="pointer-events-none flex max-w-full flex-wrap items-center gap-2">
      {ed.numInput && !typed && (
        <span className={cn(pill, 'border-transparent bg-action font-emphasis text-on-action tabular-nums')}>
          <Keyboard aria-hidden="true" size={16} className="shrink-0" />
          {ed.numInput}
        </span>
      )}
      {ed.snapLabel && (
        <span className={cn(pill, 'border-line bg-surface font-emphasis text-status-ok')}>
          <Crosshair aria-hidden="true" size={16} className="shrink-0" />
          {ed.snapLabel}
        </span>
      )}
      {ed.toolLock && (
        <span className={cn(pill, 'border-line bg-surface font-emphasis text-interactive')}>
          <Lock aria-hidden="true" size={16} className="shrink-0" />
          Alat ditahan
        </span>
      )}
      {ed.notice && (
        <span role="status" className={cn(pill, 'border-status-danger/30 bg-surface font-emphasis text-status-danger')}>
          <CircleAlert aria-hidden="true" size={16} className="shrink-0" />
          <span className="truncate">{ed.notice}</span>
        </span>
      )}
      {local && (
        <span className={cn(pill, 'border-line bg-surface text-fg-muted tabular-nums')}>
          x {unit(local[0], 'm', 2)}, y {unit(local[1], 'm', 2)}
        </span>
      )}
      {sync !== 'online' && (
        <span className={cn(pill, 'border-status-danger/30 bg-surface font-emphasis text-status-danger')}>Offline</span>
      )}
    </div>
  )
}

// Nama objek pertama yang dipilih, untuk pil petunjuk
function selName(id: string | undefined): string {
  const d = useDataStore.getState().data
  if (!id || !d) return ''
  const f = [...d.devices.features, ...d.rooms.features].find((x) => x.properties.id === id)
  return f?.properties.name?.trim() ?? ''
}

// Pil petunjuk kiri atas kanvas (desktop): jumlah terpilih tebal + nama + cara pakai, atau petunjuk alat aktif
export function HintPill({ className }: { className?: string }) {
  const ed = useEditor()
  const nSel = ed.selectedIds.length
  const name = nSel === 1 ? selName(ed.selectedIds[0]) : ''
  const plain = ed.tool === 'select' && ed.mode !== 'building'
  const text = plain && nSel ? 'seret untuk pindah, Del untuk hapus' : plain ? 'Klik objek untuk ubah properti. Shift untuk pilih banyak.' : hint(ed, nSel)
  return (
    <div className={cn('pointer-events-none flex h-8 max-w-full min-w-0 items-center gap-2 rounded-pill border border-line bg-surface px-3 text-caption text-fg-muted shadow-popover', className)}>
      <MousePointer2 aria-hidden="true" size={14} className="shrink-0" />
      <span className="truncate" title={text}>
        {plain && nSel > 0 && <><b className="font-emphasis text-fg">{nSel} dipilih</b>{name && <> {name}</>}, </>}
        {text}
      </span>
    </div>
  )
}

// Zoom relatif terhadap zoom "pas gedung" (100%), dengan tombol − + dan paskan
function ZoomCtl() {
  const map = useEditorMap((s) => s.map)
  const buildingId = useMapStore((s) => s.buildingId)
  const outline = useDataStore((s) => s.data?.buildings.find((b) => b.id === buildingId)?.outline) as Pt[] | undefined
  const z = useSyncExternalStore(
    (cb) => { if (!map) return () => {}; map.on('zoom', cb); map.on('resize', cb); return () => { map.off('zoom', cb); map.off('resize', cb) } },
    () => map?.getZoom() ?? 0,
    () => 0,
  )
  const zFit = useMemo(() => {
    if (!map || !outline?.length) return null
    const b = bbox(outline)
    return map.cameraForBounds([[b.minX, b.minY], [b.maxX, b.maxY]], { padding: 140 })?.zoom ?? null
  }, [map, outline])
  const pct = zFit === null ? null : Math.round(2 ** (z - zFit) * 100)
  return (
    <div role="group" aria-label="Zoom" className="flex flex-none items-center">
      <IconButton label="Perkecil" tooltip="Perkecil (−)" variant="ghost" size="sm" isDisabled={!map} icon={<Minus aria-hidden="true" size={16} className="shrink-0" />} onClick={() => map?.zoomOut()} />
      <span aria-live="polite" className="min-w-12 text-center text-caption font-emphasis text-fg tabular-nums slashed-zero">{pct === null ? '–' : `${pct}%`}</span>
      <IconButton label="Perbesar" tooltip="Perbesar (+)" variant="ghost" size="sm" isDisabled={!map} icon={<Plus aria-hidden="true" size={16} className="shrink-0" />} onClick={() => map?.zoomIn()} />
      <IconButton label="Paskan ke layar" tooltip="Paskan ke layar (F)" variant="ghost" size="sm" icon={<Maximize2 aria-hidden="true" size={16} className="shrink-0" />} onClick={() => useEditor.getState().requestFit()} />
    </div>
  )
}

// Sakelar Snap, Grid (klik bergilir), Ortho, Magnet. `compact` (ponsel) = Snap dan Grid saja.
// Ikon 16 di depan label (mockup edit-light-1440: magnet, kisi, panah empat arah); Magnet tembok memakai ikon tembok.
const TI = 'size-4 shrink-0'
export function SnapToggles({ compact }: { compact?: boolean }) {
  const ed = useEditor()
  return (
    <div role="group" aria-label="Bantu gambar" className="flex flex-none items-center gap-1">
      <StatusToggle iconOnly={compact} label="Snap" icon={<Magnet aria-hidden="true" className={TI} />} on={ed.snapOn} onChange={ed.toggleSnap} title="Snap ke titik, tengah, dan garis sejajar (F3, tahan Alt = mati sementara)" />
      <StatusToggle iconOnly={compact} label="Grid" icon={<Grid3x3 aria-hidden="true" className={TI} />} detail={ed.grid ? fmtGrid(ed.grid) : 'mati'} reserveDetail={fmtGrid(0.5)} on={ed.grid > 0} onChange={() => ed.setGrid(nextGrid(ed.grid))} title="Grid snap: klik bergilir mati, 0,5, 1, 2, 5 m" />
      {!compact && <StatusToggle label="Ortho" icon={<Move aria-hidden="true" className={TI} />} on={ed.ortho} onChange={ed.toggleOrtho} title="Ortho 45° (F8, tahan Shift)" />}
      {!compact && <StatusToggle label="Magnet" icon={<BrickWall aria-hidden="true" className={TI} />} on={ed.wallMagnet} onChange={ed.toggleWallMagnet} title="Magnet tembok untuk perangkat dan belokan kabel" />}
    </div>
  )
}

let snapBarEl: HTMLDivElement | null = null
const snapBarListeners = new Set<() => void>()
export const getSnapBarEl = () => snapBarEl
export const subscribeSnapBar = (fn: () => void) => {
  snapBarListeners.add(fn)
  return () => { snapBarListeners.delete(fn) }
}
const setSnapBarRef = (el: HTMLDivElement | null) => {
  if (snapBarEl === el) return
  snapBarEl = el
  snapBarListeners.forEach((fn) => fn())
}

// Bilah kanan bawah kanvas (desktop): bantu gambar | zoom | bantuan
export function SnapBar({ className }: { className?: string }) {
  const ed = useEditor()
  return (
    <div ref={setSnapBarRef} data-snapbar="" className={cn('pointer-events-auto flex h-10 items-center gap-1 rounded-pill border border-line bg-surface px-1 shadow-popover', className)}>
      <SnapToggles />
      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      <ZoomCtl />
      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      {/* native: sakelar ? kecil (aria-pressed) di bilah status, bukan tombol aksi biasa */}
      <button
        type="button"
        aria-label="Bantuan dan pintasan"
        aria-pressed={ed.help}
        title="Bantuan dan pintasan (?)"
        onClick={() => ed.setHelp(!ed.help)}
        className={cn('grid h-8 w-8 coarse:w-11 coarse:h-11 cursor-pointer place-items-center rounded-pill transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive text-caption font-emphasis', ed.help ? 'text-interactive bg-surface-selected' : 'text-fg-muted hover:bg-surface-subtle')}
      >
        ?
      </button>
    </div>
  )
}

const CHIP = 'inline-flex flex-none items-center gap-1 rounded-pill p-1 px-2'
const BTN = 'inline-flex h-11 min-w-11 flex-none cursor-pointer disabled:cursor-default items-center justify-center gap-1 rounded-pill border px-3 text-body font-emphasis whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive'
const BTN_PLAIN = 'border-line text-fg bg-canvas enabled:active:bg-surface disabled:opacity-40'
const BTN_PRIMARY = 'border-transparent text-on-action bg-action disabled:opacity-40 enabled:active:opacity-85'
