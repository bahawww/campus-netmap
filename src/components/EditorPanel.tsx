import { useCallback, useEffect, useRef, useState } from 'react'
import { useEditRail } from '../shell/editRail'
import '../editorPalette'
import { createPortal } from 'react-dom'
import { IconButton } from '../ui'
import { Layers, PanelLeftClose, PanelLeftOpen, PanelRightOpen, X } from '../icons'
import { refocus } from './refocus'
import { useEditor } from '../editorStore'
import { useEditorCtx, type EditorCtx } from './editor/ctx'
import DataPanel from './editor/DataPanel'
import HelpPanel from './editor/HelpPanel'
import Lapisan from './editor/Lapisan'
import Properti from './editor/Properti'
import { useAddFloor } from '../addFloorActions'
import { useApPlannerOpen } from '../apPlannerActions'
import { useAutoNumberOpen } from '../autoNumberActions'
import { useRenameFocus } from '../inspActions'
import { EditorBar, IssueChip, PhoneBar } from './editor/TopBar'
import { useEditorBarHost } from './editor/editorHost'
import { HintPill, SnapBar, SnapToggles } from './Hud'
import { useMedia } from '../shell/phone'
import MobileMore from './editor/MobileMore'
import { Slide } from './editor/Slide'
import { glide } from './editor/glide'
import { useMobileEdit } from './editor/mobileTab'
import { cn } from '../ui/cn'

const refitMap = () => window.dispatchEvent(new Event('resize'))
// `[` dibaca DigitalTwin di window: sembunyikan/tampilkan Lapisan dengan jalur yang sama
const toggleLapisan = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: '[', bubbles: true }))

