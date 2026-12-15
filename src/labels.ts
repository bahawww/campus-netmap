// Peta label (F3): satu kamus dari nilai mentah (kode server, ID, path, nama akun) ke teks yang dibaca pengguna.
// Hanya untuk teks layar; ekspor, URL, dan nilai ke server tetap memakai nilai mentah.

/** Nama produk tunggal: judul tab, logo, login, breadcrumb (L4). */
export const PRODUCT_NAME = 'NetTwin Kampus'

/** Kampus di data ini. Data belum mengenal banyak kampus: pemilih kampus di sidebar hanya berisi satu pilihan. */
export const CAMPUS = { short: 'Polines', name: 'Politeknik Negeri Semarang' } as const

/** Status perangkat: satu nama per status di semua layar (titik + kata). Jangan memakai online/offline/hidup/Perlu dicek. */
/** Satu nama per jenis kabel di seluruh UI (detail perangkat, topologi, 3D, laporan, editor). */
export const LINK_KIND_LABEL = { utp: 'UTP', fiber: 'Fiber', wireless: 'Nirkabel' } as const
export const STATUS_LABEL = { up: 'Normal', warning: 'Peringatan', down: 'Mati', unknown: 'Tanpa data', maintenance: 'Pemeliharaan' } as const

/** Jenis gangguan alarm (kolom kind di server/alarms.ts). */
const ALARM_KIND: Record<string, string> = { down: STATUS_LABEL.down, up: STATUS_LABEL.up, flap: 'Naik turun', latency: 'Latensi tinggi', loss: 'Paket hilang' }
export const alarmKindLabel = (kind: string | null | undefined) => (kind ? ALARM_KIND[kind] ?? sentence(kind) : 'Tidak diketahui')

/** Halaman aplikasi: satu daftar untuk label, deskripsi pencarian cepat, dan judul tab. */
export const PAGES: readonly { href: string; label: string; description: string }[] = [
  { href: '/', label: 'Ringkasan', description: 'Kondisi jaringan saat ini' },
  { href: '/digital-twin', label: 'Digital twin', description: 'Peta dan denah gedung' },
  { href: '/alarm', label: 'Alarm', description: 'Insiden dan pemeliharaan' },
  { href: '/perangkat', label: 'Perangkat', description: 'Daftar perangkat jaringan' },
  { href: '/pemantauan', label: 'Pemantauan', description: 'Ketersediaan dan latensi' },
  { href: '/laporan', label: 'Laporan', description: 'Uptime gedung dan ekspor' },
  { href: '/akses', label: 'Akses', description: 'Pengguna, peran, dan log aktivitas' },
  { href: '/akun', label: 'Akun saya', description: 'Profil dan kata sandi' },
]
function sentence(raw: string) {
  const s = raw.replace(/[-_]+/g, ' ').trim()
  return s ? s[0].toUpperCase() + s.slice(1) : raw
}

/** H16: buang akhiran "(salin)" yang tertinggal dari menggandakan gedung atau ruang ("Ruang 2.1 (salin) (salin)" -> "Ruang 2.1"). */
// Singkatan ruang/gedung menempel ke kata berikutnya (nbsp): 'R. Kelas 408' tidak pernah terbelah jadi 'R.' / 'Kelas 408'
export const stripCopy = (s: string | null | undefined): string => (s ?? '').replace(/(\s*\(salin\))+\s*$/i, '').trim().replace(/\b(R|Gd|Lt|Rg)\. /g, '$1.\u00a0')

/** Nama jenis perangkat untuk teks (subjudul hasil cari, dsb.). Jenis tak dikenal -> Lainnya. */
const DEVICE_TYPE: Record<string, string> = { router: 'Router', switch: 'Switch', ap: 'Access point', server: 'Server' }
export const deviceTypeLabel = (t: string | undefined) => (t && DEVICE_TYPE[t]) || 'Lainnya'
