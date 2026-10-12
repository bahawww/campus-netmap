import { redo, undo, useUndo } from '../collab'
import { useDataStore } from '../dataStore'
import { useMapStore } from '../store'
import { useEditor, type Tool } from '../editorStore'
import type { DeviceType } from '../types'

const SHORTCUTS: [string, string][] = [
  ['V', 'Pilih'], ['B', 'Kotak (di mode gedung: denah gedung baru)'], ['P', 'Poligon'], ['T', 'Tangga; T lagi = ganti jenis: lurus → lurus + bordes → U → bordes saja'], ['O', 'Void: kotak ber-X = bukaan tanpa lantai'], ['D', 'Pintu (klik di sisi ruangan)'], ['M', 'Penggaris'], ['K', 'Kabel'], ['1-4', 'Router / Switch / AP / Server'],
  ['X', 'Mode fokus (grid + penggaris, peta disembunyikan)'], ['F', 'Zoom ke pilihan / gedung'], ['L', 'Kunci / buka kunci ruangan'], ['R / Shift+R', 'Putar ±90°'],
  ['Ctrl+C / V / D', 'Salin / tempel / duplikat'], ['Ctrl+J', 'Gabungkan ruangan terpilih jadi satu'], ['Ctrl+klik tangga/bordes pudar', 'Pilih tangga aslinya dari lantai ini (tanpa pindah lantai); klik biasa = pindah ke lantai asal'], ['Ctrl+Z / Y', 'Undo / redo (hanya perubahanmu)'], ['Ctrl+A', 'Pilih semua'], ['Delete', 'Hapus pilihan'], ['Panah (Shift)', 'Geser 0,5 m (5 m)'],
  ['Shift+klik / Shift+seret', 'Tambah pilihan / kotak pilih'], ['Shift saat gambar', 'Ortho 45° (kotak: persegi)'], ['Alt (tahan)', 'Matikan snap sementara'], ['F3 / F8', 'Snap / ortho on-off'],
  ['Ketik angka saat gambar', '5x3 + Enter (kotak), 4 atau 4a90 + Enter (poligon/ukur)'], ['Enter / Esc', 'Selesai poligon / batal'], ['?', 'Buka lembar ini'],
]

