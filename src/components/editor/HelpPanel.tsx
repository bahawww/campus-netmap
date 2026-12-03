import { ArrowLeft } from '../../icons'
import { editorActions } from '../../editorActions'
import { extraShortcuts } from '../../editorKeys'
import { cx, kbd } from '../../ui'
import { Button } from '../ui/Button'

const SHORTCUTS: [string, string][] = [
  ['V', 'Pilih'], ['B', 'Kotak (di mode gedung: denah gedung baru)'], ['P', 'Poligon'], ['T', 'Tangga; T lagi = ganti bentuk: lurus, bordes tengah, U'], ['O', 'Void: kotak ber-X = bukaan tanpa lantai'], ['D', 'Pintu (klik di sisi ruangan)'], ['S', 'Potong ruangan: klik dua titik garis potong (ruangan cekung bisa jadi 3+ bagian)'], ['M', 'Penggaris'], ['K', 'Kabel'], ['1-4', 'Router / Switch / AP / Server'],
  ['X', 'Mode fokus (grid + penggaris, peta disembunyikan)'], ['F', 'Zoom ke pilihan / gedung'], ['L', 'Kunci / buka kunci ruangan'], ['U', 'Tampil / sembunyikan denah latar lantai ini'], ['R / Shift+R', 'Putar ±90°'],
  ['Ctrl+C / V / D', 'Salin / tempel / duplikat'], ['Ctrl+J', 'Gabungkan ruangan terpilih jadi satu'], ['Ctrl+Z / Y', 'Undo / redo (hanya perubahanmu)'], ['Ctrl+A', 'Pilih semua'], ['Ctrl+Shift+A', 'Pilih yang serupa (jenis/tipe sama di lantai ini)'], ['Klik kanan / tahan lama / Shift+F10', 'Menu aksi di peta (fokus di peta untuk Shift+F10)'], ['Tab / Shift+Tab (fokus di peta)', 'Pilih objek berikutnya / sebelumnya di lantai ini'], ['Delete', 'Hapus pilihan'], ['Panah (Shift)', 'Geser 0,5 m (5 m); grid aktif = 1 langkah grid (10×)'],
  ['Q', 'Kunci alat gambar: tetap aktif sesudah tiap bentuk'], ['Ctrl+X', 'Potong'], ['Ctrl+Shift+V', 'Tempel di tempat (koordinat sama)'], ['Ctrl+I', 'Balik pilihan'], ['F2', 'Ganti nama pilihan'], ['G', 'Taruh stamp aktif di kursor (2D)'],
  ['PageUp / PageDown', 'Ke lantai atas / bawah'], ['Alt+PageUp / PageDown', 'Pindahkan pilihan ke lantai atas / bawah'],
  ['Shift+klik / Shift+seret', 'Tambah pilihan / kotak pilih (ke kanan = terlingkup penuh, ke kiri = ikut yang tersentuh, Shift+Alt = kurangi)'], ['Shift saat gambar', 'Ortho 45° (kotak: persegi)'], ['Alt (tahan)', 'Matikan snap sementara'], ['F3 / F8', 'Snap / ortho on-off'],
  ['Ketik angka saat gambar', '5x3 + Enter (kotak), 4 atau 4a90 + Enter (poligon/ukur)'], ['Enter / Esc', 'Selesai poligon / batal'], ['?', 'Buka lembar ini'],
]

