import { useSync } from '../collab'
import { useEditor, usePointer } from '../editorStore'
import { useDataStore } from '../dataStore'
import { bbox, mPerDeg, type Pt } from '../geo'
import { useMapStore } from '../store'

// Kalimat panduan sesuai alat dan langkah yang sedang berjalan
function hint(ed: ReturnType<typeof useEditor.getState>, nSel: number): string {
  const n = ed.draft.length
  switch (ed.tool) {
    case 'stair': return n ? `Klik sudut seberang ${ed.stairKind === 'flat' ? 'bordes' : ed.stairKind === 'u' ? 'tangga U (dua lajur berdampingan + bordes di ujung jauh; tujuan beberapa lantai = menerus)' : ed.stairKind === 'landing' ? 'tangga + bordes (dibagi 3 di sisi terpanjang: tangga bawah, bordes, tangga atas)' : 'tangga (pasangannya di lantai tujuan dibuat otomatis)'} · ketik ukuran mis. 1.2x3 · Shift = persegi · Esc batal` : 'Klik sudut pertama · lantai tujuan, landai, dan jenis dipilih di toolbar · T lagi = ganti tangga/bordes'
    case 'void': return n ? 'Klik sudut seberang void (bukaan tanpa lantai) · Esc batal' : 'Klik sudut pertama void (ruang kosong tanpa lantai)'
    case 'rect': case 'brect':
      return n ? 'Klik sudut seberang · ketik ukuran (mis. 5x3) lalu Enter · Shift = persegi · Esc batal' : `Klik sudut pertama ${ed.tool === 'brect' ? 'denah gedung' : 'ruangan'} · snap ke titik sudut/tengah/garis sejajar`
    case 'poly': case 'bpoly':
      return n ? `Titik ${n + 1}: klik, atau ketik panjang (4) / panjang+sudut (4a90) lalu Enter · Shift/F8 = ortho · ${n >= 3 ? 'Enter/dobel klik = selesai · ' : ''}Backspace = undo titik` : 'Klik titik pertama poligon'
    case 'door': return 'Klik di sisi ruangan untuk menaruh pintu (lebar diatur di panel Gambar) · seret tanda untuk menggeser · Esc selesai'
    case 'device': return `Klik untuk menaruh ${ed.deviceType} · Esc selesai`
    case 'link': return ed.linkFrom ? 'Klik perangkat tujuan kabel · boleh ganti lantai / gedung dulu (kabel antar lantai / backbone) · klik perangkat sama = batal' : 'Klik perangkat asal kabel'
    case 'ruler': return n === 1 ? 'Klik titik kedua · atau ketik jarak lalu Enter' : 'Klik titik pertama untuk mengukur'
    default:
      return ed.mode === 'building' ? 'Mode gedung: seret handle untuk ubah denah · klik gedung lain untuk memilih · F = zoom ke gedung'
        : nSel ? `${nSel} terpilih · panah geser · R putar · L kunci · Ctrl+D duplikat · Delete hapus · F zoom ke pilihan` : 'Klik objek untuk memilih · Shift+klik tambah · Shift+seret = kotak pilih · ? = pintasan'
  }
}

// Bar status bawah: panduan langkah, snap aktif, ukuran yang diketik, koordinat kursor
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
    <div className="pointer-events-none absolute right-3 bottom-7 left-3 z-3 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 on-ink rounded-xl bg-ink/90 px-3.5 py-2 text-xs text-slate-100 shadow-lg backdrop-blur max-[700px]:bottom-12">
      <span className="flex-[1_1_320px]">{hint(ed, nSel)}</span>
      {ed.numInput && <span className="rounded-md bg-primary-500 px-2 py-0.5 text-[13px] font-bold">⌨ {ed.numInput}</span>}
      {ed.snapLabel && <span className="font-semibold text-emerald-300">◇ {ed.snapLabel}</span>}
      {ed.notice && <span className="font-semibold text-red-300">{ed.notice}</span>}
      <span className="tabular-nums text-slate-400">{ed.focus ? 'FOKUS · ' : ''}{ed.snapOn ? 'SNAP' : 'snap off'} · {ed.ortho ? 'ORTHO' : 'ortho off'}{ed.grid ? ` · GRID ${ed.grid} m` : ''}{sync !== 'online' ? ' · offline' : ''}</span>
      {local ? <span className="font-mono text-slate-300 tabular-nums">x {local[0].toFixed(2)} m · y {local[1].toFixed(2)} m</span>
        : p && <span className="font-mono text-slate-400 tabular-nums">{p[1].toFixed(6)}, {p[0].toFixed(6)}</span>}
    </div>
  )
}
