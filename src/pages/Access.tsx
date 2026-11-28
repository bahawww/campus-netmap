// Akses: pengguna asli (tabel users) dan log audit dari /api/audit (server/audit.ts). Hanya admin; peran lain melihat pemberitahuan.
import { useEffect, useState } from 'react'
import { authed } from '../live'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { BadgeDot, Card, StatStrip } from '../formwork/ui'
import type { Tone } from '../formwork/styles'

type Role = 'admin' | 'editor' | 'viewer'
interface AuditUser { id: number; username: string; name: string; role: Role; disabled: number; created: number; last: number | null }
interface AuditEntry { seq: number; t: number; user: string | null; action: string; target: string | null; detail: string | null }

const ROLE: Record<Role, { tone: Tone; label: string; perms: string }> = {
  admin: { tone: 'accent', label: 'Admin', perms: 'semua izin editor, kelola pengguna, kembalikan versi, lihat log audit' },
  editor: { tone: 'success', label: 'Editor', perms: 'ubah peta, simpan versi, ack alarm, atur maintenance' },
  viewer: { tone: 'neutral', label: 'Viewer', perms: 'lihat peta, dashboard, dan laporan' },
}
const ACTION: Record<string, string> = {
  login: 'masuk', 'login.gagal': 'gagal masuk', logout: 'keluar', 'sandi.ganti': 'mengganti kata sandinya',
  'pengguna.tambah': 'menambah pengguna', 'pengguna.peran': 'mengubah peran', 'pengguna.sandi': 'mereset sandi',
  'pengguna.nonaktif': 'menonaktifkan', 'pengguna.aktif': 'mengaktifkan', 'pengguna.hapus': 'menghapus pengguna',
  'versi.simpan': 'menyimpan versi', 'versi.pulihkan': 'mengembalikan versi', backup: 'membuat backup', 'backup.gagal': 'backup gagal',
  'alarm.ack': 'meng-ack alarm', 'alarm.catatan': 'mencatat alarm', 'maintenance.buat': 'menjadwalkan maintenance',
  'maintenance.hapus': 'menghapus maintenance', 'denah.unggah': 'mengunggah denah', 'peta.edit': 'mengedit peta',
}
const ago = (t: number) => { const m = Math.max(1, Math.round((Date.now() - t) / 60_000)); return m < 60 ? `${m} mnt lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu` }
const fmt = (t: number) => new Intl.DateTimeFormat('id-ID', new Date(t).toDateString() === new Date().toDateString()
  ? { hour: '2-digit', minute: '2-digit', hour12: false } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(t)
const initials = (n: string) => n.split(' ').map((p) => p[0]).slice(0, 2).join('')

async function get<T>(url: string): Promise<T | 'denied' | null> {
  try {
    const r = authed(await fetch(url))
    return r.status === 403 ? 'denied' : r.ok ? (await r.json()) as T : null
  } catch { return null }
}

export default function Access() {
  const [data, setData] = useState<{ users: AuditUser[]; failed: number; log: AuditEntry[]; at: number } | 'denied' | 'error' | null>(null)
  useEffect(() => {
    void Promise.all([get<{ users: AuditUser[]; failed: number }>('/api/audit/users'), get<AuditEntry[]>('/api/audit?limit=100')]).then(([u, log]) =>
      setData(u === 'denied' || log === 'denied' ? 'denied' : u && log ? { ...u, log, at: Date.now() } : 'error'))
  }, [])
  const d = typeof data === 'object' ? data : null
  const users = d?.users ?? []
  const th = 'py-2 pr-3 text-left text-caption font-body text-(--color-muted)'
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Akses' }]}>
      <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
        {data === 'denied' && <Card title="Hanya admin"><p className="text-body text-(--color-muted)">Daftar pengguna dan log audit hanya bisa dilihat admin.</p></Card>}
        {data === 'error' && <Card title="Gagal memuat"><p className="text-body text-(--color-muted)">Data akses tidak bisa diambil dari server. Muat ulang halaman.</p></Card>}
        {d && <>
          <StatStrip label="Ringkasan akses" items={[
            { id: 'u', label: 'Pengguna', value: String(users.length), note: `${users.filter((u) => u.disabled).length} dinonaktifkan` },
            { id: 'adm', label: 'Admin', value: String(users.filter((u) => u.role === 'admin' && !u.disabled).length), note: 'boleh kelola pengguna' },
            { id: 'day', label: 'Aktif 24 jam', value: String(users.filter((u) => u.last && d.at - u.last < 86_400_000).length), note: 'tercatat di log audit' },
            { id: 'fail', label: 'Login gagal 24 jam', value: String(d.failed), note: 'percobaan dengan sandi salah' },
          ]} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-8" title="Pengguna" subtitle="Akun login. Kelola di halaman Pengguna (/admin)." meta={<span className="tabular-nums">{users.length} akun</span>}>
              <div tabIndex={0} role="region" aria-label="Tabel pengguna" className="overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse text-body">
                  <thead><tr className="border-b border-(--color-border)"><th scope="col" className={th}>Nama</th><th scope="col" className={th}>Peran</th><th scope="col" className={th}>Status</th><th scope="col" className={cx(th, 'text-right')}>Terakhir aktif</th></tr></thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.id} className={cx('border-b border-(--color-border) last:border-b-0', !!u.disabled && 'opacity-60')}>
                        <td className="py-2.5 pr-3">
                          <span className="flex items-center gap-3">
                            <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-caption text-(--color-fg)">{initials(u.name)}</span>
                            <span className="flex min-w-0 flex-col"><span className="truncate text-(--color-fg)">{u.name}</span><span className="font-mono text-caption text-(--color-muted)">{u.username}</span></span>
                          </span>
                        </td>
                        <td className="py-2.5 pr-3"><BadgeDot tone={ROLE[u.role].tone}>{ROLE[u.role].label}</BadgeDot></td>
                        <td className="py-2.5 pr-3 text-(--color-muted)">{u.disabled ? 'Nonaktif' : 'Aktif'}</td>
                        <td className="py-2.5 text-right text-caption tabular-nums text-(--color-muted)">{u.last ? ago(u.last) : 'belum tercatat'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
              <Card title="Peran dan izin">
                <ul className="flex flex-col">
                  {(Object.keys(ROLE) as Role[]).map((r) => (
                    <li key={r} className="flex flex-col gap-1.5 border-b border-(--color-border) py-3 first:pt-0 last:border-b-0">
                      <span className="flex items-center justify-between"><BadgeDot tone={ROLE[r].tone}>{ROLE[r].label}</BadgeDot><span className="text-caption tabular-nums text-(--color-muted)">{users.filter((u) => u.role === r).length} orang</span></span>
                      <span className="text-caption text-(--color-muted)">{ROLE[r].perms}</span>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card title="Log audit" meta={`${d.log.length} terbaru`}>
                {d.log.length ? (
                  <div tabIndex={0} role="region" aria-label="Daftar log audit" className="max-h-[560px] overflow-y-auto">
                    <ol className="flex flex-col gap-3.5">
                      {d.log.map((x) => (
                        <li key={x.seq} className="flex items-start gap-3">
                          <time dateTime={new Date(x.t).toISOString()} className="w-20 shrink-0 pt-0.5 font-mono text-caption text-(--color-muted)">{fmt(x.t)}</time>
                          <span className="min-w-0 break-words text-body text-(--color-fg)">
                            <span className="font-mono text-caption">{x.user ?? '?'}</span> {ACTION[x.action] ?? x.action}{x.target && <> <span className="text-(--color-muted)">{x.target}</span></>}
                            {x.detail && <span className="block text-caption text-(--color-muted)">{x.detail}</span>}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : <p className="text-body text-(--color-muted)">Belum ada aktivitas tercatat.</p>}
              </Card>
            </div>
          </div>
        </>}
      </div>
    </Shell>
  )
}