const FEATURES: [string, string][] = [
  ['Seret presisi', 'Satu seretan = satu langkah undo; Esc saat menyeret = batal. Ketik jarak sambil menyeret (3, 3x-2, 3a45) lalu lepas/Enter. Panduan jarak sama muncul di antara objek. Seret titik tengah sisi ruangan = dorong dinding.'],
  ['Kunci alat & papan klip', 'Q mengunci alat gambar supaya tetap aktif sesudah tiap bentuk. Ctrl+X potong, Ctrl+Shift+V tempel di tempat (koordinat sama, kabel antar perangkat ikut). Kotak pilih kanan→kiri ikut memilih yang tersentuh.'],
  ['Stamp & larik', 'Tab Alat > Stamp: pilih templat (atau simpan pilihan sebagai stamp), lalu G menaruhnya di kursor. Panel pilihan > "Ulangi (larik)": N salinan berjarak tetap; koridor tunggal: AP tiap X m.'],
  ['Kabel cepat', 'Pilih perangkat tanpa uplink > "Sambung ke switch terdekat": pratinjau lalu satu kali undo. Pilih ≥2 kabel > "Ubah N kabel": jenis, rute, isi port kosong.'],
  ['Ubah massal & validasi', 'Pilih ≥2 perangkat > "Ubah semua perangkat terpilih". Ruangan: "Panjang sisi" untuk ketik panjang tiap sisi. F2 = ganti nama. Tab Periksa: tombol Perbaiki untuk masalah yang bisa dibetulkan otomatis.'],
  ['Alur lantai', 'PageUp/PageDown ganti lantai; Alt+PageUp/PageDown memindahkan pilihan ke lantai atas/bawah. "Salin ke lantai…" menyalin pilihan ke beberapa lantai. Tab Alat > "Bayangan lantai bawah" menampilkan denah lantai bawah sebagai patokan.'],
  ['Edit 3D', 'Seret perangkat di 3D: snap seperti 2D, lepas di pelat lantai lain = pindah lantai, Esc = batal tanpa perubahan. Klik pelat = pilih ruangan; klik kanan = menu aksi.'],
  ['Penomoran otomatis', 'Pilih minimal dua ruangan atau perangkat, lalu buka Penomoran otomatis di panel: pola {n} {nn} {l} {gedung}, pratinjau lama → baru, peringatan bentrok, satu kali undo.'],
  ['Gedung > lantai > ruangan', 'Tiga level dengan warna berbeda. Ruangan, perangkat, dan pintu tidak bisa keluar dari denah gedung; gedung tidak boleh saling menimpa.'],
  ['Overview', 'Awal: semua gedung tersorot. Zoom dekat = langsung terlihat isi lantai dasar semua gedung. Klik gedung (di peta atau daftar) untuk masuk; zoom out manual = kembali ke overview.'],
  ['Mode fokus', 'Peta dasar diganti kanvas netral berisi grid per meter dan penggaris (titik nol di pojok kiri-bawah gedung). Di luar denah gedung diredam. Garis bidik mengikuti kursor.'],
  ['Tangga', 'Pilih bentuk (lurus, bordes tengah, U) dan lantai tujuan di toolbar, lalu gambar kotaknya mulai dari ujung bawah: tangga tampil di semua lantai dari asal sampai tujuan dengan jejak yang sama. Geser, ubah ukuran, atau ganti bentuk di satu lantai = semua lantai ikut. Klik tangga untuk melihat jumlah anak tangga dan peringatan kenyamanan; ubah rentang lantai (Dari / Sampai), bentuk, atau arah di panel kiri.'],
  ['Potong ruangan', 'Alat pisau (S): garis dua klik memotong ruangan terpilih, atau semua ruangan yang ditembus penuh. Hasil potongan memakai nama "Nama (2)"; kode dikosongkan, pintu dan perangkat ikut ke bagian yang sesuai. Satu Undo membatalkan semuanya. Tangga, void, dan ruangan terkunci tidak bisa dipotong.'],
  ['Layer', 'Tab Alat > Layer: sembunyikan atau kunci per kategori (ruangan, koridor, tangga, void, pintu, perangkat, kabel, label, denah latar). Objek di layer tersembunyi/terkunci tidak ikut klik, Ctrl+A, Tab, atau kotak pilih. Hanya tampilanmu, tersimpan di browser.'],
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
  ['Rencana AP otomatis', 'Di tab Alat > "Rencana AP otomatis": hitung titik AP baru secara greedy memakai model sinyal yang sama dengan heatmap, pratinjau penanda bernomor di peta, lalu terapkan sekaligus dalam satu langkah undo.'],
  ['Port', 'Kotak port per perangkat: hijau = terpakai, merah = bentrok. Di mode edit bisa isi VLAN/catatan per port dan memasang kabel ke port.'],
  ['Laporan', 'PDF denah per lantai + tabel, dan Excel inventaris perangkat/kabel (panel kiri > Laporan).'],
  ['Riwayat & versi', 'Log siapa mengubah apa, snapshot otomatis tiap ±5 menit, simpan versi bernama, dan kembalikan seluruh data ke versi lama (di panel editor).'],
  ['Periksa denah', 'Tab "Periksa" di panel kiri: daftar masalah di semua gedung (IP ganda/tidak valid, MAC salah, port kelebihan, perangkat di luar ruangan, ruangan tanpa nama atau saling menimpa, tangga tanpa tujuan atau tidak nyaman). Klik = buka objeknya.'],
  ['Cari', 'Tab "Cari": cari ruangan (nama, kode, fungsi) dan perangkat (nama, IP, MAC, model) di semua gedung. Klik hasil = pindah ke lantainya dan memilihnya.'],
  ['Lantai', 'Urutan lantai bisa ditukar (naik/turun). Lantai baru bisa disisipkan di bawah lantai aktif, termasuk di paling bawah untuk basement. Tinggi tiap lantai bisa diatur (bawaan 3,5 m) dan dipakai untuk panjang kabel antar lantai serta jumlah anak tangga.'],
  ['Info ruangan', 'Ruangan punya kode/nomor, fungsi, dan kapasitas. Kode tampil di label peta; ukuran dan luas tampil di bawah nama saat zoom dekat (bisa dimatikan di tab Alat).'],
  ['Pilih banyak', 'Shift+klik atau Shift+seret: panel menampilkan rata/sebar, samakan ukuran, gabung, putar, warna, jenis, dan kunci untuk semua yang terpilih.'],
  ['Menu klik-kanan & palette', 'Klik kanan objek di peta (atau tahan 500 ms di layar sentuh, atau Shift+F10) membuka menu aksi yang berlaku untuk pilihan. Aksi yang sama ada di Ctrl+K, grup "Editor". Klik kanan lalu seret tetap memutar peta.'],
  ['Layar sentuh', 'Seret pegangan dan objek terpilih dengan satu jari; dua jari = geser/zoom peta.'],
  ['Gabung ruangan', 'Pilih 2 ruangan atau lebih, lalu klik "Gabungkan ruangan" (atau Ctrl+J). Syarat: satu lantai, tidak terkunci, dan saling bersentuhan atau bertumpuk; kalau tidak, muncul pesan dan tidak ada yang berubah. Hasilnya satu poligon dengan nama dan properti ruangan yang pertama dipilih. Pintu di dinding bersama dibuang karena kini ada di dalam ruangan, pintu lain ikut ke ruangan hasil. Tautan tangga dan nama ruang di perangkat ikut diperbarui.'],
  ['Gabung lantai', 'Centang 2 lantai atau lebih di daftar lantai, lalu klik "Gabungkan N lantai ke …". Ruangan, perangkat, dan pintu pindah ke lantai terendah yang dicentang; lantai lainnya dihapus dan lantai di atasnya turun level. Tangga yang tadinya menghubungkan lantai-lantai itu kehilangan tujuannya karena kini satu lantai.'],
  ['Gabung gedung', 'Di bagian "Gabungkan gedung ke …", centang gedung lain lalu klik tombol gabung. Denah disatukan dan lantai selevel digabung (nama dan warna lantai gedung aktif yang dipakai); level yang hanya ada di gedung lain ditambahkan. Isi gedung lain pindah ke gedung aktif, lalu gedung itu dihapus. Gagal kalau denah tidak bersentuhan, atau hasil gabungan menimpa gedung lain.'],
]

