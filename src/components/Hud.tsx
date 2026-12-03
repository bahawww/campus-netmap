import { Crosshair, Keyboard, Lock } from '../icons'
import { useSync } from '../collab'
import { useEditor, usePointer } from '../editorStore'
import { useDataStore } from '../dataStore'
import { bbox, mPerDeg, type Pt } from '../geo'
import { cx, floating } from '../ui'
import { useMapStore } from '../store'
import { unit } from '../format'

// Kalimat panduan sesuai alat dan langkah yang sedang berjalan
function hint(ed: ReturnType<typeof useEditor.getState>, nSel: number): string {
  const n = ed.draft.length
  switch (ed.tool) {
    case 'stair': return n ? `Klik sudut seberang ${ed.stairKind === 'u' ? 'tangga U (dua lajur + bordes di ujung jauh)' : ed.stairKind === 'landing' ? 'tangga + bordes di tengah' : 'tangga'} (salinan di lantai tujuan dan lantai antara dibuat otomatis) · ketik ukuran mis. 1.2x3 · Shift = persegi · Esc batal` : 'Klik sudut pertama (ujung bawah tangga) · bentuk, lantai tujuan, landai dipilih di toolbar · T lagi = ganti bentuk'
    case 'void': return n ? 'Klik sudut seberang void (bukaan tanpa lantai) · Esc batal' : 'Klik sudut pertama void (ruang kosong tanpa lantai)'
    case 'rect': case 'brect':
      return n ? 'Klik sudut seberang · ketik ukuran (mis. 5x3) lalu Enter · Shift = persegi · Esc batal' : `Klik sudut pertama ${ed.tool === 'brect' ? (ed.shape === 'floor' ? 'bentuk lantai' : 'denah gedung') : 'ruangan'} · snap ke titik sudut/tengah/garis sejajar`
    case 'poly': case 'bpoly':
      return n ? `Titik ${n + 1}: klik, atau ketik panjang (4) / panjang+sudut (4a90) lalu Enter · Shift/F8 = ortho · ${n >= 3 ? 'Enter/dobel klik = selesai · ' : ''}Backspace = undo titik` : 'Klik titik pertama poligon'
    case 'split': return n ? 'Klik titik akhir garis potong (harus menembus ruangan) · ketik panjang atau panjang+sudut lalu Enter · Shift/F8 = ortho · Esc batal' : 'Klik titik awal garis potong · ruangan terpilih saja yang dipotong, tanpa pilihan = semua ruangan yang ditembus'
    case 'door': return 'Klik di sisi ruangan untuk menaruh pintu (lebar diatur di panel Gambar) · seret tanda untuk menggeser · Esc selesai'
    case 'device': return `Klik untuk menaruh ${ed.deviceType} · Esc selesai`
    case 'link': return ed.linkFrom ? 'Klik perangkat tujuan kabel · Shift+klik = tetap dari perangkat asal (banyak kabel sekaligus) · boleh ganti lantai / gedung dulu · klik perangkat sama = selesai' : 'Klik perangkat asal kabel'
    case 'ruler': return n === 1 ? 'Klik titik kedua · atau ketik jarak lalu Enter' : 'Klik titik pertama untuk mengukur'
    default:
      return ed.mode === 'building' ? (ed.shape === 'floor' ? 'Bentuk lantai: seret handle untuk ubah bentuk · B/P gambar ulang · harus memuat isi lantai dan di dalam denah gedung · F = zoom' : 'Mode gedung: seret handle untuk ubah denah · klik gedung lain untuk memilih · F = zoom ke gedung')
        : nSel ? `${nSel} terpilih · panah geser · R putar · L kunci · Ctrl+D duplikat · Delete hapus · F zoom ke pilihan` : 'Klik objek untuk memilih · Shift+klik tambah · Shift+seret = kotak pilih · ? = pintasan' // rincian arah kotak pilih ada di bantuan (?): petunjuk tetap satu baris di ponsel
  }
}

// Bar status bawah di area aman peta: panduan langkah, snap aktif, ukuran yang diketik, koordinat kursor
export default function Hud() {
  const ed = useEditor()
  const p = usePointer((s) => s.p)
  const sync = useSync((s) => s.status)
  const nSel = ed.selectedIds.length
  // Mode fokus: posisi kursor dalam meter dari pojok kiri-bawah gedung (titik nol penggaris), bukan lintang/bujur
  const buildingId = useMapStore((s) => s.buildingId)
  const outline = useDataStore((s) => s.data?.buildings.find((b) => b.id === buildingId)?.outline) as Pt[] | undefined
  const local = ed.focus && p && outline?.length ? (() => { const b = bbox(outline), m = mPerDeg((b.minY + b.maxY) / 2); return [(p[0] - b.minX) * m.x, (p[1] - b.minY) * m.y] })() : null
  return (
    <div
      className={cx(floating, 'enter pointer-events-none flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-caption')}
    >
      <span className="flex-[1_1_320px]">{hint(ed, nSel)}</span>
      {ed.numInput && (
        <span className="inline-flex items-center gap-1 rounded-full bg-(--color-accent-fill) px-2 py-0.5 text-body font-title text-(--color-on-fill)">
          <Keyboard aria-hidden="true" className="size-4 shrink-0" />
          {ed.numInput}
        </span>
      )}
      {ed.snapLabel && (
        <span className="inline-flex items-center gap-1 rounded-full bg-(--color-surface-success) px-2 py-0.5 font-title text-(--color-success)">
          <Crosshair aria-hidden="true" className="size-4 shrink-0" />
          {ed.snapLabel}
        </span>
      )}
      {ed.toolLock && (
        <span className="inline-flex items-center gap-1 rounded-full bg-(--color-surface-accent) px-2 py-0.5 font-title text-(--color-accent)">
          <Lock aria-hidden="true" className="size-4 shrink-0" />
          Alat terkunci
        </span>
      )}
      {ed.notice && (
        <span role="status" className="rounded-full bg-(--color-surface-error) px-2 py-0.5 font-title text-(--color-error)">
          {ed.notice}
        </span>
      )}
      <span className="text-(--color-on-ink)/75 tabular-nums">
        {ed.focus ? 'Fokus · ' : ''}{ed.snapOn ? 'Snap' : 'Snap mati'} · {ed.ortho ? 'Ortho' : 'Ortho mati'}{ed.grid ? ` · Grid ${ed.grid} m` : ''}{sync !== 'online' ? ' · Offline' : ''}
      </span>
      {local ? <span className="text-(--color-on-ink) tabular-nums">x {unit(local[0], 'm', 2)} · y {unit(local[1], 'm', 2)}</span>
        : p && <span className="text-(--color-on-ink)/75 tabular-nums">{p[1].toFixed(6)}, {p[0].toFixed(6)}</span>}
    </div>
  )
}
