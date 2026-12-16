import { useEffect, useRef, useState } from 'react'
import { useEditRail } from '../shell/editRail'
import '../editorPalette'
import { createPortal } from 'react-dom'
import { IconButton } from '@astryxdesign/core/IconButton'
import { ChevronDown, ChevronUp, Layers, X } from '../icons'
import { useEditor } from '../editorStore'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { fw, t, u, withClass } from '../styles/ui'
import { useEditorCtx, type EditorCtx } from './editor/ctx'
import DataPanel from './editor/DataPanel'
import HelpPanel from './editor/HelpPanel'
import Lapisan from './editor/Lapisan'
import Properti from './editor/Properti'
import { useAddFloor } from '../addFloorActions'
import { useApPlannerOpen } from '../apPlannerActions'
import { TopLeft, TopRight } from './editor/TopBar'
import { mf } from './mapFloat'
import MobileMore from './editor/MobileMore'
import { useMobileEdit } from './editor/mobileTab'

const refitMap = () => window.dispatchEvent(new Event('resize'))

// Ponsel: lembar di atas navbar bawah, isinya mengikuti tab (Lapisan | Properti | Lainnya). Tab Alat (null) = lembar tertutup.
// Tegak: tinggi setengah/penuh, seret pegangan untuk mengubah, seret jauh ke bawah = tutup. Miring (tinggi <= 500): panel kanan.
function MobileSheet({ ctx, topHost }: { ctx: EditorCtx; topHost?: HTMLElement | null }) {
  const tab = useMobileEdit((s) => s.tab), setTab = useMobileEdit((s) => s.setTab)
  const [full, setFull] = useState(false)
  const [dragH, setDragH] = useState<number | null>(null)
  const ref = useRef<HTMLElement>(null)
  const { ed, showData, setShowData } = ctx
  // Bantuan / Data & riwayat dibuka dari menu ⋮ atau palette: tampil di tab Lainnya
  useEffect(() => { if (ed.help || showData) setTab('lainnya') }, [ed.help, showData, setTab])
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
  // Bilah atas selalu di posisi pohon yang sama: membuka/menutup lembar tidak me-remount-nya (menu ⋮ dan konfirmasi tetap)
  const top = topHost && createPortal(<TopRight ctx={ctx} mobile />, topHost)
  if (!tab) return <>{top}</>

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button') || window.matchMedia('(max-height: 500px)').matches) return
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
        style={{ height: dragH !== null ? `${dragH}px` : undefined }}
        // ponsel miring (s.sheet): panel kanan setinggi peta, tanpa pegangan seret; tinggi lewat media, bukan !important (dragH selalu null di sana)
        {...stylex.props(u.enter, s.sheet, dragH === null && (full ? s.sheetFull : s.sheetHalf))}
      >
        <div onPointerDown={startDrag} {...stylex.props(s.sheetHead)}>
          <span aria-hidden="true" {...stylex.props(s.grip)} />
          <h2 {...stylex.props(s.sheetTitle, t.body, fw.title)}>{title}</h2>
          <span {...stylex.props(s.hideShort)}><IconButton label={full ? 'Perkecil panel' : 'Perbesar panel'} variant="ghost" size="sm" icon={full ? <ChevronDown aria-hidden="true" size={20} {...stylex.props(s.noShrink)} /> : <ChevronUp aria-hidden="true" size={20} {...stylex.props(s.noShrink)} />} onClick={() => setFull((f) => !f)} /></span>
          <IconButton label="Tutup panel" variant="ghost" size="sm" icon={<X aria-hidden="true" size={20} {...stylex.props(s.noShrink)} />} onClick={() => setTab(null)} />
        </div>
        <div {...stylex.props(s.sheetBody, tab === 'properti' ? s.px1 : s.px4)}>{body}</div>
      </section>
    </>
  )
}

