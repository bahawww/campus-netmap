import { useEffect, useRef, useState } from 'react'
import { useEditRail } from '../shell/editRail'
import { createPortal } from 'react-dom'
import { IconButton } from '@astryxdesign/core/IconButton'
import { ChevronDown, ChevronUp, Layers, X } from '../icons'
import { useEditor } from '../editorStore'
import { cx } from '../ui'
import { useEditorCtx, type EditorCtx } from './editor/ctx'
import DataPanel from './editor/DataPanel'
import HelpPanel from './editor/HelpPanel'
import Lapisan from './editor/Lapisan'
import Properti from './editor/Properti'
import { useAddFloor } from '../addFloorActions'
import { useApPlannerOpen } from '../apPlannerActions'
import { TopLeft, TopRight } from './editor/TopBar'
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
        className={cx(
          'enter relative z-6 flex flex-none flex-col overflow-hidden border-t border-(--color-border) bg-(--color-bg) text-(--color-fg) shadow-float',
          dragH === null && (full ? 'h-[88%]' : 'h-[48%]'),
          // ponsel miring: panel kanan setinggi peta, tanpa pegangan seret
          '[@media(max-height:500px)]:absolute [@media(max-height:500px)]:top-0 [@media(max-height:500px)]:right-0 [@media(max-height:500px)]:bottom-[calc(3.5rem+env(safe-area-inset-bottom))] [@media(max-height:500px)]:h-auto! [@media(max-height:500px)]:w-[min(380px,55vw)] [@media(max-height:500px)]:border-t-0 [@media(max-height:500px)]:border-l',
        )}
      >
        <div onPointerDown={startDrag} className="flex h-11 flex-none touch-none items-center gap-2 pr-1 pl-4 select-none [@media(max-height:500px)]:touch-auto">
          <span aria-hidden="true" className="absolute top-1.5 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-(--color-border-strong) [@media(max-height:500px)]:hidden" />
          <h2 className="min-w-0 flex-1 truncate pt-1 text-body font-title">{title}</h2>
          <span className="[@media(max-height:500px)]:hidden"><IconButton label={full ? 'Perkecil panel' : 'Perbesar panel'} variant="ghost" size="md" icon={full ? <ChevronDown aria-hidden="true" className="size-5 shrink-0" /> : <ChevronUp aria-hidden="true" className="size-5 shrink-0" />} onClick={() => setFull((f) => !f)} /></span>
          <IconButton label="Tutup panel" variant="ghost" size="md" icon={<X aria-hidden="true" className="size-5 shrink-0" />} onClick={() => setTab(null)} />
        </div>
        <div className={cx('min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4', tab === 'properti' ? 'px-1' : 'px-4')}>{body}</div>
      </section>
    </>
  )
}

const card = 'map-float pointer-events-auto min-h-0 overflow-y-auto'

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
      <div className="pointer-events-none absolute top-3 bottom-3 left-3 z-6 flex w-[264px] flex-col gap-3" style={narrow && lapOpen ? { bottom: 'calc(var(--ed-dock-h, 0px) + 24px)' } : undefined}>
        <TopLeft />
        {showLap && (narrow && !lapOpen ? (
          <button
            type="button"
            aria-label="Lapisan"
            title="Buka Lapisan"
            onClick={() => setLapOpen(true)}
            className="map-float pointer-events-auto flex w-11 cursor-pointer flex-col items-center gap-2 py-3 text-caption font-title text-(--color-muted) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:text-(--color-fg) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent)"
          >
            <Layers aria-hidden="true" className="size-4 shrink-0" />
            <span className="[writing-mode:vertical-rl]">Lapisan</span>
          </button>
        ) : (
          <section aria-label="Lapisan" className={`${card} relative flex-1 p-3 ${narrow ? 'pt-10' : ''}`}>
            {narrow && (
              <span className="absolute top-2 right-2 z-1">
                <IconButton label="Tutup Lapisan" tooltip="Tutup Lapisan" variant="ghost" size="sm" icon={<X aria-hidden="true" className="size-4 shrink-0" />} onClick={() => setLapOpen(false)} />
              </span>
            )}
            <Lapisan ctx={ctx} noCheck />
          </section>
        ))}
      </div>
      <div className="pointer-events-none absolute top-3 right-3 bottom-3 z-6 flex w-[296px] flex-col gap-3">
        <TopRight ctx={ctx} floor={{ open: floorOpen, toggle: () => { ctx.select([]); setFloorOpen((v) => !v) }, show: () => { ctx.select([]); setFloorOpen(true) } }} />
        {showRight && (
          // Properti punya kepala & bagian ber-padding sendiri; tombol lepas pilihan ada di kepalanya
          <section aria-label={ctx.ed.help ? 'Bantuan' : ctx.showData ? 'Data & riwayat' : 'Properti'} className={`${card} relative flex-1 ${ctx.ed.help || ctx.showData ? 'p-4' : 'p-1'}`}>
            <RightBody ctx={ctx} />
          </section>
        )}
      </div>
    </>
  )
}