const FEATURES: [string, string][] = [
  ['Gedung > lantai > ruangan', 'Tiga level dengan warna berbeda. Ruangan, perangkat, dan pintu tidak bisa keluar dari denah gedung; gedung tidak boleh saling menimpa.'],
  ['Overview', 'Awal: semua gedung tersorot. Zoom dekat = langsung terlihat isi lantai dasar semua gedung. Klik gedung (di peta atau daftar) untuk masuk; zoom out manual = kembali ke overview.'],
  ['Mode fokus', 'Peta dasar diganti kanvas putih berisi grid per meter dan penggaris (titik nol di pojok kiri-bawah gedung). Di luar denah gedung abu-abu. Garis bidik mengikuti kursor.'],
  ['Tangga', 'Pilih jenis (lurus, lurus + bordes, U, bordes saja) dan lantai tujuan di toolbar, lalu gambar kotaknya: segmen di lantai tujuan dibuat otomatis. Tujuan beberapa lantai dengan tangga U = tangga menerus. Klik tangga untuk melihat arah, jumlah anak tangga, dan peringatan kenyamanan; ubah tujuan, balik arah, atau susunan segmennya di panel kiri. Bordes tampil pudar di lantai sebelahnya (klik = pindah ke lantainya).'],
  ['Pintu', 'Menempel di sisi ruangan, bisa digeser sepanjang sisi, lebar bisa diatur. Ikut bergerak/terhapus bersama ruangannya.'],
  ['Perangkat & kabel', 'Router/switch/AP/server dengan model, MAC, port, preset. Kabel UTP/fiber/wireless, rute siku otomatis, belokan manual, panjang otomatis, peringatan port kelebihan.'],
  ['Snap ala CAD', 'Titik sudut/tengah sisi/perangkat, garis bantu sejajar, ukuran sama, grid. Ketik ukuran pasti. Dimensi tampil langsung.'],
  ['Kolaborasi', 'Banyak orang mengedit bersamaan seperti Google Docs: kursor dan nama tampil, otomatis tersimpan. Undo hanya membatalkan perubahanmu; "Batal edit" mengurungkan semua perubahanmu di sesi ini.'],
  ['Warna', 'Warna gedung, lantai, dan ruangan bisa diubah (tombol ↺ = bawaan). Kunci ruangan agar tidak tergeser.'],
  ['Data', 'Ekspor/impor JSON dan CSV ada di bagian "Data" di panel editor.'],
  ['Kabel antar lantai & gedung', 'Alat Kabel: klik perangkat asal, ganti lantai/gedung, klik perangkat tujuan. Atau pilih perangkat > "Sambung kabel ke perangkat…". Antar lantai tampil sebagai cincin (klik = lompat ke ujung lain); antar gedung (backbone) tampil sebagai garis tebal di peta. Panjang termasuk kenaikan vertikal (3,5 m/lantai; backbone turun ke lantai dasar). Panel "Backbone & antar lantai" memantau statusnya.'],
  ['Status live', 'Server mem-ping IP semua perangkat tiap 15 detik (DOWN setelah 2 kali gagal). Titik perangkat bergaris merah = DOWN, riwayat naik/turun di panel kiri. Saklar "Pakai status hasil ping" bisa dimatikan.'],
  ['Analisis jaringan', 'Jalur kabel terpendek antar dua perangkat (meter, hop) dan dampak jika satu perangkat mati; hasilnya disorot di peta dan di diagram topologi.'],
  ['Topologi', 'Tab "Topologi": diagram otomatis router → switch → AP. Klik perangkat untuk membukanya di peta.'],
  ['Coverage WiFi', 'Perkiraan sinyal AP per lantai (heatmap), memperhitungkan tembok dan daya pancar AP. Persentase area tanpa sinyal layak ikut dihitung.'],
  ['Port', 'Kotak port per perangkat: hijau = terpakai, merah = bentrok. Di mode edit bisa isi VLAN/catatan per port dan memasang kabel ke port.'],
  ['Laporan', 'PDF denah per lantai + tabel, dan Excel inventaris perangkat/kabel (panel kiri > Laporan).'],
  ['Riwayat & versi', 'Log siapa mengubah apa, snapshot otomatis tiap ±5 menit, simpan versi bernama, dan kembalikan seluruh data ke versi lama (di panel editor).'],
  ['Periksa denah', 'Tab "Periksa" di panel kiri: daftar masalah di semua gedung (IP ganda/tidak valid, MAC salah, port kelebihan, perangkat di luar ruangan, ruangan tanpa nama atau saling menimpa, tangga tanpa tujuan atau tidak nyaman). Klik = buka objeknya.'],
  ['Cari', 'Tab "Cari": cari ruangan (nama, kode, fungsi) dan perangkat (nama, IP, MAC, model) di semua gedung. Klik hasil = pindah ke lantainya dan memilihnya.'],
  ['Lantai', 'Urutan lantai bisa ditukar (▲ ▼). Lantai baru bisa disisipkan di bawah lantai aktif, termasuk di paling bawah untuk basement. Tinggi tiap lantai bisa diatur (bawaan 3,5 m) dan dipakai untuk panjang kabel antar lantai serta jumlah anak tangga.'],
  ['Info ruangan', 'Ruangan punya kode/nomor, fungsi, dan kapasitas. Kode tampil di label peta; ukuran dan luas tampil di bawah nama saat zoom dekat (bisa dimatikan di tab Alat).'],
  ['Pilih banyak', 'Shift+klik atau Shift+seret: panel menampilkan rata/sebar, samakan ukuran, gabung, putar, warna, jenis, dan kunci untuk semua yang terpilih.'],
  ['Layar sentuh', 'Seret pegangan dan objek terpilih dengan satu jari; dua jari = geser/zoom peta.'],
  ['Gabung ruangan', 'Pilih 2 ruangan atau lebih, lalu klik "⊕ Gabungkan ruangan" (atau Ctrl+J). Syarat: satu lantai, tidak terkunci, dan saling bersentuhan atau bertumpuk; kalau tidak, muncul pesan dan tidak ada yang berubah. Hasilnya satu poligon dengan nama dan properti ruangan yang pertama dipilih. Pintu di dinding bersama dibuang karena kini ada di dalam ruangan, pintu lain ikut ke ruangan hasil. Tautan tangga dan nama ruang di perangkat ikut diperbarui.'],
  ['Gabung lantai', 'Centang 2 lantai atau lebih di daftar lantai, lalu klik "⊕ Gabungkan N lantai ke …". Ruangan, perangkat, dan pintu pindah ke lantai terendah yang dicentang; lantai lainnya dihapus dan lantai di atasnya turun level. Tangga yang tadinya menghubungkan lantai-lantai itu kehilangan tujuannya karena kini satu lantai.'],
  ['Gabung gedung', 'Di bagian "Gabungkan gedung ke …", centang gedung lain lalu klik tombol gabung. Denah disatukan dan lantai selevel digabung (nama dan warna lantai gedung aktif yang dipakai); level yang hanya ada di gedung lain ditambahkan. Isi gedung lain pindah ke gedung aktif, lalu gedung itu dihapus. Gagal kalau denah tidak bersentuhan, atau hasil gabungan menimpa gedung lain.'],
]