// Isi kolom kanan: bantuan > data & riwayat > properti (Properti juga menangani mode gedung)
function RightBody({ ctx }: { ctx: EditorCtx }) {
  const { ed, showData } = ctx
  if (ed.help) return <HelpPanel onClose={() => ed.setHelp(false)} />
  if (showData) return <DataPanel ctx={ctx} />
  return <Properti ctx={ctx} />
}

// Cangkang editor. Desktop: atas kiri + Lapisan (264 px) dan atas kanan + Properti (296 px) melayang di atas peta.
// Ponsel: `topHost` = slot bilah atas peta; isi panel (lembar bawah) = segmen Properti | Lapisan.
export default function EditorPanel({ mobile, topHost, lapisanHidden, propsHidden, narrow }: {
  mobile: boolean
  topHost?: HTMLElement | null
  lapisanHidden?: boolean // `[`
  propsHidden?: boolean // `]`
  narrow?: boolean // kolom tengah < 700 px: Lapisan jadi strip
}) {
  const ctx = useEditorCtx()
  const [lapOpen, setLapOpen] = useState(false) // strip sempit: panel Lapisan dibuka di slot yang sama
  const [floorOpen, setFloorOpen] = useState(false)
  const wantFloor = useAddFloor((s) => s.want)
  const wantAp = useApPlannerOpen((s) => s.want)
  // Permintaan dari dok/palette membuka panel lantai dan tetap terbuka setelah permintaannya dikonsumsi
  useEffect(() => { if (wantFloor || wantAp) setFloorOpen(true) }, [wantFloor, wantAp])
  // Properti hanya untuk pilihan; setelan lantai dibuka lewat "Lantai" atau aksi yang membutuhkannya (menang atas `]`)
  const showRight = !!ctx && (ctx.ed.help || ctx.showData || floorOpen || !!wantFloor || !!wantAp || (!propsHidden && (ctx.selectedIds.length > 0 || ctx.bmode)))
  useEffect(() => { useEditRail.setState({ right: showRight }) }, [showRight]) // rail lantai dan kontrol peta ikut bergeser
  if (!ctx) return null
  const rooms = ctx.ed.mode !== 'building'

  if (mobile) return <MobileSheet ctx={ctx} topHost={topHost} />

  const showLap = rooms && !lapisanHidden
  return (
    <>
      <div {...stylex.props(s.colLeft)} style={narrow && lapOpen ? { bottom: 'calc(var(--ed-dock-h, 0px) + 24px)' } : undefined}>
        <TopLeft />
        {showLap && (narrow && !lapOpen ? (
          // native: tab Lapisan berbentuk strip vertikal, bukan tombol aksi biasa
          <button
            type="button"
            aria-label="Lapisan"
            title="Buka Lapisan"
            onClick={() => setLapOpen(true)}
            {...withClass('nm-map-float', stylex.props(s.strip, t.caption, fw.title))}
          >
            <Layers aria-hidden="true" size={16} {...stylex.props(s.noShrink)} />
            <span {...stylex.props(s.vertical)}>Lapisan</span>
          </button>
        ) : (
          <section aria-label="Lapisan" {...stylex.props(mf.float, s.card, s.relFlex, s.p3, narrow && s.pt10)}>
            {narrow && (
              <span {...stylex.props(s.closeSlot)}>
                <IconButton label="Tutup Lapisan" tooltip="Tutup Lapisan" variant="ghost" size="sm" icon={<X aria-hidden="true" size={16} {...stylex.props(s.noShrink)} />} onClick={() => setLapOpen(false)} />
              </span>
            )}
            <Lapisan ctx={ctx} noCheck />
          </section>
        ))}
      </div>
      <div {...stylex.props(s.colRight)}>
        <TopRight ctx={ctx} floor={{ open: floorOpen, toggle: () => { ctx.select([]); setFloorOpen((v) => !v) }, show: () => { ctx.select([]); setFloorOpen(true) } }} />
        {showRight && (
          // Properti punya kepala & bagian ber-padding sendiri; tombol lepas pilihan ada di kepalanya
          <section aria-label={ctx.ed.help ? 'Bantuan' : ctx.showData ? 'Data & riwayat' : 'Properti'} {...stylex.props(mf.float, s.card, s.relFlex, ctx.ed.help || ctx.showData ? s.p4 : s.p1)}>
            <RightBody ctx={ctx} />
          </section>
        )}
      </div>
    </>
  )
}


