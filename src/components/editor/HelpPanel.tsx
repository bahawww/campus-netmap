import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ChevronRight, PanelRightClose, Search } from '../../icons'
import { editorActions, type ActionGroup } from '../../editorActions'
import { Button, EmptyState, IconButton, SegmentedControl, SegmentedControlItem, Selector, TextInput, type SelectorOption } from '../../ui'
import { EmptyFigure } from '../EmptyFigure'
import { cn } from '../../ui/cn'

type KeyItem = { keys: string[]; label: string; note?: string }
type FeatureCat = 'dasar' | 'gambar' | 'lantai' | 'jaringan' | 'data'
type FeatureItem = { cat: FeatureCat; title: string; summary: string; detail?: string }
type HelpTab = 'keys' | 'guide' | 'touch'

// Tombol dan gestur yang bukan aksi registry; pintasan aksi digenerate dari registry
const SPECIAL: KeyItem[] = [
  { keys: ['Ctrl+Z', 'Ctrl+Y'], label: 'Undo / redo', note: 'Hanya membatalkan perubahanmu sendiri.' },
  { keys: ['Klik kanan', 'Shift+F10'], label: 'Menu aksi di peta', note: 'Atau tahan lama di layar sentuh; fokus di peta untuk Shift+F10.' },
  { keys: ['Tab', 'Shift+Tab'], label: 'Pilih objek berikut / sebelum', note: 'Berpindah antar objek di lantai aktif saat fokus di peta.' },
  { keys: ['Panah', 'Shift'], label: 'Geser objek', note: '0,5 m (5 m dengan Shift); saat grid aktif = 1 langkah (10×).' },
  { keys: ['Shift+klik', 'Shift+seret'], label: 'Pilih banyak / kotak pilih', note: 'Ke kanan = terlingkup penuh, ke kiri = ikut yang tersentuh, Shift+Alt = kurangi.' },
  { keys: ['Shift'], label: 'Ortho 45° saat gambar', note: 'Pada alat kotak, mengunci bentuk persegi.' },
  { keys: ['Alt (tahan)'], label: 'Matikan snap sementara' },
  { keys: ['Angka', 'Enter'], label: 'Ketik ukuran saat gambar', note: 'Contoh: 5x3 + Enter (kotak), 4 atau 4a90 + Enter (poligon/ukur).' },
  { keys: ['Enter', 'Esc'], label: 'Selesai poligon / batal' },
  { keys: ['[', ']'], label: 'Sembunyikan / tampilkan Lapisan atau Properti' },
]

const GROUPS: ActionGroup[] = ['Alat', 'Pilih', 'Ubah', 'Susun', 'Ruangan', 'Jaringan', 'Tampilan']

const FEATURE_CATS: { id: FeatureCat; label: string }[] = [
  { id: 'dasar', label: 'Dasar' },
  { id: 'gambar', label: 'Gambar' },
  { id: 'lantai', label: 'Lantai' },
  { id: 'jaringan', label: 'Jaringan' },
  { id: 'data', label: 'Data' },
]

