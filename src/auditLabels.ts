// Nama aksi log audit (server/audit.ts) dalam bahasa pengguna; kode yang tidak dikenal tampil apa adanya
export const AUDIT_ACTION: Record<string, string> = {
  login: 'Masuk',
  'login.gagal': 'Gagal masuk',
  logout: 'Keluar',
  'sandi.ganti': 'Ganti kata sandi',
  'token.buat': 'Buat token agen',
  'token.cabut': 'Cabut token agen',
  'pengguna.tambah': 'Tambah pengguna',
  'pengguna.peran': 'Ubah peran',
  'pengguna.sandi': 'Reset kata sandi',
  'pengguna.nonaktif': 'Nonaktifkan pengguna',
  'pengguna.aktif': 'Aktifkan pengguna',
  'pengguna.hapus': 'Hapus pengguna',
  'versi.simpan': 'Simpan versi',
  'versi.pulihkan': 'Pulihkan versi',
  backup: 'Buat backup',
  'backup.gagal': 'Backup gagal',
  'alarm.ack': 'Akui alarm',
  'alarm.catatan': 'Catat alarm',
  'maintenance.buat': 'Jadwalkan pemeliharaan',
  'maintenance.hapus': 'Hapus pemeliharaan',
  'denah.unggah': 'Unggah denah',
  'peta.edit': 'Edit peta',
  'peta.edit.ai': 'Edit peta oleh agen',
  'laporan.jadwal': 'Jadwalkan laporan',
  'konsol.jalankan': 'Jalankan perintah konsol',
}
export const auditAction = (a: string) => AUDIT_ACTION[a] ?? a

// Kata kerja untuk kalimat log: "<aktor> <kata kerja> <target>"
export const AUDIT_VERB: Record<string, string> = {
  login: 'masuk',
  'login.gagal': 'gagal masuk',
  logout: 'keluar',
  'sandi.ganti': 'mengganti kata sandinya',
  'token.buat': 'membuat token agen',
  'token.cabut': 'mencabut token agen',
  'pengguna.tambah': 'menambah pengguna',
  'pengguna.peran': 'mengubah peran',
  'pengguna.sandi': 'mereset kata sandi',
  'pengguna.nonaktif': 'menonaktifkan pengguna',
  'pengguna.aktif': 'mengaktifkan pengguna',
  'pengguna.hapus': 'menghapus pengguna',
  'versi.simpan': 'menyimpan versi',
  'versi.pulihkan': 'memulihkan versi',
  backup: 'membuat backup',
  'backup.gagal': 'gagal membuat backup',
  'alarm.ack': 'mengonfirmasi alarm',
  'alarm.catatan': 'mencatat alarm',
  'maintenance.buat': 'menjadwalkan pemeliharaan',
  'maintenance.hapus': 'menghapus pemeliharaan',
  'denah.unggah': 'mengunggah denah',
  'peta.edit': 'mengedit peta',
  'peta.edit.ai': 'mengedit peta lewat agen',
  'laporan.jadwal': 'menjadwalkan laporan',
  'konsol.jalankan': 'menjalankan perintah konsol',
}
export const auditVerb = (a: string) => AUDIT_VERB[a] ?? auditAction(a).toLowerCase()

export type AuditKind = 'Akses' | 'Alarm' | 'Peta' | 'Backup' | 'Lainnya'
export function auditKind(action: string): AuditKind {
  if (
    action.startsWith('login') ||
    action === 'logout' ||
    action.startsWith('sandi.') ||
    action.startsWith('token.') ||
    action.startsWith('pengguna.') ||
    action.startsWith('konsol.')
  ) return 'Akses'
  if (action.startsWith('alarm.') || action.startsWith('maintenance.')) return 'Alarm'
  if (action.startsWith('peta.') || action.startsWith('denah.') || action.startsWith('versi.')) return 'Peta'
  if (action.startsWith('backup')) return 'Backup'
  return 'Lainnya'
}
