// Peta label (F3): satu kamus dari nilai mentah (kode server, ID, path, nama akun) ke teks yang dibaca pengguna.
// Hanya untuk teks layar; ekspor, URL, dan nilai ke server tetap memakai nilai mentah.

/** Nama produk tunggal: judul tab, logo, login, breadcrumb (L4). */
export const PRODUCT_NAME = 'NetTwin Kampus'

/** Kampus di data ini. Data belum mengenal banyak kampus: pemilih kampus di sidebar hanya berisi satu pilihan. */
export const CAMPUS = { short: 'Polines', name: 'Politeknik Negeri Semarang' } as const

/** Status perangkat efektif (live.ts St) dan status ping mentah. */
const STATUS: Record<string, string> = { up: 'Normal', down: 'Mati', none: 'Tidak diketahui', unknown: 'Tidak diketahui', warning: 'Peringatan', maintenance: 'Pemeliharaan' }
export const statusLabel = (raw: string | null | undefined) => (raw ? STATUS[raw] ?? sentence(raw) : STATUS.none)

/** Jenis gangguan alarm (kolom kind di server/alarms.ts). */
const ALARM_KIND: Record<string, string> = { down: 'Mati', up: 'Normal', flap: 'Naik turun', latency: 'Latensi tinggi', loss: 'Paket hilang' }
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
/** Nama halaman untuk path (cocok awalan: /perangkat/RT-3 -> Perangkat). Path tidak dikenal -> null. */
export function pageLabel(path: string): string | null {
  const p = path.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  let best: (typeof PAGES)[number] | undefined
  for (const pg of PAGES) if (pg.href === p || (pg.href !== '/' && p.startsWith(`${pg.href}/`))) if (!best || pg.href.length > best.href.length) best = pg
  return best?.label ?? null
}

// Singkatan yang ditulis kapital saat nama akun dimanusiakan
const ACRONYM = new Set(['noc', 'it', 'ap', 'nms', 'ta', 'ups', 'vlan'])
/**
 * Nama tampilan untuk pengguna: "Rizky (NOC)" tetap; akun teknis "admin-noc" -> "Admin NOC".
 * Hanya mengubah handle tanpa spasi (huruf kecil, - _ .); nama orang dibiarkan.
 */
export function personName(handle: string | null | undefined): string {
  if (!handle) return ''
  if (/\s/.test(handle) || /[A-Z]/.test(handle)) return handle
  return handle.split(/[-_.]+/).filter(Boolean).map((w) => (ACRONYM.has(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' ')
}

/** Nama perangkat untuk ID (RT-3 -> Router 3); ID tidak dikenal tetap ID-nya. */
export function deviceLabel(id: string, devices: readonly { properties: { id: string; name?: string } }[] | undefined): string {
  return devices?.find((d) => d.properties.id === id)?.properties.name || id
}

function sentence(raw: string) {
  const s = raw.replace(/[-_]+/g, ' ').trim()
  return s ? s[0].toUpperCase() + s.slice(1) : raw
}

/** H16: buang akhiran "(salin)" yang tertinggal dari menggandakan gedung atau ruang ("Ruang 2.1 (salin) (salin)" -> "Ruang 2.1"). */
export const stripCopy = (s: string | null | undefined): string => (s ?? '').replace(/(\s*\(salin\))+\s*$/i, '').trim()

/** Nama jenis perangkat untuk teks (subjudul hasil cari, dsb.). Jenis tak dikenal -> Lainnya. */
const DEVICE_TYPE: Record<string, string> = { router: 'Router', switch: 'Switch', ap: 'Access point', server: 'Server' }
export const deviceTypeLabel = (t: string | undefined) => (t && DEVICE_TYPE[t]) || 'Lainnya'