// Ponsel: lembar di atas navbar bawah, isinya mengikuti tab (Lapisan | Properti | Lainnya). Tab Alat (null) = lembar tertutup.
// Tegak: tinggi setengah/penuh, seret pegangan untuk mengubah, seret jauh ke bawah = tutup. Miring (tinggi <= 500): panel kanan.
function MobileSheet({ ctx, topHost }: { ctx: EditorCtx; topHost?: HTMLElement | null }) {
  const tab = useMobileEdit((s) => s.tab), setTab = useMobileEdit((s) => s.setTab)
  const [full, setFull] = useState(false)
  const [dragH, setDragH] = useState<number | null>(null)
  const short = useMedia('(max-height: 500px)')
  const ref = useRef<HTMLElement>(null)
  const { ed, showData, setShowData } = ctx
  // Bantuan / Data & riwayat dibuka dari menu ⋮ atau palette: tampil di tab Lainnya
  useEffect(() => { if (ed.help || showData) setTab('lainnya') }, [ed.help, showData, setTab])
  // Aksi Properti (F2 ganti nama, penomoran otomatis, tambah lantai, rencana AP): buka tab Properti otomatis
  const wantRename = useRenameFocus((s) => s.want)
  const wantNumber = useAutoNumberOpen((s) => s.want)
  const wantFloor = useAddFloor((s) => s.want)
  const wantAp = useApPlannerOpen((s) => s.want)
  useEffect(() => { if (wantRename || wantNumber || wantFloor || wantAp) setTab('properti') }, [wantRename, wantNumber, wantFloor, wantAp, setTab])
  // Pindah DARI Lainnya: tutup bantuan/data supaya tab lain tidak tertimpa (bukan saat pasang pertama)
  const prevTab = useRef(tab)
  useEffect(() => {
    if (prevTab.current === 'lainnya' && tab !== 'lainnya') { if (useEditor.getState().help) useEditor.getState().setHelp(false); setShowData(false) }
    prevTab.current = tab
  }, [tab, setShowData])
  // Mode gedung tidak punya pohon Lapisan
  const rooms = ed.mode !== 'building'
  useEffect(() => { if (!rooms && tab === 'lapisan') setTab(null) }, [rooms, tab, setTab])
  useEffect(() => { if (!tab) setFull(false); requestAnimationFrame(refitMap) }, [tab, full])
  // Bilah atas selalu di posisi pohon yang sama: membuka/menutup lembar tidak me-remount-nya (konfirmasi tetap).
  // Slot Shell (pengganti header ponsel) bila ada; tanpa itu bilah sebaris di atas peta (order-first di kolom flex).
  const phoneHost = useEditorBarHost((s) => s.phone)
  const bar = <PhoneBar ctx={ctx} />
  const top = (
    <>
      {phoneHost ? createPortal(bar, phoneHost) : <div className="relative z-7 order-first flex-none border-b border-line bg-surface text-fg">{bar}</div>}
      {topHost && createPortal(
        <div className="pointer-events-none flex items-center justify-between gap-2">
          <IssueChip ctx={ctx} mobile />
          <div className="pointer-events-auto overflow-hidden rounded-pill border border-line bg-surface shadow-popover"><SnapToggles compact /></div>
        </div>,
        topHost,
      )}
    </>
  )
  if (!tab) return top

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (window.matchMedia('(max-height: 500px)').matches) return
    const el = e.currentTarget, box = ref.current?.parentElement
    if (!box || !ref.current) return
    e.preventDefault()
    el.setPointerCapture(e.pointerId)
    const y0 = e.clientY, h0 = ref.current.getBoundingClientRect().height, max = box.getBoundingClientRect().height
    let h = h0, moved = false
    const move = (ev: PointerEvent) => { const dy = y0 - ev.clientY; if (!moved && Math.abs(dy) < 6) return; moved = true; h = Math.min(max * 0.92, Math.max(0, h0 + dy)); setDragH(h) }
    const up = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up)
      setDragH(null)
      if (!moved) setFull((f) => !f)
      else if (h < max * 0.25) setTab(null)
      else setFull(h > max * 0.62)
    }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  }

  const title = tab === 'lapisan' ? 'Lapisan' : tab === 'properti' ? 'Properti' : ed.help ? 'Bantuan' : showData ? 'Data & riwayat' : 'Lainnya'
  const body = tab === 'lapisan' ? <Lapisan ctx={ctx} />
    : tab === 'properti' ? <Properti ctx={ctx} />
    : ed.help ? <HelpPanel mobile onClose={() => ed.setHelp(false)} />
    : showData ? <DataPanel ctx={ctx} />
    : <MobileMore ctx={ctx} />
  return (
    <>
      {top}
      <section
        ref={ref}
        aria-label={title}
        // ponsel miring (short): panel kanan setinggi peta, tanpa pegangan seret; tinggi lewat media, bukan !important (dragH selalu null di sana).
        // Nilai tanpa token (88%/48%, 20 px, calc, min()) lewat style dengan media yang sama (useMedia), bukan nilai arbitrer di kelas.
        style={short
          ? { bottom: 'calc(3.5rem + env(safe-area-inset-bottom))', width: 'min(380px, 55vw)' }
          : { height: dragH !== null ? `${dragH}px` : full ? '88%' : '48%' }}
        className="enter relative short:absolute short:top-0 short:right-0 z-6 flex flex-none flex-col overflow-hidden rounded-t-card short:rounded-none border-t short:border-t-0 short:border-l border-line bg-surface text-fg shadow-popover"
      >
        {/* Pegangan saja, tanpa baris judul (desain): ketuk = perbesar/perkecil, seret = ubah tinggi, seret jauh ke bawah = tutup; tutup juga lewat tab Alat */}
        <div onPointerDown={startDrag} className="relative flex h-6 flex-none items-start justify-center touch-none select-none short:hidden">
          {/* native: pegangan lembar bawah (ketuk/seret lewat startDrag, Enter/Spasi lewat onClick); tombol tak terlihat seukuran pegangan supaya bisa dijangkau keyboard dan pembaca layar */}
          <button type="button" aria-label={full ? 'Perkecil panel' : 'Perbesar panel'} aria-expanded={full} onClick={(e) => { if (e.detail === 0) setFull((f) => !f) }} className="mt-1 grid h-4 w-16 cursor-pointer place-items-center rounded-pill focus-visible:outline-2 focus-visible:outline-interactive">
            <span aria-hidden="true" className="h-1 w-9 rounded-pill bg-line-strong" />
          </button>
        </div>
        <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4', (tab === 'properti' || ed.help) ? 'px-0' : 'px-4')}>{body}</div>
      </section>
    </>
  )
}