const FEATURES: FeatureItem[] = [
  // Dasar
  { cat: 'dasar', title: 'Gedung, lantai, dan ruangan', summary: 'Tiga level dengan warna berbeda. Ruangan, perangkat, dan pintu tetap di dalam denah gedung; antar gedung tidak boleh saling menimpa.' },
  { cat: 'dasar', title: 'Overview', summary: 'Awalnya semua gedung tersorot. Zoom dekat menampilkan lantai dasar; klik gedung untuk masuk, dan zoom out manual untuk kembali ke overview.' },
  { cat: 'dasar', title: 'Mode fokus', summary: 'Mengganti peta dasar menjadi kanvas netral bergrid per meter dengan penggaris dan garis bidik. Area di luar gedung diredam.' },
  { cat: 'dasar', title: 'Pilih banyak', summary: 'Gunakan Shift+klik atau Shift+seret untuk merata/sebar, menyamakan ukuran, menggabung, memutar, mewarnai, atau mengunci sekaligus.' },
  { cat: 'dasar', title: 'Menu klik-kanan & palette', summary: 'Klik kanan objek (tahan 500 ms di layar sentuh, atau Shift+F10) membuka menu aksi. Aksi yang sama ada di Ctrl+K, grup Editor. Klik kanan lalu seret tetap memutar peta.' },
  { cat: 'dasar', title: 'Kolaborasi', summary: 'Banyak orang bisa mengedit bersamaan dengan kursor live dan simpan otomatis. Undo hanya membatalkan perubahanmu; "Urungkan semua" mengembalikan sesi ini.' },
  { cat: 'dasar', title: 'Layar sentuh', summary: 'Seret pegangan dan objek terpilih dengan satu jari; gunakan dua jari untuk menggeser atau memperbesar peta.' },

  // Gambar
  { cat: 'gambar', title: 'Seret presisi', summary: 'Satu seretan = satu langkah undo; Esc saat menyeret = batal. Ketik jarak (3, 3x-2, 3a45) lalu lepas/Enter. Seret titik tengah sisi ruangan untuk mendorong dinding.' },
  { cat: 'gambar', title: 'Tahan alat & papan klip', summary: 'Q menahan alat gambar tetap aktif setelah tiap bentuk. Ctrl+X potong, Ctrl+Shift+V tempel di koordinat sama beserta kabel antar perangkat.' },
  { cat: 'gambar', title: 'Snap ala CAD', summary: 'Menempel ke sudut, tengah sisi, perangkat, garis sejajar, ukuran sama, dan grid. Dimensi tampil langsung dan bisa diketik pasti.' },
  { cat: 'gambar', title: 'Stamp & larik', summary: 'Properti lantai > Isi lantai > Stamp untuk memakai atau menyimpan templat, lalu G menaruhnya di kursor. Panel pilihan > "Ulangi (larik)" membuat N salinan berjarak tetap (atau AP tiap X m di koridor).' },
  {
    cat: 'gambar',
    title: 'Tangga',
    summary: 'Pilih alat Tangga (T) dan lantai tujuan di toolbar, lalu klik 2× di ujung bawah tangga (atau gambar kotak) untuk membuat tangga otomatis di semua lantai terkait.',
    detail: 'Bentuk bawaan Otomatis menghitung anak tangga, tanjakan, injakan, dan bordes (lurus, bordes tengah, atau U). Geser atau ubah ukuran di satu lantai otomatis menyinkronkan semua lantai. Rentang lantai (Dari / Sampai), bentuk, arah, dan tombol "Perbesar otomatis" tersedia di panel.',
  },
  {
    cat: 'gambar',
    title: 'Belah ruangan',
    summary: 'Alat pisau (S) dengan garis dua klik membelah ruangan terpilih atau semua ruangan yang ditembus penuh dalam satu langkah undo.',
    detail: 'Hasil belahan memakai nama "Nama (2)", kode dikosongkan, serta pintu dan perangkat berpindah ke bagian yang sesuai. Tangga, void, dan ruangan terkunci tidak bisa dibelah.',
  },
  { cat: 'gambar', title: 'Pintu', summary: 'Menempel di sisi ruangan, bisa digeser sepanjang dinding dan diatur lebarnya. Ikut berpindah atau terhapus bersama ruangannya.' },
  { cat: 'gambar', title: 'Info ruangan', summary: 'Ruangan memiliki kode, fungsi, dan kapasitas. Kode tampil di label peta; ukuran dan luas muncul saat zoom dekat (bisa diatur di Lapisan > Tampilan).' },

  // Lantai
  { cat: 'lantai', title: 'Alur lantai', summary: 'PageUp/PageDown ganti lantai; Alt+PageUp/PageDown memindahkan pilihan ke lantai atas/bawah. "Salin ke lantai…" menyalin ke beberapa lantai; "Bayangan lantai bawah" memberi patokan.' },
  { cat: 'lantai', title: 'Urutan & tinggi lantai', summary: 'Urutan lantai bisa ditukar naik/turun atau disisipkan di bawah (termasuk basement). Tinggi lantai (bawaan 3,5 m) dipakai untuk panjang kabel vertikal dan anak tangga.' },
  { cat: 'lantai', title: 'Layer', summary: 'Lapisan untuk menyembunyikan atau mengunci kategori (ruangan, koridor, tangga, void, pintu, perangkat, kabel, label, denah latar). Tersimpan lokal di browser.' },
  { cat: 'lantai', title: 'Warna & kunci', summary: 'Warna gedung, lantai, dan ruangan bisa diubah atau direset ke bawaan. Kunci ruangan agar tidak tergeser tanpa sengaja.' },
  { cat: 'lantai', title: 'Edit 3D', summary: 'Seret perangkat di 3D dengan snap seperti 2D; lepas di pelat lantai lain untuk pindah lantai, Esc untuk batal. Klik pelat = pilih ruangan; klik kanan = menu aksi.' },
  {
    cat: 'lantai',
    title: 'Gabung ruangan',
    summary: 'Pilih minimal 2 ruangan bersentuhan di satu lantai yang tidak terkunci, lalu klik "Gabungkan ruangan" (Ctrl+J).',
    detail: 'Menghasilkan satu poligon dengan nama dan properti ruangan pertama. Pintu di dinding bersama dibuang, pintu lain dipertahankan, dan tautan tangga serta nama ruang perangkat ikut diperbarui.',
  },
  {
    cat: 'lantai',
    title: 'Gabung lantai',
    summary: 'Centang minimal 2 lantai di daftar lantai, lalu klik "Gabungkan N lantai ke …" untuk menyatukan isinya ke lantai terendah.',
    detail: 'Ruangan, perangkat, dan pintu dipindahkan ke lantai terendah yang dicentang; lantai lain dihapus dan level di atasnya turun. Tangga yang hanya menghubungkan lantai-lantai tersebut kehilangan tujuannya.',
  },
  {
    cat: 'lantai',
    title: 'Gabung gedung',
    summary: 'Di bagian "Gabungkan gedung ke …", centang gedung lain yang bersentuhan untuk menyatukan denah dan lantai selevel.',
    detail: 'Nama dan warna lantai gedung aktif dipertahankan, level baru dari gedung lain ditambahkan, lalu gedung lama dihapus. Gagal jika denah tidak bersentuhan atau hasil gabungan menimpa gedung lain.',
  },

  // Jaringan
  { cat: 'jaringan', title: 'Perangkat & kabel', summary: 'Router, switch, AP, dan server lengkap dengan model, MAC, port, dan preset. Kabel UTP/fiber/wireless mendukung rute siku otomatis, belokan manual, dan cek kelebihan port.' },
  { cat: 'jaringan', title: 'Kabel cepat', summary: 'Pilih perangkat tanpa uplink > "Sambung ke switch terdekat" untuk pratinjau dalam satu undo. Pilih ≥2 kabel > "Ubah N kabel" untuk jenis, rute, dan isi port kosong.' },
  {
    cat: 'jaringan',
    title: 'Kabel antar lantai & gedung',
    summary: 'Dengan alat Kabel, klik perangkat asal, pindah lantai/gedung, lalu klik tujuan (atau pakai "Sambung kabel ke perangkat…").',
    detail: 'Kabel antar lantai tampil sebagai cincin (klik untuk lompat ke ujung lain), sedangkan antar gedung (backbone) tampil sebagai garis tebal. Panjang menghitung kenaikan vertikal (3,5 m/lantai) dan dipantau di panel "Backbone & antar lantai".',
  },
  { cat: 'jaringan', title: 'Port', summary: 'Kotak port menampilkan status terpakai (hijau) dan bentrok (merah). Di mode edit, kamu bisa mengisi VLAN/catatan dan memasang kabel ke port tertentu.' },
  { cat: 'jaringan', title: 'Coverage WiFi', summary: 'Perkiraan heatmap sinyal AP per lantai dengan memperhitungkan tembok dan daya pancar AP, termasuk persentase area tanpa sinyal layak.' },
  { cat: 'jaringan', title: 'Rencana AP otomatis', summary: 'Di Properti lantai > Isi lantai > "Rencana AP otomatis", sistem menghitung titik AP baru secara greedy dengan pratinjau bernomor dan penerapan satu undo.' },
  { cat: 'jaringan', title: 'Status live', summary: 'Server mem-ping IP perangkat tiap 15 detik (Mati setelah 2× gagal) lengkap dengan riwayat naik/turun. Saklar "Pakai status hasil ping" bisa dimatikan.' },
  { cat: 'jaringan', title: 'Analisis jaringan', summary: 'Menghitung jalur kabel terpendek (meter, hop) antar dua perangkat dan dampak saat satu perangkat mati, tersorot di peta maupun topologi.' },
  { cat: 'jaringan', title: 'Topologi', summary: 'Tab Topologi menampilkan pohon router, switch, dan AP dari gateway. Saat Simulasi, klik perangkat atau kabel untuk menganggapnya mati.' },

  // Data
  { cat: 'data', title: 'Ubah massal & validasi', summary: 'Pilih ≥2 perangkat > "Ubah semua perangkat terpilih". Ruangan punya "Panjang sisi" untuk ketik ukuran tiap sisi, dan F2 untuk ganti nama cepat.' },
  { cat: 'data', title: 'Penomoran otomatis', summary: 'Pilih minimal 2 ruangan atau perangkat untuk penomoran massal dengan pola {n}, {nn}, {l}, {gedung}, pratinjau perubahan, cek bentrok, dan satu undo.' },
  { cat: 'data', title: 'Periksa denah', summary: 'Periksa denah (melalui chip masalah di bilah atas, menu Otomatis > Periksa denah, atau bagian bawah Lapisan di ponsel) mendaftar masalah di semua gedung (IP ganda, MAC salah, port penuh, perangkat di luar ruangan, ruangan tumpang tindih, tangga tak lengkap). Klik untuk membuka atau Perbaiki otomatis.' },
  { cat: 'data', title: 'Cari', summary: 'Kolom cari di Lapisan (/) menelusuri ruangan (nama, kode, fungsi) dan perangkat (nama, IP, MAC, model) di semua gedung. Klik hasil untuk langsung pindah ke lokasinya.' },
  { cat: 'data', title: 'Laporan', summary: 'Ekspor PDF denah per lantai beserta tabel, serta Excel inventaris perangkat dan kabel melalui panel kiri > Laporan.' },
  { cat: 'data', title: 'Ekspor & impor data', summary: 'Ekspor atau impor data format JSON dan CSV tersedia di bagian "Data" pada panel editor.' },
  { cat: 'data', title: 'Riwayat & versi', summary: 'Mencatat log perubahan, membuat snapshot otomatis tiap ±5 menit, menyimpan versi bernama, dan memulihkan data ke versi sebelumnya.' },
]