const s = stylex.create({
  noShrink: { flexShrink: 0 },
  sheet: {
    position: { default: 'relative', [bp.short]: 'absolute' }, zIndex: 6, display: 'flex', flex: 'none', flexDirection: 'column', overflow: 'hidden',
    borderColor: c.border, borderTopWidth: { default: 1, [bp.short]: 0 }, borderTopStyle: 'solid',
    borderLeftWidth: { default: null, [bp.short]: 1 }, borderLeftStyle: { default: null, [bp.short]: 'solid' },
    backgroundColor: c.bg, color: c.fg, boxShadow: r.float,
    top: { default: null, [bp.short]: 0 }, right: { default: null, [bp.short]: 0 },
    bottom: { default: null, [bp.short]: 'calc(3.5rem + env(safe-area-inset-bottom))' },
    width: { default: null, [bp.short]: 'min(380px, 55vw)' },
    maxHeight: { default: '90dvh', [bp.short]: 'none' },
    borderTopLeftRadius: { default: 20, [bp.short]: 0 }, borderTopRightRadius: { default: 20, [bp.short]: 0 },
  },
  sheetFull: { height: { default: '88%', [bp.short]: 'auto' } },
  sheetHalf: { height: { default: '48%', [bp.short]: 'auto' } },
  sheetHead: {
    display: 'flex', height: '2.75rem', flex: 'none', alignItems: 'center', gap: '0.5rem', paddingRight: '0.25rem', paddingLeft: '1rem',
    touchAction: { default: 'none', [bp.short]: 'auto' }, userSelect: 'none',
  },
  grip: {
    position: 'absolute', top: '0.5rem', left: '50%', height: 4, width: 32, translate: '-50% 0', borderRadius: 2,
    backgroundColor: 'var(--color-border-strong)', display: { default: null, [bp.short]: 'none' },
  },
  sheetTitle: { minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingTop: '0.25rem' },
  hideShort: { display: { default: null, [bp.short]: 'none' } },
  sheetBody: { minHeight: 0, flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', paddingBottom: '1rem' },
  px1: { paddingInline: '0.25rem' },
  px4: { paddingInline: '1rem' },
  card: { pointerEvents: 'auto', minHeight: 0, overflowY: 'auto' },
  relFlex: { position: 'relative', flex: 1 },
  p1: { padding: '0.25rem' },
  p3: { padding: '0.75rem' },
  p4: { padding: '1rem' },
  pt10: { paddingTop: '2.5rem' },
  colLeft: { pointerEvents: 'none', position: 'absolute', top: '0.75rem', bottom: '0.75rem', left: '0.75rem', zIndex: 6, display: 'flex', width: 264, flexDirection: 'column', gap: '0.75rem' },
  colRight: { pointerEvents: 'none', position: 'absolute', top: '0.75rem', right: '0.75rem', bottom: '0.75rem', zIndex: 6, display: 'flex', width: 296, flexDirection: 'column', gap: '0.75rem' },
  strip: {
    pointerEvents: 'auto', display: 'flex', width: '2.75rem', cursor: 'pointer', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', paddingBlock: '0.75rem',
    color: { default: c.muted, ':hover': { default: null, [bp.hover]: c.fg } },
    transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke', transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
    outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 },
    outlineOffset: { default: null, ':focus-visible': 2 }, outlineColor: { default: null, ':focus-visible': c.accent },
  },
  vertical: { writingMode: 'vertical-rl' },
  closeSlot: { position: 'absolute', top: '0.5rem', right: '0.5rem', zIndex: 1 },
})
