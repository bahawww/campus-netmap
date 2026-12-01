// Akun saya: profil, izin peran, ganti kata sandi (WebMCP change_password), dan keluar. Satu-satunya tempat tombol Keluar.
import { useState, type FormEvent } from 'react'
import { Check, LogOut, Minus } from '../icons'
import { useMe } from '../collab'
import { authed } from '../live'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { buttonCls } from '../components/ui/buttonStyles'
import { Field } from '../components/ui/Field'
import { Skeleton } from '../components/ui/Skeleton'
import { Avatar } from '../account/Avatar'
import { PasswordInput } from '../account/PasswordInput'
import { PERMS, ROLE } from '../account/roles'
import { SettingRow } from '../account/SettingRow'
import { webmcpFormProps } from '../webmcp'

export default function Account() {
  const { name, username, role } = useMe()
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const changePassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    if (f.get('confirm') !== null && f.get('confirm') !== f.get('pass')) return setErr('Sandi baru dan ulangannya tidak sama.')
    setBusy(true)
    setErr('')
    try {
      const r = authed(await fetch('/api/account/password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ old: f.get('old'), pass: f.get('pass') }) }))
      const res = r.headers.get('content-type')?.includes('json') ? ((await r.json()) as { ok: boolean; message: string }) : { ok: false, message: `Gagal mengganti sandi (${r.status})` }
      if (res.ok) return location.assign('/login') // semua sesi akun ini sudah dicabut server
      setErr(res.message)
    } catch {
      setErr('Gagal menghubungi server')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell crumbs={[{ label: 'NetTwin Kampus', href: '/' }, { label: 'Akun saya' }]}>
      <div className="mx-auto flex max-w-[960px] flex-col gap-8">
        <header className="flex flex-col gap-1">
          <h1 className="text-xl font-title text-(--color-fg)">Akun saya</h1>
          <p className="text-body text-(--color-muted)">Profil, izin, dan keamanan akun yang sedang masuk.</p>
        </header>

        <div className="flex items-center gap-4">
          {username ? <Avatar name={name} seed={username} size="lg" /> : <Skeleton className="size-16 rounded-full" />}
          <div className="flex min-w-0 flex-col gap-1">
            <span className="truncate text-xl font-title text-(--color-fg)">{name}</span>
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-caption text-(--color-muted)">@{username || '…'}</span>
              {role && <Badge tone={ROLE[role].tone} size="sm">{ROLE[role].label}</Badge>}
            </span>
          </div>
        </div>

        <div className="flex flex-col divide-y divide-(--color-border) border-t border-(--color-border) pt-6">
          <SettingRow title="Peran dan izin" desc={role ? `${ROLE[role].desc} Peran hanya bisa diubah oleh admin.` : 'Peran hanya bisa diubah oleh admin.'}>
            <ul className="flex flex-col gap-2">
              {PERMS.map((p) => {
                const ok = !!role && p.roles.includes(role)
                return (
                  <li key={p.label} className={cx('flex items-center gap-2.5 text-body', ok ? 'text-(--color-fg)' : 'text-(--color-subtle)')}>
                    {ok ? <Check aria-hidden="true" className="size-4 shrink-0 text-(--color-success)" /> : <Minus aria-hidden="true" className="size-4 shrink-0" />}
                    {p.label}
                    <span className="sr-only">{ok ? '(diizinkan)' : '(tidak diizinkan)'}</span>
                  </li>
                )
              })}
            </ul>
          </SettingRow>

          <SettingRow title="Kata sandi" desc="Minimal 8 karakter. Setelah diganti, semua sesi akun ini keluar dan Anda masuk lagi dengan sandi baru.">
            <form
              onSubmit={(e) => void changePassword(e)}
              className="flex max-w-md flex-col gap-3"
              {...webmcpFormProps({ name: 'change_password', description: "Change the current user's password." })}
            >
              <Field label="Sandi sekarang">
                <PasswordInput name="old" autoComplete="current-password" minLength={undefined} required />
              </Field>
              <Field label="Sandi baru">
                <PasswordInput name="pass" autoComplete="new-password" required />
              </Field>
              <Field label="Ulangi sandi baru">
                <PasswordInput name="confirm" autoComplete="new-password" required />
              </Field>
              {err && <p role="alert" className="text-caption font-title text-(--color-error)">{err}</p>}
              <Button type="submit" variant="primary" size="sm" loading={busy} className="self-start">Ganti kata sandi</Button>
            </form>
          </SettingRow>

          <SettingRow title="Sesi" desc="Keluar dari NetTwin di perangkat ini.">
            <a href="/logout" className={buttonCls({ variant: 'secondary', size: 'sm' })}>
              <LogOut aria-hidden="true" className="size-4 shrink-0" />
              Keluar
            </a>
          </SettingRow>
        </div>
      </div>
    </Shell>
  )
}