// Bantuan & pintasan editor yang menyatu di dalam panel editor (bukan overlay/modal).
export default function HelpPanel({ onClose }: { onClose: () => void }) {
  const extra = extraShortcuts(editorActions(), SHORTCUTS.map(([k]) => k))
  return (
    <section aria-label="Bantuan & pintasan editor">
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-(--color-border) pb-2">
        <Button variant="ghost" size="sm" className="-ml-1.5" icon={<ArrowLeft aria-hidden="true" className="size-4 shrink-0" />} onClick={onClose}>
          Kembali
        </Button>
        <h2 className="text-caption font-title text-(--color-fg)">Bantuan &amp; pintasan editor</h2>
      </div>
      <h3 className="mb-1 text-micro font-title text-(--color-muted)">Fitur penting</h3>
      <dl className="space-y-2">
        {FEATURES.map(([t, d]) => (
          <div key={t}>
            <dt className="text-body font-title text-(--color-fg)">{t}</dt>
            <dd className="text-caption leading-relaxed text-(--color-muted)">{d}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-5 mb-1 text-micro font-title text-(--color-muted)">Pintasan keyboard</h3>
      <KeyTable rows={SHORTCUTS} />
      {extra.length > 0 && <>
        <h3 className="mt-5 mb-1 text-micro font-title text-(--color-muted)">Pintasan lain</h3>
        <KeyTable rows={extra} />
      </>}
    </section>
  )
}

function KeyTable({ rows }: { rows: [string, string][] }) {
  return (
    <table className="w-full text-caption">
      <tbody>
        {rows.map(([k, d]) => (
          <tr key={`${k}|${d}`} className="border-b border-(--color-border)/50 last:border-0">
            <td className="py-1.5 pr-2.5 align-top">
              <kbd className={cx(kbd, 'inline-block whitespace-normal')}>{k}</kbd>
            </td>
            <td className="py-1.5 text-(--color-muted)">{d}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
