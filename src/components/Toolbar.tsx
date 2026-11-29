import { redo, undo, useUndo } from '../collab'
import { useDataStore } from '../dataStore'
import { useMapStore } from '../store'
import { useEditorStable, type Tool } from '../editorStore'
import type { DeviceType, StairShape } from '../types'
import { SHAPES } from '../stairs'
import { cx, floating, kbd } from '../ui'
import { Dialog } from './ui/Dialog'
import { Cable, CircleHelp, CornerDownRight, Crosshair, DoorOpen, Focus, Footprints, Frame, Hexagon, Magnet, MousePointer2, Redo2, Router, Ruler, Server, Square, SquareDashed, Undo2, Waypoints, Wifi, type LucideIcon } from 'lucide-react'

// Tombol toolbar: ikon, aktif = aksen. Nama + pintasan muncul sebagai tooltip di bawah tombol.
const tb = (on = false, toggle = false) => cx(
  'group/tb relative flex h-9 min-w-9 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 text-body font-title whitespace-nowrap transition-colors duration-(--motion-dur-fast) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) disabled:cursor-default disabled:opacity-35 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
  on
    ? (toggle
      ? 'bg-(--color-surface-accent) text-(--color-accent) ring-1 ring-(--color-accent)/40 ring-inset'
      : 'bg-(--color-accent-fill) text-(--color-on-fill)')
    : 'text-(--color-muted) enabled:hover:bg-(--color-surface) enabled:hover:text-(--color-fg)',
)
const tbSel = 'h-9 cursor-pointer rounded-full border border-(--color-border-strong) bg-(--color-bg) px-3 text-body text-(--color-fg) hover:border-(--color-fg)/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) pointer-coarse:min-h-11'
const sep = <span className="mx-1 h-6 w-px flex-none bg-(--color-border)" />
function Tip({ label, k }: { label: string; k?: string }) {
  return (
    <span className="on-ink pointer-events-none absolute top-full left-1/2 z-20 mt-2 hidden -translate-x-1/2 items-center gap-1.5 rounded-chip bg-(--color-ink) px-2 py-1 text-caption font-title whitespace-nowrap text-(--color-on-ink) shadow-float group-hover/tb:flex group-focus-visible/tb:flex">
      {label}
      {k && <kbd className="rounded-chip bg-(--color-on-ink)/15 px-1 font-mono text-micro text-(--color-on-ink)">{k}</kbd>}
    </span>
  )
}
function TB({ icon: I, label, k, on, text, toggle, ...rest }: { icon: LucideIcon; label: string; k?: string; on?: boolean; text?: boolean; toggle?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={tb(on, toggle)} aria-label={label} aria-pressed={on} {...rest}><I aria-hidden="true" className="size-4.5" strokeWidth={2} />{text && <span>{label}</span>}<Tip label={label} k={k} /></button>
}
// Label kecil di atas kelompok tombol
const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="flex flex-col items-start"><span className="px-1 text-micro font-title text-(--color-muted) max-[700px]:hidden">{title}</span><div className="flex items-center gap-0.5">{children}</div></div>
)

const SHORTCUTS: [string, string][] = [
  ['V', 'Pilih'], ['B', 'Kotak (di mode gedung: denah gedung baru)'], ['P', 'Poligon'], ['T', 'Tangga; T lagi = ganti bentuk: lurus, bordes tengah, U'], ['O', 'Void: kotak ber-X = bukaan tanpa lantai'], ['D', 'Pintu (klik di sisi ruangan)'], ['M', 'Penggaris'], ['K', 'Kabel'], ['1-4', 'Router / Switch / AP / Server'],
  ['X', 'Mode fokus (grid + penggaris, peta disembunyikan)'], ['F', 'Zoom ke pilihan / gedung'], ['L', 'Kunci / buka kunci ruangan'], ['R / Shift+R', 'Putar ±90°'],
  ['Ctrl+C / V / D', 'Salin / tempel / duplikat'], ['Ctrl+J', 'Gabungkan ruangan terpilih jadi satu'], ['Ctrl+Z / Y', 'Undo / redo (hanya perubahanmu)'], ['Ctrl+A', 'Pilih semua'], ['Tab / Shift+Tab (fokus di peta)', 'Pilih objek berikutnya / sebelumnya di lantai ini'], ['Delete', 'Hapus pilihan'], ['Panah (Shift)', 'Geser 0,5 m (5 m)'],
  ['Shift+klik / Shift+seret', 'Tambah pilihan / kotak pilih'], ['Shift saat gambar', 'Ortho 45° (kotak: persegi)'], ['Alt (tahan)', 'Matikan snap sementara'], ['F3 / F8', 'Snap / ortho on-off'],
  ['Ketik angka saat gambar', '5x3 + Enter (kotak), 4 atau 4a90 + Enter (poligon/ukur)'], ['Enter / Esc', 'Selesai poligon / batal'], ['?', 'Buka lembar ini'],
]