// Isi kolom kanan: bantuan > data & riwayat > properti (Properti juga menangani mode gedung)
function RightBody({ ctx, onFloorClose, onMinimize }: { ctx: EditorCtx; onFloorClose?: () => void; onMinimize?: () => void }) {
  const { ed, showData } = ctx
  if (ed.help) return <HelpPanel onClose={() => ed.setHelp(false)} onMinimize={onMinimize} />
  if (showData) return <DataPanel ctx={ctx} onMinimize={onMinimize} />
  return <Properti ctx={{ ...ctx, ...(onFloorClose ? { onCloseFloor: onFloorClose } : {}), ...(onMinimize ? { onMinimizeProps: onMinimize } : {}) }} />
}

// Cangkang editor. Desktop: bilah atas 56 px, Lapisan 288 px menempel kiri (sama dengan padLeft peta), pil petunjuk kiri atas,
// kartu Properti 336 px kanan atas, bilah bantu gambar + zoom kanan bawah. Kolom tengah sempit: strip Lapisan.
// Ponsel: bilah atas 60 px, `topHost` = baris chip di atas peta; lembar bawah mengikuti tab navbar editor.
export default function EditorPanel({ mobile, topHost, lapisanHidden, propsHidden, onPropsHiddenChange, narrow }: {
  mobile: boolean
  topHost?: HTMLElement | null
  lapisanHidden?: boolean // `[`
  propsHidden?: boolean // `]`
  onPropsHiddenChange?: (hidden: boolean) => void
  narrow?: boolean // kolom tengah < 700 px: Lapisan jadi strip
}) {
  const ctx = useEditorCtx()
  const deskHost = useEditorBarHost((s) => s.desk)
  const [lapOpen, setLapOpen] = useState(false) // strip sempit: panel Lapisan dibuka di slot yang sama
  const [floorOpen, setFloorOpen] = useState(false)
  const [localPropsHidden, setLocalPropsHidden] = useState(false)
  const controlled = propsHidden !== undefined
  const rightHidden = controlled ? propsHidden : localPropsHidden
  const setRightHidden = useCallback((next: boolean) => {
    if (onPropsHiddenChange) onPropsHiddenChange(next)
    else setLocalPropsHidden(next)
  }, [onPropsHiddenChange])
  const wantFloor = useAddFloor((s) => s.want)
  const wantAp = useApPlannerOpen((s) => s.want)
  const wantRename = useRenameFocus((s) => s.want)
  const wantNumber = useAutoNumberOpen((s) => s.want)
  const closeFloor = useCallback(() => {
    setFloorOpen(false)
    useAddFloor.getState().clear()
    useApPlannerOpen.getState().clear()
  }, [])
  // Permintaan dari dok/palette/aksi eksplisit membuka panel kanan dan membatalkan minimize
  useEffect(() => { if (wantFloor || wantAp) { setFloorOpen(true); setRightHidden(false) } }, [wantFloor, wantAp, setRightHidden])
  useEffect(() => { if (wantRename || wantNumber) setRightHidden(false) }, [wantRename, wantNumber, setRightHidden])
  const helpOpen = !!ctx?.ed.help
  const dataOpen = !!ctx?.showData
  const prevHelp = useRef(false)
  const prevData = useRef(false)
  useEffect(() => {
    if (helpOpen && !prevHelp.current) setRightHidden(false)
    prevHelp.current = helpOpen
  }, [helpOpen, setRightHidden])
  useEffect(() => {
    if (dataOpen && !prevData.current) setRightHidden(false)
    prevData.current = dataOpen
  }, [dataOpen, setRightHidden])
  const selLen = ctx?.selectedIds.length ?? 0
  useEffect(() => { if (selLen > 0 && !wantFloor && !wantAp && floorOpen) setFloorOpen(false) }, [selLen, wantFloor, wantAp, floorOpen])
  useEffect(() => {
    if (!floorOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const t = e.target as HTMLElement | null
      const editable = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
      if (e.key === ']' && !controlled && !editable && !e.ctrlKey && !e.metaKey && !e.altKey) closeFloor()
      else if (e.key === 'Escape' && !editable && !t?.closest('[role="dialog"]')) closeFloor()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [floorOpen, controlled, closeFloor])
  const minimizeProps = useCallback(() => {
    setRightHidden(true)
    refocus('[data-editor-props-open] button', '[data-editor-props-open]')
  }, [setRightHidden])
  const expandProps = useCallback(() => {
    setRightHidden(false)
    refocus('[data-editor-props-close] button', '[aria-label="Properti"]')
  }, [setRightHidden])
  // Properti hanya untuk pilihan atau setelan lantai; saat diminimalkan pilihan tetap terjaga sampai dipulihkan
  const hasRight = !!ctx && (ctx.ed.help || ctx.showData || floorOpen || !!wantFloor || !!wantAp || ctx.selectedIds.length > 0 || ctx.bmode)
  const showRight = hasRight && !rightHidden
  useEffect(() => { useEditRail.setState({ right: showRight }) }, [showRight]) // rail lantai dan kontrol peta ikut bergeser
  if (!ctx) return null
  const rooms = ctx.ed.mode !== 'building'

  if (mobile) return <MobileSheet ctx={ctx} topHost={topHost} />

  const showLap = rooms && !lapisanHidden
  const docked = showLap && !narrow
  const CARD = 'rounded-card border border-line bg-surface text-fg shadow-popover'
  const showFloor = () => { ctx.select([]); setFloorOpen(true); setRightHidden(false) }
  const rightTitle = ctx.ed.help ? 'Bantuan' : ctx.showData ? 'Data & riwayat' : 'Properti'
  // Bilah atas: di slot topbar Shell bila terdaftar (judul "Edit peta" ikut), tanpa itu penuh lebar di atas area peta
  const bar = <EditorBar ctx={ctx} title={!!deskHost} onFloor={showFloor} rightHidden={rightHidden} onShowRight={expandProps} />
  const top = deskHost ? 'top-0' : 'top-14'
  const inTop = deskHost ? (ctx.ed.focus ? 'top-9' : 'top-4') : (ctx.ed.focus ? 'top-23' : 'top-18') // 16 px di bawah bilah (atau 14 px di bawah penggaris 22 px saat fokus)
  return (
    <>
      {deskHost ? createPortal(bar, deskHost) : <div className="absolute inset-x-0 top-0 z-7 border-b border-line bg-surface text-fg">{bar}</div>}
      {/* key: beralih strip <-> panel karena lebar jendela berganti seketika, bukan gerak buka/tutup */}
      <Slide key={`lap-${!!narrow}`} open={docked} from="left" className={cn('pointer-events-auto absolute bottom-0 left-0 z-6 flex w-72 flex-col border-r border-line bg-canvas text-fg', top)}>
          <div className="flex min-h-0 flex-1 flex-col px-2 pt-2">
            <Lapisan ctx={ctx} noCheck action={<IconButton label="Sembunyikan Lapisan" tooltip="Sembunyikan Lapisan ([)" variant="ghost" size="sm" icon={<PanelLeftClose aria-hidden="true" size={16} className="shrink-0" />} onClick={toggleLapisan} />} />
          </div>
      </Slide>
      {showLap && narrow && (
        <div className={cn('pointer-events-none absolute bottom-3 left-3 z-6 flex w-66 flex-col gap-3', inTop)} style={lapOpen ? { bottom: 'calc(var(--ed-dock-h, 0px) + 24px)' } : undefined}>
          {!lapOpen ? (
            // native: tab Lapisan berbentuk strip vertikal, bukan tombol aksi biasa
            <button
              type="button"
              aria-label="Lapisan"
              title="Buka Lapisan"
              onClick={() => setLapOpen(true)}
              className={cn(CARD, 'pointer-events-auto flex w-11 cursor-pointer flex-col items-center gap-2 py-3 text-fg-muted transition-colors duration-fast ease-out hover:bg-surface-subtle hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive text-caption font-emphasis')}
            >
              <Layers aria-hidden="true" size={16} className="shrink-0" />
              <span style={{ writingMode: 'vertical-rl' }}>Lapisan</span>
            </button>
          ) : (
            <div className={cn(CARD, 'pointer-events-auto flex min-h-0 flex-1 flex-col px-2 pb-1')}>
              <Lapisan ctx={ctx} noCheck action={<IconButton label="Tutup Lapisan" tooltip="Tutup Lapisan" variant="ghost" size="sm" icon={<X aria-hidden="true" size={16} className="shrink-0" />} onClick={() => setLapOpen(false)} />} />
            </div>
          )}
        </div>
      )}
      {/* Kiri atas kanvas: buka Lapisan (bila disembunyikan) + pil petunjuk */}
      <div key={`hint-${!!narrow}`} className={cn('pointer-events-none absolute z-6 flex max-w-120 min-w-0 items-center gap-2', inTop, docked ? 'left-4' : showLap ? 'left-18' : ctx.ed.focus ? 'left-10' : 'left-4')} style={{ translate: docked ? '18rem' : '0px', transition: glide(docked, 'translate') }}>
        {rooms && lapisanHidden && <span className="pointer-events-auto shrink-0 rounded-pill bg-surface shadow-popover"><IconButton label="Tampilkan Lapisan" tooltip="Tampilkan Lapisan ([)" variant="secondary" size="sm" icon={<PanelLeftOpen aria-hidden="true" size={16} className="shrink-0" />} onClick={toggleLapisan} /></span>}
        <HintPill />
      </div>
      {/* Kanan atas kanvas: pulihkan panel kanan bila diminimalkan (cerminan tombol Tampilkan Lapisan) */}
      {hasRight && rightHidden && (
        <div className={cn('pointer-events-none absolute right-17 z-6 flex items-center gap-2', inTop)}>
          <span data-editor-props-open className="pointer-events-auto shrink-0 rounded-pill bg-surface shadow-popover">
            <IconButton label={`Tampilkan ${rightTitle}`} tooltip={`Tampilkan ${rightTitle} (])`} variant="secondary" size="sm" icon={<PanelRightOpen aria-hidden="true" size={16} className="shrink-0" />} onClick={expandProps} />
          </span>
        </div>
      )}
      {/* Kartu kanan 336 px di kiri rail kamera/lantai (16 tepi + 40 rail + 12 jarak = 68 px); berhenti di atas bilah bantu gambar */}
      <Slide open={showRight} from="right" className={cn('pointer-events-none absolute right-17 bottom-18 z-6 flex w-84 flex-col', inTop)}>
          {/* Properti punya kepala & bagian ber-padding sendiri; tombol sembunyikan & lepas pilihan ada di kepalanya */}
          <section aria-label={rightTitle} className={cn(CARD, 'relative min-h-0 overflow-y-auto', showRight ? 'pointer-events-auto' : 'pointer-events-none', ctx.showData && 'p-4')}>
            <RightBody ctx={ctx} onFloorClose={closeFloor} onMinimize={minimizeProps} />
          </section>
      </Slide>
      <SnapBar className="absolute right-17 bottom-4 z-6" />
    </>
  )
}