// Gerakan sentuh: hanya untuk perangkat dengan layar sentuh (coarse pointer) atau `mobile`
const TOUCH: [string, string][] = [
  ['Ketuk', 'Pilih objek. Ketuk tempat kosong di peta untuk membatalkan pilihan.'],
  ['Pilih banyak', 'Di bilah pilihan, ketuk "Pilih banyak", lalu ketuk objek satu per satu.'],
  ['Tekan lama', 'Tahan jari di objek sebentar untuk membuka menu aksi.'],
  ['Seret', 'Seret pegangan atau perangkat terpilih untuk memindahkannya.'],
  ['Cubit', 'Dua jari untuk zoom, geser, memutar, atau memiringkan peta.'],
  ['Saat menggambar', 'Pakai tombol Buat, Undo titik, atau Batal di bilah petunjuk, atau ketik di kolom ukuran.'],
  ['Navbar bawah', 'Alat, Lapisan, Properti, dan Lainnya (Snap, Grid, Ortho, Magnet, Data & riwayat).'],
]

function splitShortcut(raw: string): string[] {
  return raw.split(/\s*\/\s*/).filter(Boolean)
}

// Bantuan & pintasan editor yang menyatu di dalam panel editor (bukan overlay/modal).
export default function HelpPanel({ onClose, onMinimize, mobile }: { onClose: () => void; onMinimize?: () => void; mobile?: boolean }) {
  const [coarse] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches)
  const touch = mobile ?? coarse
  const [tab, setTab] = useState<HelpTab>(touch ? 'touch' : 'keys')
  const [keyCat, setKeyCat] = useState<'semua' | ActionGroup | 'Gestur'>('semua')
  const [featCat, setFeatCat] = useState<FeatureCat>('dasar')
  const [query, setQuery] = useState('')

  const keyGroups = useMemo(() => {
    const shown = editorActions().filter((a) => a.shortcut)
    const groups: { id: ActionGroup | 'Gestur'; label: string; rows: KeyItem[] }[] = GROUPS
      .map((g) => ({
        id: g,
        label: g,
        rows: shown
          .filter((a) => a.group === g)
          .map((a) => ({ keys: splitShortcut(a.shortcut!), label: a.label })),
      }))
      .filter((g) => g.rows.length > 0)
    groups.push({ id: 'Gestur', label: 'Gestur & peta', rows: SPECIAL })
    return groups
  }, [])

  const catCounts = useMemo(() => {
    const counts: Record<FeatureCat, number> = { dasar: 0, gambar: 0, lantai: 0, jaringan: 0, data: 0 }
    for (const f of FEATURES) counts[f.cat] += 1
    return counts
  }, [])

  const q = query.trim().toLowerCase()
  const searching = q.length > 0

  const searchKeys = useMemo(() => {
    if (!searching) return []
    const out: KeyItem[] = []
    for (const g of keyGroups) {
      for (const r of g.rows) {
        const hay = `${r.label} ${r.note ?? ''} ${r.keys.join(' ')} ${g.label}`.toLowerCase()
        if (hay.includes(q)) out.push(r)
      }
    }
    return out
  }, [keyGroups, q, searching])

  const searchFeatures = useMemo(() => {
    if (!searching) return []
    return FEATURES.filter((f) => `${f.title} ${f.summary} ${f.detail ?? ''}`.toLowerCase().includes(q))
  }, [q, searching])

  const searchTouch = useMemo(() => {
    if (!searching || !touch) return []
    return TOUCH.filter(([t, d]) => `${t} ${d}`.toLowerCase().includes(q))
  }, [q, searching, touch])

  const hasSearchMatch = searchKeys.length > 0 || searchFeatures.length > 0 || searchTouch.length > 0

  // Esc selalu menutup panel bantuan (termasuk saat fokus di kotak cari atau segmen), kecuali ada dropdown kategori yang sedang terbuka
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (e.target instanceof Element && e.target.closest('[role=listbox],[role=combobox][aria-expanded=true],[aria-haspopup][aria-expanded=true]')) return
      e.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const keyOptions = useMemo<SelectorOption[]>(() => {
    const total = keyGroups.reduce((n, g) => n + g.rows.length, 0)
    return [
      { value: 'semua', label: `Semua (${total})` },
      ...keyGroups.map((g) => ({ value: g.id, label: `${g.label} (${g.rows.length})` })),
    ]
  }, [keyGroups])

  const featureOptions = useMemo<SelectorOption[]>(
    () => FEATURE_CATS.map((c) => ({ value: c.id, label: `${c.label} (${catCounts[c.id]})` })),
    [catCounts],
  )

  const activeKeyLabel = keyCat === 'semua'
    ? 'Semua'
    : (keyGroups.find((g) => g.id === keyCat)?.label ?? keyCat)
  const activeFeatureLabel = FEATURE_CATS.find((c) => c.id === featCat)?.label ?? featCat

  return (
    <section aria-label="Bantuan & pintasan editor" className="flex flex-col">
      <div className={cn('sticky top-0 z-1 flex flex-col gap-2 border-b border-line bg-surface px-4 pb-3', mobile ? 'pt-1' : 'pt-3')}>
        <div className="flex items-center justify-between gap-2">
          <Button label="Kembali" variant="ghost" size="sm" className={cn('-ml-2', touch && 'min-h-11')} icon={<ArrowLeft aria-hidden="true" size={16} className="shrink-0" />} onClick={onClose} />
          <h2 className="min-w-0 flex-1 truncate text-right text-caption font-emphasis text-fg">Bantuan &amp; pintasan editor</h2>
          {!mobile && onMinimize && (
            <span data-editor-props-close className="-mr-2 inline-flex shrink-0">
              <IconButton
                label="Sembunyikan Bantuan"
                tooltip="Sembunyikan Bantuan (])"
                variant="ghost"
                size="sm"
                icon={<PanelRightClose aria-hidden="true" size={16} className="shrink-0" />}
                onClick={onMinimize}
              />
            </span>
          )}
        </div>
        <TextInput
          type="search"
          size="sm"
          label="Cari bantuan atau pintasan"
          isLabelHidden
          placeholder="Cari pintasan atau fitur..."
          startIcon={<Search aria-hidden="true" size={16} className="shrink-0" />}
          hasClear
          value={query}
          onChange={setQuery}
        />
        {!searching && (
          <>
            <SegmentedControl label="Bagian bantuan" size="sm" layout="fill" value={tab} onChange={(v) => setTab(v as HelpTab)}>
              {touch && <SegmentedControlItem value="touch" label="Sentuh" />}
              <SegmentedControlItem value="keys" label="Pintasan" />
              <SegmentedControlItem value="guide" label="Panduan" />
            </SegmentedControl>
            {tab === 'keys' && (
              <Selector
                label="Kategori pintasan"
                isLabelHidden
                size="sm"
                variant="filter"
                value={keyCat}
                onChange={(v) => setKeyCat(v as 'semua' | ActionGroup | 'Gestur')}
                options={keyOptions}
                renderValue={() => (
                  <span className="inline-flex min-w-0 items-center gap-1 truncate">
                    <span className="text-fg-subtle">Kategori:</span>
                    <span className="truncate font-emphasis text-fg">{activeKeyLabel}</span>
                  </span>
                )}
              />
            )}
            {tab === 'guide' && (
              <Selector
                label="Kategori panduan"
                isLabelHidden
                size="sm"
                variant="filter"
                value={featCat}
                onChange={(v) => setFeatCat(v as FeatureCat)}
                options={featureOptions}
                renderValue={() => (
                  <span className="inline-flex min-w-0 items-center gap-1 truncate">
                    <span className="text-fg-subtle">Kategori:</span>
                    <span className="truncate font-emphasis text-fg">{activeFeatureLabel}</span>
                  </span>
                )}
              />
            )}
          </>
        )}
      </div>

      <div className="px-4 pt-3 pb-4">
        {searching ? (
          hasSearchMatch ? (
            <div className="flex flex-col gap-4">
              {searchTouch.length > 0 && (
                <div>
                  <h3 className="sr-only text-caption">Gerakan sentuh</h3>
                  <TouchList rows={searchTouch} />
                </div>
              )}
              {searchKeys.length > 0 && (
                <div>
                  <h3 className="sr-only text-caption">Pintasan keyboard</h3>
                  <KeyList rows={searchKeys} />
                </div>
              )}
              {searchFeatures.length > 0 && (
                <div>
                  <h3 className="sr-only text-caption">Fitur penting</h3>
                  <FeatureList items={searchFeatures} />
                </div>
              )}
            </div>
          ) : (
            <EmptyState
              isCompact
              icon={<EmptyFigure name="Query" label="Query: pencarian tanpa hasil" surface="var(--color-surface)" />}
              title="Tidak ditemukan"
              description={`Tidak ada bantuan atau pintasan yang cocok dengan "${query.trim()}".`}
              actions={<Button label="Hapus pencarian" variant="secondary" size="sm" onClick={() => setQuery('')} />}
            />
          )
        ) : (
          <>
            {touch && (
              <div hidden={tab !== 'touch'}>
                <h3 className="sr-only text-caption">Gerakan sentuh</h3>
                <TouchList rows={TOUCH} />
              </div>
            )}

            <div hidden={tab !== 'keys'}>
              <h3 className="sr-only text-caption">Pintasan keyboard</h3>
              <div className="flex flex-col gap-4">
                {keyGroups.map((g) => (
                  <div key={g.id} hidden={keyCat !== 'semua' && keyCat !== g.id}>
                    <h3 className="sr-only text-caption">{g.label}</h3>
                    <KeyList rows={g.rows} />
                  </div>
                ))}
              </div>
            </div>

            <div hidden={tab !== 'guide'}>
              <h3 className="sr-only text-caption">Fitur penting</h3>
              <FeatureList items={FEATURES.filter((f) => f.cat === featCat)} />
            </div>
          </>
        )}
      </div>
    </section>
  )
}