// Opsi tangga baru: jenis, arah/lantai tujuan, landai. Tujuan "Otomatis" = lantai di atas (atau di bawah kalau ini lantai teratas).
const NO_FLOORS: { level: number; name: string }[] = []
function StairOptions() {
  const ed = useEditor()
  const level = useMapStore((s) => s.level)
  const floors = useDataStore((s) => s.data?.buildings.find((b) => b.id === useMapStore.getState().buildingId)?.floors ?? NO_FLOORS)
  const flat = ed.stairKind === 'flat'
  const auto = [level + 1, level - 1].map((l) => floors.find((f) => f.level === l)).find(Boolean) // lantai yang dipakai bila tujuan otomatis
  return (
    <>
      <select title="Jenis (T = ganti)" value={ed.stairKind} onChange={(e) => ed.setStairKind(e.target.value as 'tangga' | 'flat' | 'landing' | 'u')}>
        <option value="tangga">Tangga lurus</option><option value="landing">Tangga lurus + bordes</option><option value="u">Tangga U (putar balik, bisa menerus)</option><option value="flat">Bordes saja (ruang istirahat)</option>
      </select>
      {!flat && (
        <select title="Lantai tujuan tangga" value={ed.stairTo ?? ''} onChange={(e) => ed.setStairTo(e.target.value === '' ? null : Number(e.target.value))}>
          <option value="">Tujuan: {auto ? `${auto.level > level ? '↑' : '↓'} ${auto.name} (otomatis)` : 'otomatis'}</option>
          {floors.filter((f) => f.level !== level).map((f) => <option key={f.level} value={f.level}>{f.level > level ? '↑ Naik ke' : '↓ Turun ke'} {f.name}</option>)}
        </select>
      )}
      {!flat && <button className={ed.stairRamp ? 'on' : ''} title="Landai (ramp) alih-alih anak tangga" onClick={() => ed.setStairRamp(!ed.stairRamp)}>Landai</button>}
    </>
  )
}