const FEATURES: [string, string][] = [
  ['Gedung > lantai > ruangan', 'Tiga level dengan warna berbeda. Ruangan, perangkat, dan pintu tidak bisa keluar dari denah gedung; gedung tidak boleh saling menimpa.'],
  ['Overview', 'Awal: semua gedung tersorot. Zoom dekat = langsung terlihat isi lantai dasar semua gedung. Klik gedung (di peta atau daftar) untuk masuk; zoom out manual = kembali ke overview.'],
  ['Mode fokus', 'Peta dasar diganti kanvas netral berisi grid per meter dan penggaris (titik nol di pojok kiri-bawah gedung). Di luar denah gedung diredam. Garis bidik mengikuti kursor.'],
  ['Tangga', 'Pilih bentuk (lurus, bordes tengah, U) dan lantai tujuan di toolbar, lalu gambar kotaknya mulai dari ujung bawah: tangga tampil di semua lantai dari asal sampai tujuan dengan jejak yang sama. Geser, ubah ukuran, atau ganti bentuk di satu lantai = semua lantai ikut. Klik tangga untuk melihat jumlah anak tangga dan peringatan kenyamanan; ubah rentang lantai (Dari / Sampai), bentuk, atau arah di panel kiri.'],
  ['Pintu', 'Menempel di sisi ruangan, bisa digeser sepanjang sisi, lebar bisa diatur. Ikut bergerak/terhapus bersama ruangannya.'],
  ['Perangkat & kabel', 'Router/switch/AP/server dengan model, MAC, port, preset. Kabel UTP/fiber/wireless, rute siku otomatis, belokan manual, panjang otomatis, peringatan port kelebihan.'],
  ['Snap ala CAD', 'Titik sudut/tengah sisi/perangkat, garis bantu sejajar, ukuran sama, grid. Ketik ukuran pasti. Dimensi tampil langsung.'],
  ['Kolaborasi', 'Banyak orang mengedit bersamaan seperti Google Docs: kursor dan nama tampil, otomatis tersimpan. Undo hanya membatalkan perubahanmu; "Urungkan semua" mengembalikan semua perubahanmu di sesi ini.'],
  ['Warna', 'Warna gedung, lantai, dan ruangan bisa diubah (tombol reset mengembalikan ke bawaan). Kunci ruangan agar tidak tergeser.'],
  ['Data', 'Ekspor/impor JSON dan CSV ada di bagian "Data" di panel editor.'],
  ['Kabel antar lantai & gedung', 'Alat Kabel: klik perangkat asal, ganti lantai/gedung, klik perangkat tujuan. Atau pilih perangkat > "Sambung kabel ke perangkat…". Antar lantai tampil sebagai cincin (klik = lompat ke ujung lain); antar gedung (backbone) tampil sebagai garis tebal di peta. Panjang termasuk kenaikan vertikal (3,5 m/lantai; backbone turun ke lantai dasar). Panel "Backbone & antar lantai" memantau statusnya.'],
  ['Status live', 'Server mem-ping IP semua perangkat tiap 15 detik (Mati setelah 2 kali gagal). Titik perangkat bergaris merah = Mati, riwayat naik/turun di panel kiri. Saklar "Pakai status hasil ping" bisa dimatikan.'],
  ['Analisis jaringan', 'Jalur kabel terpendek antar dua perangkat (meter, hop) dan dampak jika satu perangkat mati; hasilnya disorot di peta dan di diagram topologi.'],
  ['Topologi', 'Tab "Topologi": diagram otomatis router, switch, dan AP. Klik perangkat untuk membukanya di peta.'],
  ['Coverage WiFi', 'Perkiraan sinyal AP per lantai (heatmap), memperhitungkan tembok dan daya pancar AP. Persentase area tanpa sinyal layak ikut dihitung.'],
  ['Port', 'Kotak port per perangkat: hijau = terpakai, merah = bentrok. Di mode edit bisa isi VLAN/catatan per port dan memasang kabel ke port.'],
  ['Laporan', 'PDF denah per lantai + tabel, dan Excel inventaris perangkat/kabel (panel kiri > Laporan).'],
  ['Riwayat & versi', 'Log siapa mengubah apa, snapshot otomatis tiap ±5 menit, simpan versi bernama, dan kembalikan seluruh data ke versi lama (di panel editor).'],
  ['Periksa denah', 'Tab "Periksa" di panel kiri: daftar masalah di semua gedung (IP ganda/tidak valid, MAC salah, port kelebihan, perangkat di luar ruangan, ruangan tanpa nama atau saling menimpa, tangga tanpa tujuan atau tidak nyaman). Klik = buka objeknya.'],
  ['Cari', 'Tab "Cari": cari ruangan (nama, kode, fungsi) dan perangkat (nama, IP, MAC, model) di semua gedung. Klik hasil = pindah ke lantainya dan memilihnya.'],
  ['Lantai', 'Urutan lantai bisa ditukar (naik/turun). Lantai baru bisa disisipkan di bawah lantai aktif, termasuk di paling bawah untuk basement. Tinggi tiap lantai bisa diatur (bawaan 3,5 m) dan dipakai untuk panjang kabel antar lantai serta jumlah anak tangga.'],
  ['Info ruangan', 'Ruangan punya kode/nomor, fungsi, dan kapasitas. Kode tampil di label peta; ukuran dan luas tampil di bawah nama saat zoom dekat (bisa dimatikan di tab Alat).'],
  ['Pilih banyak', 'Shift+klik atau Shift+seret: panel menampilkan rata/sebar, samakan ukuran, gabung, putar, warna, jenis, dan kunci untuk semua yang terpilih.'],
  ['Layar sentuh', 'Seret pegangan dan objek terpilih dengan satu jari; dua jari = geser/zoom peta.'],
  ['Gabung ruangan', 'Pilih 2 ruangan atau lebih, lalu klik "Gabungkan ruangan" (atau Ctrl+J). Syarat: satu lantai, tidak terkunci, dan saling bersentuhan atau bertumpuk; kalau tidak, muncul pesan dan tidak ada yang berubah. Hasilnya satu poligon dengan nama dan properti ruangan yang pertama dipilih. Pintu di dinding bersama dibuang karena kini ada di dalam ruangan, pintu lain ikut ke ruangan hasil. Tautan tangga dan nama ruang di perangkat ikut diperbarui.'],
  ['Gabung lantai', 'Centang 2 lantai atau lebih di daftar lantai, lalu klik "Gabungkan N lantai ke …". Ruangan, perangkat, dan pintu pindah ke lantai terendah yang dicentang; lantai lainnya dihapus dan lantai di atasnya turun level. Tangga yang tadinya menghubungkan lantai-lantai itu kehilangan tujuannya karena kini satu lantai.'],
  ['Gabung gedung', 'Di bagian "Gabungkan gedung ke …", centang gedung lain lalu klik tombol gabung. Denah disatukan dan lantai selevel digabung (nama dan warna lantai gedung aktif yang dipakai); level yang hanya ada di gedung lain ditambahkan. Isi gedung lain pindah ke gedung aktif, lalu gedung itu dihapus. Gagal kalau denah tidak bersentuhan, atau hasil gabungan menimpa gedung lain.'],
]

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

