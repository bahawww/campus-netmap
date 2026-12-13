import { useState } from 'react'
import { ArrowLeft } from '../../icons'
import { editorActions, type ActionGroup } from '../../editorActions'
import { Button } from '@astryxdesign/core/Button'
import * as stylex from '@stylexjs/stylex'
import { c } from '../../styles/app.stylex'
import { fw, t as ts } from '../../styles/ui'
import { kit } from '../../styles/kit'

// Tombol dan gestur yang bukan aksi registry; pintasan aksi digenerate dari registry (KeyTable di bawah)
const SPECIAL: [string, string][] = [
  ['Ctrl+Z / Y', 'Undo / redo (hanya perubahanmu)'], ['Klik kanan / tahan lama / Shift+F10', 'Menu aksi di peta (fokus di peta untuk Shift+F10)'], ['Tab / Shift+Tab (fokus di peta)', 'Pilih objek berikutnya / sebelumnya di lantai ini'], ['Panah (Shift)', 'Geser 0,5 m (5 m); grid aktif = 1 langkah grid (10×)'],
  ['Shift+klik / Shift+seret', 'Tambah pilihan / kotak pilih (ke kanan = terlingkup penuh, ke kiri = ikut yang tersentuh, Shift+Alt = kurangi)'], ['Shift saat gambar', 'Ortho 45° (kotak: persegi)'], ['Alt (tahan)', 'Matikan snap sementara'],
  ['Ketik angka saat gambar', '5x3 + Enter (kotak), 4 atau 4a90 + Enter (poligon/ukur)'], ['Enter / Esc', 'Selesai poligon / batal'],
]

const GROUPS: ActionGroup[] = ['Alat', 'Pilih', 'Ubah', 'Susun', 'Ruangan', 'Jaringan', 'Tampilan']

