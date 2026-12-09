import { useState } from 'react'
import { createPortal } from 'react-dom'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { IconButton } from '@astryxdesign/core/IconButton'
import { hint, h3 } from '../ui'
import { Layers, X } from '../icons'
import { useEditorCtx, type EditorCtx } from './editor/ctx'
import BuildingSection from './editor/BuildingSection'
import DataPanel from './editor/DataPanel'
import HelpPanel from './editor/HelpPanel'
import Lapisan from './editor/Lapisan'
import Properti from './editor/Properti'
import { RotateFlip } from './editor/shared'
import { TopLeft, TopRight } from './editor/TopBar'

const card = 'map-float pointer-events-auto min-h-0 overflow-y-auto'

// Isi kolom kanan: bantuan > data & riwayat > properti (mode gedung: bentuk gedung)
function RightBody({ ctx }: { ctx: EditorCtx }) {
  const { ed, showData } = ctx
  if (ed.help) return <HelpPanel onClose={() => ed.setHelp(false)} />
  if (showData) return <DataPanel ctx={ctx} />
  if (ed.mode === 'building') {
    return (
      <>
        <BuildingSection ctx={ctx} />
        <h3 className={h3}>Putar &amp; balik</h3>
        <RotateFlip title="Putar denah gedung (seluruh lantai ikut) mengelilingi titik tengah" />
        <p className={hint}>Mode gedung: seret titik bulat = bentuk, kotak aksen = ukuran, lingkaran tengah = geser (seluruh lantai ikut). Klik gedung lain untuk memilihnya. Ukuran/bentuk tidak boleh lebih kecil dari isi gedung.</p>
      </>
    )
  }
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
  const [sheetTab, setSheetTab] = useState<'props' | 'layers'>('props')
  if (!ctx) return null
  const rooms = ctx.ed.mode !== 'building'

  if (mobile) {
    return (
      <aside aria-label="Panel editor peta" className="flex min-h-0 flex-1 flex-col text-(--color-fg)">
        {topHost && createPortal(<TopRight ctx={ctx} mobile />, topHost)}
        {rooms && !ctx.ed.help && !ctx.showData && (
          <div className="flex-none px-4 pt-2">
            <SegmentedControl label="Isi panel" size="sm" layout="fill" value={sheetTab} onChange={(v) => setSheetTab(v as typeof sheetTab)}>
              <SegmentedControlItem value="props" label="Properti" />
              <SegmentedControlItem value="layers" label="Lapisan" />
            </SegmentedControl>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {rooms && sheetTab === 'layers' && !ctx.ed.help && !ctx.showData ? <Lapisan ctx={ctx} /> : <RightBody ctx={ctx} />}
        </div>
      </aside>
    )
  }

  const showLap = rooms && !lapisanHidden
  return (
    <>
      <div className="pointer-events-none absolute top-3 bottom-3 left-3 z-6 flex w-[264px] flex-col gap-3">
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
          <section aria-label="Lapisan" className={`${card} relative flex-1 p-3`}>
            {narrow && (
              <span className="absolute top-2 right-2 z-1">
                <IconButton label="Tutup Lapisan" tooltip="Tutup Lapisan" variant="ghost" size="sm" icon={<X aria-hidden="true" className="size-4 shrink-0" />} onClick={() => setLapOpen(false)} />
              </span>
            )}
            <Lapisan ctx={ctx} />
          </section>
        ))}
      </div>
      <div className="pointer-events-none absolute top-3 right-3 bottom-3 z-6 flex w-[296px] flex-col gap-3">
        <TopRight ctx={ctx} />
        {(!propsHidden || ctx.ed.help) && (
          <section aria-label={ctx.ed.help ? 'Bantuan' : ctx.showData ? 'Data & riwayat' : 'Properti'} className={`${card} relative flex-1 p-4`}>
            {/* Lepas pilihan dari panel (Esc di dalam isian tidak melepas pilihan) */}
            {ctx.hasSelection && rooms && !ctx.ed.help && !ctx.showData && (
              <span className="absolute top-2 right-2 z-1">
                <IconButton label="Lepas pilihan" tooltip="Lepas pilihan (Esc di peta)" variant="ghost" size="sm" icon={<X aria-hidden="true" className="size-4 shrink-0" />} onClick={() => ctx.select([])} />
              </span>
            )}
            <RightBody ctx={ctx} />
          </section>
        )}
      </div>
    </>
  )
}

