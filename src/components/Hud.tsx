import { Crosshair, Keyboard, Lock } from '../icons'
import { StatusToggle } from './editor/kit'
import { useSync } from '../collab'
import { useEditor, usePointer } from '../editorStore'
import { useDataStore } from '../dataStore'
import { bbox, mPerDeg, type Pt } from '../geo'
import { cx, floating } from '../ui'
import { useMapStore } from '../store'
import { unit } from '../format'
import { toolHint } from '../editorTools'

// Kalimat panduan sesuai alat dan langkah yang sedang berjalan
function hint(ed: ReturnType<typeof useEditor.getState>, nSel: number): string {
  const n = ed.draft.length
  switch (ed.tool) {
    case 'stair': return n ? `Klik sudut seberang ${ed.stairKind === 'u' ? 'tangga U (dua lajur + bordes di ujung jauh)' : ed.stairKind === 'landing' ? 'tangga + bordes di tengah' : 'tangga'} (salinan di lantai tujuan dan lantai antara dibuat otomatis) · ketik ukuran mis. 1.2x3 · Shift = persegi · Esc batal` : toolHint('tool:stair')
    case 'void': return n ? 'Klik sudut seberang void (bukaan tanpa lantai) · Esc batal' : toolHint('tool:void')
    case 'rect': case 'brect':
      return n ? 'Klik sudut seberang · ketik ukuran (mis. 5x3) lalu Enter · Shift = persegi · Esc batal' : ed.tool === 'brect' && ed.shape === 'floor' ? 'Klik sudut pertama bentuk lantai · snap ke titik sudut/tengah/garis sejajar' : toolHint(`tool:${ed.tool}`)
    case 'poly': case 'bpoly':
      return n ? `Titik ${n + 1}: klik, atau ketik panjang (4) / panjang+sudut (4a90) lalu Enter · Shift/F8 = ortho · ${n >= 3 ? 'Enter/dobel klik = selesai · ' : ''}Backspace = undo titik` : toolHint(`tool:${ed.tool}`)
    case 'split': return n ? 'Klik titik akhir garis belah (harus menembus ruangan) · ketik panjang atau panjang+sudut lalu Enter · Shift/F8 = ortho · Esc batal' : toolHint('tool:split')
    case 'door': return toolHint('tool:door')
    case 'device': return toolHint(`tool:device-${ed.deviceType}`)
    case 'link': return ed.linkFrom ? 'Klik perangkat tujuan kabel · Shift+klik = tetap dari perangkat asal (banyak kabel sekaligus) · boleh ganti lantai / gedung dulu · klik perangkat sama = selesai' : toolHint('tool:link')
    case 'ruler': return n === 1 ? 'Klik titik kedua · atau ketik jarak lalu Enter' : toolHint('tool:ruler')
    case 'pin': return toolHint('tool:pin')
    default:
      return ed.mode === 'building' ? (ed.shape === 'floor' ? 'Bentuk lantai: seret handle untuk ubah bentuk · B/P gambar ulang · harus memuat isi lantai dan di dalam denah gedung · F = zoom' : 'Mode gedung: seret handle untuk ubah denah · klik gedung lain untuk memilih · F = zoom ke gedung')
        : nSel ? `${nSel} terpilih · panah geser · R putar · L kunci · Ctrl+D duplikat · Delete hapus · F zoom ke pilihan` : toolHint('tool:select') // rincian arah kotak pilih ada di bantuan (?): petunjuk tetap satu baris di ponsel
  }
}

const GRIDS = [0, 0.5, 1, 2, 5]
const nextGrid = (g: number) => GRIDS[(GRIDS.indexOf(g) + 1) % GRIDS.length]
const fmtGrid = (g: number) => `${g} m`.replace('.', ',')