// Toolbar melayang ala CAD di atas peta + lembar bantuan pintasan
export default function Toolbar() {
  const ed = useEditor()
  const past = useUndo((s) => s.canUndo)
  const future = useUndo((s) => s.canRedo)
  const bmode = ed.mode === 'building'
  const tools: { id: Tool; label: string; key: string }[] = [
    { id: 'select', label: 'Pilih', key: 'V' },
    { id: bmode ? 'brect' : 'rect', label: 'Kotak', key: 'B' },
    { id: bmode ? 'bpoly' : 'poly', label: 'Poligon', key: 'P' },
    { id: 'ruler', label: 'Ukur', key: 'M' },
    ...(bmode ? [] : [{ id: 'stair' as Tool, label: 'Tangga', key: 'T' }, { id: 'void' as Tool, label: 'Void', key: 'O' }, { id: 'door' as Tool, label: 'Pintu', key: 'D' }, { id: 'link' as Tool, label: 'Kabel', key: 'K' }]),
  ]
  const devs: { id: DeviceType; label: string }[] = [{ id: 'router', label: 'Router' }, { id: 'switch', label: 'Switch' }, { id: 'ap', label: 'AP' }, { id: 'server', label: 'Server' }]

  return (
    <>
      <div className={`toolbar${ed.focus ? ' low' : ''}`}>
        {tools.map((t) => <button key={t.id} className={ed.tool === t.id ? 'on' : ''} title={`${t.label} (${t.key})`} onClick={() => ed.setTool(t.id)}>{t.label}</button>)}
        {ed.tool === 'stair' && <StairOptions />}
        {!bmode && <span className="sep" />}
        {!bmode && devs.map((d, i) => <button key={d.id} className={ed.tool === 'device' && ed.deviceType === d.id ? 'on' : ''} title={`${d.label} (${i + 1})`} onClick={() => ed.setTool('device', d.id)}>{d.label}</button>)}
        <span className="sep" />
        <button disabled={!past} title="Undo (Ctrl+Z)" onClick={() => undo()}>↶</button>
        <button disabled={!future} title="Redo (Ctrl+Y)" onClick={() => redo()}>↷</button>
        <span className="sep" />
        <button className={ed.snapOn ? 'on' : ''} title="Snap ke sudut/tengah/garis bantu (F3). Tahan Alt = mati sementara" onClick={ed.toggleSnap}>Snap</button>
        <button className={ed.wallMagnet ? 'on' : ''} title="Magnet tembok: perangkat dan titik belok kabel menempel ke tembok ruangan saat ditaruh/diseret" onClick={ed.toggleWallMagnet}>🧲 Tembok</button>
        <button className={ed.ortho ? 'on' : ''} title="Ortho 45° (F8). Shift = sementara" onClick={ed.toggleOrtho}>Ortho</button>
        <select title="Grid snap" value={ed.grid} onChange={(e) => ed.setGrid(Number(e.target.value))}>
          {[0, 0.5, 1, 2, 5].map((g) => <option key={g} value={g}>{g ? `Grid ${g} m` : 'Grid mati'}</option>)}
        </select>
        <span className="sep" />
        <button className={ed.focus ? 'on' : ''} disabled={bmode} title="Mode fokus (X): sembunyikan peta, tampilkan kanvas grid + penggaris untuk gedung ini" onClick={ed.toggleFocus}>Fokus</button>
        <button title="Zoom ke pilihan / gedung (F)" onClick={ed.requestFit}>⤢</button>
        <button title="Pintasan keyboard (?)" onClick={() => ed.setHelp(!ed.help)}>?</button>
      </div>
      {ed.help && (
        <div className="help" onClick={() => ed.setHelp(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            <h3>Bantuan <button onClick={() => ed.setHelp(false)}>×</button></h3>
            <h4>Fitur penting</h4>
            <dl>{FEATURES.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
            <h4>Pintasan keyboard</h4>
            <table><tbody>{SHORTCUTS.map(([k, d]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{d}</td></tr>)}</tbody></table>
          </div>
        </div>
      )}
    </>
  )
}
