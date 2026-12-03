// Akun saya: profil, izin peran, ganti kata sandi (WebMCP change_password), dan keluar. Satu-satunya tempat tombol Keluar.
import { useEffect, useRef, useState, type FormEvent } from 'react'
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
import { PageHeader } from '../components/ui/PageHeader'
import { toast, useToastStore } from '../components/ui/Toast'
import { Avatar } from '../account/Avatar'
import { PasswordInput } from '../account/PasswordInput'
import { PERMS, ROLE } from '../account/roles'
import { SettingRow } from '../account/SettingRow'
import { webmcpFormProps } from '../webmcp'

type PwDraft = { old: string; pass: string; confirm: string }
type PwErr = { old?: string; pass?: string; confirm?: string; form?: string }

// Alasan server dipetakan ke field yang relevan; sisanya tampil di bawah form
const errFor = (m: string): PwErr => (m.includes('sekarang') ? { old: m } : m.includes('minimal') ? { pass: m } : { form: m })

export default function Account() {
  const { name, username, role } = useMe()
  const [open, setOpen] = useState(true)
  const [draft, setDraft] = useState<PwDraft | null>(null) // isian yang dikembalikan saat gagal; dikosongkan setelah sukses
  const [errs, setErrs] = useState<PwErr>({})
  const [failCount, setFailCount] = useState(0)
  const formRef = useRef<HTMLFormElement>(null)

  // Fokus ke sandi lama setelah form dibuka lagi karena gagal
  useEffect(() => {
    if (failCount) (formRef.current?.elements.namedItem('old') as HTMLInputElement | null)?.focus()
  }, [failCount])

  // Form langsung tertutup dan sukses langsung diberi tahu; request jalan di belakang
  const okToast = useRef(0) // toast sukses optimistic; ditarik lagi kalau server menolak
  const fail = (d: PwDraft, message: string) => {
    useToastStore.getState().dismiss(okToast.current)
    setDraft(d)
    setErrs(errFor(message))
    setOpen(true)
    setFailCount((n) => n + 1)
  }

  const send = async (d: PwDraft) => {
    try {
      const r = authed(await fetch('/api/account/password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ old: d.old, pass: d.pass }) }))
      const res = r.headers.get('content-type')?.includes('json') ? ((await r.json()) as { ok: boolean; message: string }) : { ok: false, message: `Gagal mengganti sandi (${r.status})` }
      if (res.ok) { setDraft(null); return location.assign('/login') } // semua sesi akun ini sudah dicabut server
      fail(d, res.message)
    } catch {
      fail(d, 'Gagal menghubungi server')
    }
  }

  const changePassword = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const d: PwDraft = { old: String(f.get('old') ?? ''), pass: String(f.get('pass') ?? ''), confirm: String(f.get('confirm') ?? '') }
    if (d.confirm !== d.pass) return setErrs({ confirm: 'Sandi baru dan ulangannya tidak sama.' }) // salah input lokal: tidak perlu request
    setErrs({})
    setOpen(false)
    okToast.current = toast.success('Password diganti')
    void send(d)
  }

  return (
    <Shell crumbs={[{ label: 'NetTwin Kampus', href: '/' }, { label: 'Akun saya' }]}>
      <div className="mx-auto flex max-w-[960px] flex-col gap-8">
        <PageHeader title="Akun saya" subtitle="Profil, izin, dan keamanan akun yang sedang masuk." />

        <div className="flex items-center gap-4">
          {username ? <Avatar name={name} seed={username} size="lg" /> : <Skeleton className="size-16 rounded-full" />}
          <div className="flex min-w-0 flex-col gap-1">
            <span className="truncate text-page font-title text-(--color-fg)">{name}</span>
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
                  <li key={p.label} className={cx('flex items-center gap-3 text-body', ok ? 'text-(--color-fg)' : 'text-(--color-subtle)')}>
                    {ok ? <Check aria-hidden="true" className="size-4 shrink-0 text-(--color-success)" /> : <Minus aria-hidden="true" className="size-4 shrink-0" />}
                    {p.label}
                    <span className="sr-only">{ok ? '(diizinkan)' : '(tidak diizinkan)'}</span>
                  </li>
                )
              })}
            </ul>
          </SettingRow>

          <SettingRow title="Kata sandi" desc="Minimal 8 karakter. Setelah diganti, semua sesi akun ini keluar dan Anda masuk lagi dengan sandi baru.">
            {open ? (
              <form
                ref={formRef}
                onSubmit={changePassword}
                className="flex max-w-md flex-col gap-3"
                {...webmcpFormProps({ name: 'change_password', description: "Change the current user's password." })}
              >
                <Field label="Sandi sekarang" error={errs.old}>
                  <PasswordInput name="old" autoComplete="current-password" minLength={undefined} required defaultValue={draft?.old} />
                </Field>
                <Field label="Sandi baru" error={errs.pass}>
                  <PasswordInput name="pass" autoComplete="new-password" required defaultValue={draft?.pass} />
                </Field>
                <Field label="Ulangi sandi baru" error={errs.confirm}>
                  <PasswordInput name="confirm" autoComplete="new-password" required defaultValue={draft?.confirm} />
                </Field>
                {errs.form && <p role="alert" className="text-caption font-title text-(--color-error)">{errs.form}</p>}
                <Button type="submit" variant="primary" size="sm" className="self-start">Ganti kata sandi</Button>
              </form>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => setOpen(true)} className="self-start">Ganti kata sandi</Button>
            )}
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