// Bilah status satu baris di bawah dok: petunjuk alat aktif di kiri; kanan = sakelar Snap, Grid (klik bergilir), Ortho, Magnet, lalu bantuan
export default function Hud() {
  const ed = useEditor()
  const p = usePointer((s) => s.p)
  const sync = useSync((s) => s.status)
  const nSel = ed.selectedIds.length
  // Mode fokus: posisi kursor dalam meter dari pojok kiri-bawah gedung (titik nol penggaris), bukan lintang/bujur
  const buildingId = useMapStore((s) => s.buildingId)
  const outline = useDataStore((s) => s.data?.buildings.find((b) => b.id === buildingId)?.outline) as Pt[] | undefined
  const local = ed.focus && p && outline?.length ? (() => { const b = bbox(outline), m = mPerDeg((b.minY + b.maxY) / 2); return [(p[0] - b.minX) * m.x, (p[1] - b.minY) * m.y] })() : null
  const text = hint(ed, nSel)
  return (
    <div className={cx(floating, 'enter pointer-events-auto flex h-10 w-full items-center gap-3 pr-1.5 pl-3 text-caption')}>
      <span className="min-w-0 flex-1 truncate" title={text}>{text}</span>
      {ed.numInput && (
        <span className="inline-flex flex-none items-center gap-1 rounded-chip bg-(--color-accent-fill) px-2 py-0.5 text-body font-title text-(--color-on-fill)">
          <Keyboard aria-hidden="true" className="size-4 shrink-0" />
          {ed.numInput}
        </span>
      )}
      {ed.snapLabel && (
        <span className="inline-flex flex-none items-center gap-1 rounded-chip bg-(--color-surface-success) px-2 py-0.5 font-title text-(--color-success)">
          <Crosshair aria-hidden="true" className="size-4 shrink-0" />
          {ed.snapLabel}
        </span>
      )}
      {ed.toolLock && (
        <span className="inline-flex flex-none items-center gap-1 rounded-chip bg-(--color-surface-accent) px-2 py-0.5 font-title text-(--color-accent)">
          <Lock aria-hidden="true" className="size-4 shrink-0" />
          Alat ditahan
        </span>
      )}
      {ed.notice && (
        <span role="status" className="flex-none rounded-chip bg-(--color-surface-error) px-2 py-0.5 font-title text-(--color-error)">
          {ed.notice}
        </span>
      )}
      {local && <span className="flex-none text-(--color-muted) tabular-nums">x {unit(local[0], 'm', 2)} · y {unit(local[1], 'm', 2)}</span>}
      {sync !== 'online' && <span className="flex-none font-title text-(--color-error)">Offline</span>}
      <div role="group" aria-label="Bantu gambar" className="flex flex-none items-center max-[700px]:overflow-x-auto">
        <StatusToggle label="Snap" on={ed.snapOn} onChange={ed.toggleSnap} title="Snap ke titik, tengah, dan garis sejajar (F3 · tahan Alt = mati sementara)" />
        <StatusToggle label="Grid" detail={ed.grid ? fmtGrid(ed.grid) : undefined} on={ed.grid > 0} onChange={() => ed.setGrid(nextGrid(ed.grid))} title="Grid snap: klik bergilir mati, 0,5, 1, 2, 5 m" />
        <StatusToggle label="Ortho" on={ed.ortho} onChange={ed.toggleOrtho} title="Ortho 45° (F8 · tahan Shift)" />
        <StatusToggle label="Magnet" on={ed.wallMagnet} onChange={ed.toggleWallMagnet} title="Magnet tembok untuk perangkat dan belokan kabel" />
        <span aria-hidden className="mx-1 h-4 w-px bg-(--color-border)" />
        <button
          type="button"
          aria-label="Bantuan dan pintasan"
          aria-pressed={ed.help}
          title="Bantuan dan pintasan (?)"
          onClick={() => ed.setHelp(!ed.help)}
          className={cx('grid size-7 cursor-pointer place-items-center rounded-ctl text-caption font-title transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) pointer-coarse:size-11', ed.help ? 'bg-(--color-surface-accent) text-(--color-accent)' : 'text-(--color-muted)')}
        >
          ?
        </button>
      </div>
    </div>
  )
}