function KeyList({ rows }: { rows: KeyItem[] }) {
  return (
    <ul className="m-0 list-none divide-y divide-line p-0">
      {rows.map((r) => (
        <li key={`${r.keys.join('/')}|${r.label}`} className="py-2 first:pt-1 last:pb-1">
          <div className="flex items-start justify-between gap-3">
            <span className="min-w-0 flex-1 text-caption font-emphasis text-fg">{r.label}</span>
            <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
              {r.keys.map((k) => (
                <kbd
                  key={k}
                  className="inline-flex h-5 min-w-5 items-center justify-center rounded-badge border border-line-strong bg-surface-subtle px-2 text-caption font-emphasis whitespace-nowrap text-fg"
                >
                  {k}
                </kbd>
              ))}
            </span>
          </div>
          {r.note && <p className="mt-1 text-caption leading-relaxed text-fg-muted">{r.note}</p>}
        </li>
      ))}
    </ul>
  )
}

function FeatureList({ items }: { items: FeatureItem[] }) {
  return (
    <dl className="m-0 divide-y divide-line">
      {items.map((item) => (
        <div key={item.title} className="py-3 first:pt-1 last:pb-1">
          <dt className="text-body font-emphasis text-fg">{item.title}</dt>
          <dd className="mt-1 text-caption leading-relaxed text-fg-muted">{item.summary}</dd>
          {item.detail && (
            <details className="group mt-2">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-caption font-emphasis text-interactive select-none hover:underline focus-visible:rounded-badge focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive">
                <ChevronRight aria-hidden="true" size={14} className="shrink-0 transition-transform duration-fast ease-out group-open:rotate-90" />
                <span>Detail selengkapnya</span>
              </summary>
              <p className="mt-1 rounded-inset border border-line bg-surface-subtle p-2 text-caption leading-relaxed text-fg-muted">
                {item.detail}
              </p>
            </details>
          )}
        </div>
      ))}
    </dl>
  )
}

function TouchList({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="m-0 divide-y divide-line">
      {rows.map(([t, d]) => (
        <div key={t} className="py-2 first:pt-1 last:pb-1">
          <dt className="text-body font-emphasis text-fg">{t}</dt>
          <dd className="mt-1 text-caption leading-relaxed text-fg-muted">{d}</dd>
        </div>
      ))}
    </dl>
  )
}