const FEATURES: [string, string][] = [
  ['Seret presisi', 'Satu seretan = satu langkah undo; Esc saat menyeret = batal. Ketik jarak sambil menyeret (3, 3x-2, 3a45) lalu lepas/Enter. Panduan jarak sama muncul di antara objek. Seret titik tengah sisi ruangan = dorong dinding.'],
  ['Tahan alat & papan klip', 'Q menahan alat gambar supaya tetap aktif sesudah tiap bentuk. Ctrl+X potong, Ctrl+Shift+V tempel di tempat (koordinat sama, kabel antar perangkat ikut). Kotak pilih kanan→kiri ikut memilih yang tersentuh.'],
  ['Stamp & larik', 'Tab Alat > Stamp: pilih templat (atau simpan pilihan sebagai stamp), lalu G menaruhnya di kursor. Panel pilihan > "Ulangi (larik)": N salinan berjarak tetap; koridor tunggal: AP tiap X m.'],
  ['Kabel cepat', 'Pilih perangkat tanpa uplink > "Sambung ke switch terdekat": pratinjau lalu satu kali undo. Pilih ≥2 kabel > "Ubah N kabel": jenis, rute, isi port kosong.'],
  ['Ubah massal & validasi', 'Pilih ≥2 perangkat > "Ubah semua perangkat terpilih". Ruangan: "Panjang sisi" untuk ketik panjang tiap sisi. F2 = ganti nama. Tab Periksa: tombol Perbaiki untuk masalah yang bisa dibetulkan otomatis.'],
  ['Alur lantai', 'PageUp/PageDown ganti lantai; Alt+PageUp/PageDown memindahkan pilihan ke lantai atas/bawah. "Salin ke lantai…" menyalin pilihan ke beberapa lantai. Tab Alat > "Bayangan lantai bawah" menampilkan denah lantai bawah sebagai patokan.'],
  ['Edit 3D', 'Seret perangkat di 3D: snap seperti 2D, lepas di pelat lantai lain = pindah lantai, Esc = batal tanpa perubahan. Klik pelat = pilih ruangan; klik kanan = menu aksi.'],
  ['Penomoran otomatis', 'Pilih minimal dua ruangan atau perangkat, lalu buka Penomoran otomatis di panel: pola {n} {nn} {l} {gedung}, pratinjau lama → baru, peringatan bentrok, satu kali undo.'],
  ['Gedung > lantai > ruangan', 'Tiga level dengan warna berbeda. Ruangan, perangkat, dan pintu tidak bisa keluar dari denah gedung; gedung tidak boleh saling menimpa.'],
  ['Overview', 'Awal: semua gedung tersorot. Zoom dekat = langsung terlihat isi lantai dasar semua gedung. Klik gedung (di peta atau daftar) untuk masuk; zoom out manual = kembali ke overview.'],
  ['Mode fokus', 'Peta dasar diganti kanvas netral berisi grid per meter dan penggaris (titik nol di pojok kiri-bawah gedung). Di luar denah gedung diredam. Garis bidik mengikuti kursor.'],
  ['Tangga', 'Alat Tangga (T), pilih lantai tujuan di toolbar. Cara paling mudah: klik 2× di ujung bawah tangga (atau klik lalu Enter; di ponsel ketuk lalu "Taruh di sini"): tangga ukuran nyaman langsung jadi dan arahnya dipilih sendiri supaya muat di lantai. Bisa juga gambar kotak mulai dari ujung bawah; kotak yang terlalu kecil diperbesar sendiri sejauh muat. Bentuk bawaan Otomatis: jumlah anak tangga, tinggi tanjakan, lebar injakan, dan bordes dihitung sendiri (lurus, bordes tengah, atau U). Tangga tampil di semua lantai dari asal sampai tujuan dengan jejak yang sama: geser, ubah ukuran, atau ganti bentuk di satu lantai = semua lantai ikut. Klik tangga untuk melihat ringkasannya; kalau jejaknya sempit, tekan "Perbesar otomatis". Rentang lantai (Dari / Sampai), bentuk, dan arah ada di panel kiri.'],
  ['Belah ruangan', 'Alat pisau (S): garis dua klik membelah ruangan terpilih, atau semua ruangan yang ditembus penuh. Hasil belahan memakai nama "Nama (2)"; kode dikosongkan, pintu dan perangkat ikut ke bagian yang sesuai. Satu Undo membatalkan semuanya. Tangga, void, dan ruangan terkunci tidak bisa dibelah.'],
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
  ['Topologi', 'Tab "Topologi": pohon router, switch, dan AP dari gateway. Klik perangkat untuk melihat detailnya; saat Simulasi, klik perangkat atau kabel untuk menganggapnya mati.'],
  ['Coverage WiFi', 'Perkiraan sinyal AP per lantai (heatmap), memperhitungkan tembok dan daya pancar AP. Persentase area tanpa sinyal layak ikut dihitung.'],
  ['Rencana AP otomatis', 'Di Properti lantai > Isi lantai > "Rencana AP otomatis": hitung titik AP baru secara greedy memakai model sinyal yang sama dengan heatmap, pratinjau penanda bernomor di peta, lalu terapkan sekaligus dalam satu langkah undo.'],
  ['Port', 'Kotak port per perangkat: hijau = terpakai, merah = bentrok. Di mode edit bisa isi VLAN/catatan per port dan memasang kabel ke port.'],
  ['Laporan', 'PDF denah per lantai + tabel, dan Excel inventaris perangkat/kabel (panel kiri > Laporan).'],
  ['Riwayat & versi', 'Log siapa mengubah apa, snapshot otomatis tiap ±5 menit, simpan versi bernama, dan kembalikan seluruh data ke versi lama (di panel editor).'],
  ['Periksa denah', 'Tab "Periksa" di panel kiri: daftar masalah di semua gedung (IP ganda/tidak valid, MAC salah, port kelebihan, perangkat di luar ruangan, ruangan tanpa nama atau saling menimpa, tangga hanya di satu lantai atau melompati lantai). Klik = buka objeknya.'],
  ['Cari', 'Tab "Cari": cari ruangan (nama, kode, fungsi) dan perangkat (nama, IP, MAC, model) di semua gedung. Klik hasil = pindah ke lantainya dan memilihnya.'],
  ['Lantai', 'Urutan lantai bisa ditukar (naik/turun). Lantai baru bisa disisipkan di bawah lantai aktif, termasuk di paling bawah untuk basement. Tinggi tiap lantai bisa diatur (bawaan 3,5 m) dan dipakai untuk panjang kabel antar lantai serta jumlah anak tangga.'],
  ['Info ruangan', 'Ruangan punya kode/nomor, fungsi, dan kapasitas. Kode tampil di label peta; ukuran dan luas tampil di bawah nama saat zoom dekat (bisa dimatikan di Lapisan > Tampilan).'],
  ['Pilih banyak', 'Shift+klik atau Shift+seret: panel menampilkan rata/sebar, samakan ukuran, gabung, putar, warna, jenis, dan kunci untuk semua yang terpilih.'],
  ['Menu klik-kanan & palette', 'Klik kanan objek di peta (atau tahan 500 ms di layar sentuh, atau Shift+F10) membuka menu aksi yang berlaku untuk pilihan. Aksi yang sama ada di Ctrl+K, grup "Editor". Klik kanan lalu seret tetap memutar peta.'],
  ['Layar sentuh', 'Seret pegangan dan objek terpilih dengan satu jari; dua jari = geser/zoom peta.'],
  ['Gabung ruangan', 'Pilih 2 ruangan atau lebih, lalu klik "Gabungkan ruangan" (atau Ctrl+J). Syarat: satu lantai, tidak terkunci, dan saling bersentuhan atau bertumpuk; kalau tidak, muncul pesan dan tidak ada yang berubah. Hasilnya satu poligon dengan nama dan properti ruangan yang pertama dipilih. Pintu di dinding bersama dibuang karena kini ada di dalam ruangan, pintu lain ikut ke ruangan hasil. Tautan tangga dan nama ruang di perangkat ikut diperbarui.'],
  ['Gabung lantai', 'Centang 2 lantai atau lebih di daftar lantai, lalu klik "Gabungkan N lantai ke …". Ruangan, perangkat, dan pintu pindah ke lantai terendah yang dicentang; lantai lainnya dihapus dan lantai di atasnya turun level. Tangga yang tadinya menghubungkan lantai-lantai itu kehilangan tujuannya karena kini satu lantai.'],
  ['Gabung gedung', 'Di bagian "Gabungkan gedung ke …", centang gedung lain lalu klik tombol gabung. Denah disatukan dan lantai selevel digabung (nama dan warna lantai gedung aktif yang dipakai); level yang hanya ada di gedung lain ditambahkan. Isi gedung lain pindah ke gedung aktif, lalu gedung itu dihapus. Gagal kalau denah tidak bersentuhan, atau hasil gabungan menimpa gedung lain.'],
]