// Toolbar melayang ala CAD di atas peta (di area aman kanan panel kiri) + lembar bantuan pintasan
export default function Toolbar({ padLeft = 0 }: { padLeft?: number }) {
  const ed = useEditorStable()
  const past = useUndo((s) => s.canUndo)
  const future = useUndo((s) => s.canRedo)
  const bmode = ed.mode === 'building'
  const draw: { id: Tool; label: string; key: string; icon: LucideIcon }[] = [
    { id: bmode ? 'brect' : 'rect', label: bmode ? 'Gedung kotak' : 'Ruangan kotak', key: 'B', icon: Square },
    { id: bmode ? 'bpoly' : 'poly', label: bmode ? 'Gedung poligon' : 'Ruangan poligon', key: 'P', icon: Hexagon },
    ...(bmode ? [] : [{ id: 'stair' as Tool, label: 'Tangga', key: 'T', icon: Footprints }, { id: 'void' as Tool, label: 'Void (bukaan)', key: 'O', icon: SquareDashed }, { id: 'door' as Tool, label: 'Pintu', key: 'D', icon: DoorOpen }]),
  ]
  const devs: { id: DeviceType; label: string; icon: LucideIcon }[] = [{ id: 'router', label: 'Router', icon: Router }, { id: 'switch', label: 'Switch', icon: Waypoints }, { id: 'ap', label: 'Access point', icon: Wifi }, { id: 'server', label: 'Server', icon: Server }]

  return (
    <>
      <div
        className={cx('pointer-events-none absolute right-0 z-3 flex flex-col items-center gap-1.5 pr-16 pl-3 max-[900px]:items-start max-[900px]:pr-14', ed.focus ? 'top-8.5' : 'top-3')}
        style={{ left: padLeft }}
      >
        <div className={cx(floating, 'pointer-events-auto flex w-max max-w-full flex-wrap items-end justify-center gap-x-1 gap-y-1 px-2 pt-1 pb-1.5 max-[900px]:flex-nowrap max-[900px]:items-center max-[900px]:justify-start max-[900px]:overflow-x-auto max-[900px]:py-1.5')}>
          <Group title="Pilih">
            <TB icon={MousePointer2} label="Pilih" k="V" on={ed.tool === 'select'} onClick={() => ed.setTool('select')} />
            <TB icon={Ruler} label="Ukur" k="M" on={ed.tool === 'ruler'} onClick={() => ed.setTool('ruler')} />
          </Group>
          {sep}
          <Group title={bmode ? 'Gedung' : 'Gambar'}>
            {draw.map((t) => <TB key={t.id} icon={t.icon} label={t.label} k={t.key} on={ed.tool === t.id} onClick={() => ed.setTool(t.id)} />)}
          </Group>
          {!bmode && <>
            {sep}
            <Group title="Jaringan">
              {devs.map((d, i) => <TB key={d.id} icon={d.icon} label={d.label} k={String(i + 1)} on={ed.tool === 'device' && ed.deviceType === d.id} onClick={() => ed.setTool('device', d.id)} />)}
              <TB icon={Cable} label="Kabel" k="K" on={ed.tool === 'link'} onClick={() => ed.setTool('link')} />
            </Group>
          </>}
          {sep}
          <Group title="Bantu">
            <TB icon={Crosshair} label="Snap (tahan Alt = mati sementara)" toggle k="F3" on={ed.snapOn} onClick={ed.toggleSnap} />
            <TB icon={CornerDownRight} label="Ortho 45°" toggle k="F8" on={ed.ortho} onClick={ed.toggleOrtho} />
            <TB icon={Magnet} label="Magnet tembok (perangkat & belokan kabel)" toggle on={ed.wallMagnet} onClick={ed.toggleWallMagnet} />
            <label className="group/tb relative flex items-center gap-1 text-(--color-muted)" aria-label="Grid snap">
              <select className={tbSel} aria-label="Grid snap" value={ed.grid} onChange={(e) => ed.setGrid(Number(e.target.value))}>
                {[0, 0.5, 1, 2, 5].map((g) => <option key={g} value={g}>{g ? `Grid ${g} m` : 'Grid mati'}</option>)}
              </select>
              <Tip label="Grid snap" />
            </label>
          </Group>
          {sep}
          <Group title="Tampilan">
            <TB icon={Frame} label="Mode fokus: kanvas grid + penggaris" toggle k="X" on={ed.focus} disabled={bmode} onClick={ed.toggleFocus} />
            <TB icon={Focus} label="Zoom ke pilihan / gedung" k="F" onClick={ed.requestFit} />
          </Group>
          {sep}
          <div className="flex items-center gap-0.5 self-center">
            <TB icon={Undo2} label="Urungkan" k="Ctrl+Z" disabled={!past} onClick={() => undo()} />
            <TB icon={Redo2} label="Ulangi" k="Ctrl+Y" disabled={!future} onClick={() => redo()} />
            <TB icon={CircleHelp} label="Bantuan & pintasan" toggle k="?" on={ed.help} onClick={() => ed.setHelp(!ed.help)} />
          </div>
        </div>
        {ed.tool === 'stair' && (
          <div className={cx(floating, 'pointer-events-auto flex w-max max-w-full flex-wrap items-center gap-1.5 p-1.5')}>
            <span className="px-1 text-caption font-title text-(--color-muted)">Tangga</span>
            <StairOptions />
          </div>
        )}
      </div>
      <Dialog open={ed.help} onClose={() => ed.setHelp(false)} title="Bantuan & pintasan editor" size="lg">
        <h3 className="mb-1 text-micro font-title text-(--color-muted)">Fitur penting</h3>
        <dl className="space-y-2">{FEATURES.map(([t, d]) => <div key={t}><dt className="text-body font-title text-(--color-fg)">{t}</dt><dd className="text-body text-(--color-muted)">{d}</dd></div>)}</dl>
        <h3 className="mt-5 mb-1 text-micro font-title text-(--color-muted)">Pintasan keyboard</h3>
        <table className="text-body"><tbody>{SHORTCUTS.map(([k, d]) => <tr key={k}><td className="py-1 pr-3 align-top"><kbd className={kbd}>{k}</kbd></td><td className="py-1 text-(--color-muted)">{d}</td></tr>)}</tbody></table>
      </Dialog>
    </>
  )
}
