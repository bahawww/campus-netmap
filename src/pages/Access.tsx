// Akses: pengguna, peran, dan aktivitas terbaru. Data contoh dari /api/metrics/access (bukan akun login sebenarnya).
import { ShieldCheck, ShieldOff } from 'lucide-react'
import { useMetricsGet } from '../metrics/client'
import type { AccessData, Role } from '../metrics/types'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { BadgeDot, Card, StatStrip } from '../formwork/ui'
import type { Tone } from '../formwork/styles'

const ROLE: Record<Role, { tone: Tone; label: string }> = { admin: { tone: 'accent', label: 'Admin' }, editor: { tone: 'success', label: 'Editor' }, viewer: { tone: 'neutral', label: 'Viewer' } }
const ago = (t: number) => { const m = Math.max(1, Math.round((Date.now() - t) / 60_000)); return m < 60 ? `${m} mnt lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu` }
const clock = (t: number) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(t)
const initials = (n: string) => n.split(' ').map((p) => p[0]).slice(0, 2).join('')

export default function Access() {
  const a = useMetricsGet<AccessData>('access')
  const users = a?.users ?? []
  const day = users.filter((u) => Date.now() - u.lastSeen < 86_400_000).length
  const mfa = users.length ? Math.round((users.filter((u) => u.mfa).length / users.length) * 100) : 0
  const th = 'py-2 pr-3 text-left text-caption font-body text-(--color-muted)'
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Akses' }]}>
      <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
        <StatStrip label="Ringkasan akses" items={[
          { id: 'u', label: 'Pengguna', value: String(users.length), note: `${users.filter((u) => !u.active).length} dinonaktifkan` },
          { id: 'adm', label: 'Admin', value: String(users.filter((u) => u.role === 'admin').length), note: 'boleh kelola pengguna' },
          { id: 'day', label: 'Aktif 24 jam', value: String(day), tone: 'positive', delta: '+2', note: 'masuk atau mengedit' },
          { id: 'mfa', label: 'MFA aktif', value: `${mfa}%`, tone: mfa >= 80 ? 'positive' : 'negative', delta: mfa >= 80 ? 'sesuai kebijakan' : 'di bawah target 80%', note: 'wajib untuk admin dan editor' },
        ]} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-8" title="Pengguna" subtitle="Data contoh untuk showcase, bukan akun login sebenarnya" meta={<span className="tabular-nums">{users.length} akun</span>}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-body">
                <thead><tr className="border-b border-(--color-border)"><th scope="col" className={th}>Nama</th><th scope="col" className={th}>Tim</th><th scope="col" className={th}>Peran</th><th scope="col" className={th}>MFA</th><th scope="col" className={cx(th, 'text-right')}>Terakhir aktif</th></tr></thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className={cx('border-b border-(--color-border) last:border-b-0', !u.active && 'opacity-60')}>
                      <td className="py-2.5 pr-3">
                        <span className="flex items-center gap-3">
                          <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-caption text-(--color-fg)">{initials(u.name)}</span>
                          <span className="flex min-w-0 flex-col"><span className="truncate text-(--color-fg)">{u.name}</span><span className="font-mono text-caption text-(--color-muted)">{u.username}{!u.active && ', nonaktif'}</span></span>
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-(--color-muted)">{u.team}</td>
                      <td className="py-2.5 pr-3"><BadgeDot tone={ROLE[u.role].tone}>{ROLE[u.role].label}</BadgeDot></td>
                      <td className="py-2.5 pr-3">{u.mfa ? <span className="inline-flex items-center gap-1.5 text-(--color-success)"><ShieldCheck aria-hidden className="size-4" />Aktif</span> : <span className="inline-flex items-center gap-1.5 text-(--color-muted)"><ShieldOff aria-hidden className="size-4" />Belum</span>}</td>
                      <td className="py-2.5 text-right text-caption tabular-nums text-(--color-muted)">{ago(u.lastSeen)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
            <Card title="Peran dan izin">
              <ul className="flex flex-col">
                {(a?.roles ?? []).map((r) => (
                  <li key={r.role} className="flex flex-col gap-1.5 border-b border-(--color-border) py-3 first:pt-0 last:border-b-0">
                    <span className="flex items-center justify-between"><BadgeDot tone={ROLE[r.role].tone}>{r.label}</BadgeDot><span className="text-caption tabular-nums text-(--color-muted)">{r.count} orang</span></span>
                    <span className="text-caption text-(--color-muted)">{r.perms.join(', ')}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Aktivitas terbaru" meta="Hari ini">
              <ol className="flex flex-col gap-3.5">
                {(a?.activity ?? []).map((x) => (
                  <li key={x.id} className="flex items-start gap-3">
                    <time dateTime={new Date(x.t).toISOString()} className="w-10 shrink-0 pt-0.5 font-mono text-caption text-(--color-muted)">{clock(x.t)}</time>
                    <span className="min-w-0 text-body text-(--color-fg)"><span className="font-mono text-caption">{x.user}</span> {x.action} <span className="text-(--color-muted)">{x.target}</span></span>
                  </li>
                ))}
              </ol>
            </Card>
          </div>
        </div>
      </div>
    </Shell>
  )
}