// Gerakan sentuh: hanya untuk perangkat dengan layar sentuh (coarse pointer) atau `mobile`
const TOUCH: [string, string][] = [
  ['Ketuk', 'Pilih objek. Ketuk tempat kosong di peta untuk membatalkan pilihan.'],
  ['Pilih banyak', 'Di bilah pilihan, ketuk "Pilih banyak", lalu ketuk objek satu per satu untuk memilih beberapa.'],
  ['Tekan lama', 'Tahan jari di objek sebentar untuk membuka menu aksi.'],
  ['Seret', 'Seret titik atau perangkat yang terpilih untuk memindahkannya.'],
  ['Cubit', 'Dua jari untuk zoom dan geser peta. Dua jari memutar atau memiringkan peta.'],
  ['Saat menggambar', 'Pakai tombol Buat, Undo titik, atau Batal di bilah petunjuk. Ukuran bisa diketik di kolom ukuran.'],
  ['Navbar bawah', 'Alat, Lapisan, Properti, dan Lainnya. Lainnya berisi Snap, Grid, Ortho, Magnet, dan Data & riwayat.'],
]

// Bantuan & pintasan editor yang menyatu di dalam panel editor (bukan overlay/modal).
export default function HelpPanel({ onClose, mobile }: { onClose: () => void; mobile?: boolean }) {
  const [coarse] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches)
  const touch = mobile ?? coarse
  const shown = editorActions().filter((a) => a.shortcut)
  const keys = (
    <>
      {GROUPS.map((g) => {
        const rows = shown.filter((a) => a.group === g).map((a): [string, string] => [a.shortcut!, a.label])
        return rows.length > 0 && <div key={g}><h4 {...stylex.props(ts.micro, styles.h4)}>{g}</h4><KeyTable rows={rows} /></div>
      })}
      <h4 {...stylex.props(ts.micro, styles.h4)}>Tombol dan gestur lain</h4>
      <KeyTable rows={SPECIAL} />
    </>
  )
  return (
    <section aria-label="Bantuan & pintasan editor">
      <div {...stylex.props(styles.head)}>
        <Button label="Kembali" variant="ghost" size="sm" xstyle={[styles.back, touch && styles.touchH]} icon={<ArrowLeft aria-hidden="true" size={16} {...stylex.props(styles.noShrink)} />} onClick={onClose} />
        <h2 {...stylex.props(ts.caption, fw.title, styles.fg)}>Bantuan &amp; pintasan editor</h2>
      </div>
      {touch && (
        <>
          <h3 {...stylex.props(styles.h3)}>Gerakan sentuh</h3>
          <dl {...stylex.props(styles.dlTouch)}>
            {TOUCH.map(([t, d]) => (
              <div key={t} {...stylex.props(styles.item)}>
                <dt {...stylex.props(ts.body, fw.title, styles.fg)}>{t}</dt>
                <dd {...stylex.props(ts.caption, styles.dd)}>{d}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <h3 {...stylex.props(styles.h3)}>Fitur penting</h3>
      <dl {...stylex.props(styles.dl)}>
        {FEATURES.map(([t, d]) => (
          <div key={t} {...stylex.props(styles.item)}>
            <dt {...stylex.props(ts.body, fw.title, styles.fg)}>{t}</dt>
            <dd {...stylex.props(ts.caption, styles.dd)}>{d}</dd>
          </div>
        ))}
      </dl>
      {touch ? (
        <details {...stylex.props(styles.mt5)}>
          <summary {...stylex.props(ts.micro, fw.title, styles.summary)}>Pintasan keyboard (keyboard fisik)</summary>
          {keys}
        </details>
      ) : (
        <>
          <h3 {...stylex.props(styles.h3, styles.mt5)}>Pintasan keyboard</h3>
          {keys}
        </>
      )}
    </section>
  )
}

function KeyTable({ rows }: { rows: [string, string][] }) {
  return (
    <table {...stylex.props(ts.caption, styles.table)}>
      <tbody>
        {rows.map(([k, d]) => (
          <tr key={`${k}|${d}`} {...stylex.props(styles.tr)}>
            <td {...stylex.props(styles.keyCell)}>
              <kbd {...stylex.props(kit.kbd, styles.kbd)}>{k}</kbd>
            </td>
            <td {...stylex.props(styles.descCell)}>{d}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const styles = stylex.create({
  noShrink: { flexShrink: 0 },
  h4: { marginTop: '0.75rem', marginBottom: '0.125rem', color: c.muted },
  h3: { marginBottom: '0.25rem', color: c.muted, fontSize: 'var(--text-micro)', lineHeight: 'var(--text-micro--line-height)', fontWeight: 'var(--font-weight-title)' },
  mt5: { marginTop: '1.25rem' },
  head: {
    marginBottom: '0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', paddingBottom: '0.5rem',
    borderColor: c.border, borderBottomWidth: 1, borderBottomStyle: 'solid',
  },
  back: { marginLeft: '-0.375rem' },
  touchH: { minHeight: '2.75rem' },
  fg: { color: c.fg },
  dl: { margin: 0 },
  dlTouch: { marginBottom: '1.25rem' },
  item: { marginBlockEnd: { default: null, ':not(:last-child)': '0.5rem' } },
  dd: { lineHeight: 1.625, color: c.muted },
  summary: { display: 'flex', minHeight: '2.75rem', cursor: 'pointer', alignItems: 'center', color: c.muted },
  table: { width: '100%' },
  tr: {
    borderColor: 'color-mix(in oklab, var(--color-border) 50%, transparent)',
    borderBottomWidth: { default: 1, ':last-child': 0 },
    borderBottomStyle: 'solid',
  },
  keyCell: { paddingBlock: '0.375rem', paddingRight: '0.625rem', verticalAlign: 'top' },
  descCell: { paddingBlock: '0.375rem', color: c.muted },
  // whitespace-normal ikut ditulis di kelas lama, tapi whitespace-nowrap dari kbd menang di CSS Tailwind: tetap nowrap
  kbd: { display: 'inline-block' },
})
