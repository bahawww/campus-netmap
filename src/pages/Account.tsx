// Akun saya: profil, izin peran, ganti kata sandi (WebMCP change_password), dan keluar. Keluar juga ada di menu avatar topbar.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, LogOut, Minus } from '../icons'
import { Banner } from '@astryxdesign/core/Banner'
import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { FormLayout } from '@astryxdesign/core/FormLayout'
import { useMe } from '../collab'
import { authed } from '../live'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { PageHeader } from '../components/PageHeader'
import { toast, useToastStore } from '../toast'
import { AgentTokens } from '../account/AgentTokens'
import { Avatar } from '../account/Avatar'
import { PasswordInput } from '../account/PasswordInput'
import { PERMS, ROLE } from '../account/roles'
import { SettingRow } from '../account/SettingRow'
import { firstInvalid, pwErrors } from '../account/validate'
import { webmcpFormProps } from '../webmcp'
import { onLinkClick } from '../router'

type PwDraft = { old: string; pass: string; confirm: string }
type PwErr = { old?: string; pass?: string; confirm?: string; form?: string }

// Alasan server dipetakan ke field yang relevan; sisanya tampil di bawah form
const errFor = (m: string): PwErr => (m.includes('sekarang') ? { old: m } : m.includes('minimal') ? { pass: m } : { form: m })

export default function Account() {
  const { name, username, role } = useMe()
  const [open, setOpen] = useState(true)
  const [draft, setDraft] = useState<PwDraft | null>(null) // isian yang dikembalikan saat gagal; dikosongkan setelah sukses
  const [errs, setErrs] = useState<PwErr>({})
  const [pw, setPw] = useState<PwDraft>({ old: '', pass: '', confirm: '' }) // isian terkini, hanya untuk mengaktifkan tombol
  const pwValid = !firstInvalid(pwErrors(pw), ['old', 'pass', 'confirm'])
  const [failCount, setFailCount] = useState(0)
  const [sending, setSending] = useState(false) // request sandi masih jalan: baris diberi garis putus
  const formRef = useRef<HTMLFormElement>(null)

  // Fokus ke sandi lama setelah form dibuka lagi karena gagal
  useEffect(() => {
    if (failCount) (formRef.current?.elements.namedItem('old') as HTMLInputElement | null)?.focus()
  }, [failCount])

  // Form langsung tertutup dan sukses langsung diberi tahu; request jalan di belakang
  const okToast = useRef(0) // toast sukses optimistic; ditarik lagi kalau server menolak
  const fail = (d: PwDraft, message: string) => {
    useToastStore.getState().dismiss(okToast.current)
    setSending(false)
    toast.error(message, { action: { label: 'Coba lagi', onClick: () => start(d) } })
    setDraft(d)
    setPw(d)
    setErrs(errFor(message))
    setOpen(true)
    setFailCount((n) => n + 1)
  }

  const send = async (d: PwDraft) => {
    try {
      const r = authed(await fetch('/api/account/password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ old: d.old, pass: d.pass }) }))
      const res = r.headers.get('content-type')?.includes('json') ? ((await r.json()) as { ok: boolean; message: string }) : { ok: false, message: `Gagal mengganti kata sandi (${r.status})` }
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
    // Validasi lokal sebelum optimistic: salah isi tidak memulai op dan tidak mengirim request
    const bad = pwErrors(d)
    setErrs(bad)
    const first = firstInvalid(bad, ['old', 'pass', 'confirm'])
    if (first) return (formRef.current?.elements.namedItem(first) as HTMLInputElement | null)?.focus()
    start(d)
  }

  function start(d: PwDraft) {
    setErrs({})
    setPw({ old: '', pass: '', confirm: '' })
    setOpen(false)
    setSending(true)
    okToast.current = toast.success('Kata sandi diganti')
    void send(d)
  }

  return (
    <Shell crumbs={[{ label: 'NetTwin Kampus', href: '/' }, { label: 'Akun saya' }]}>
      <div className="flex max-w-4xl flex-col gap-8">
        <PageHeader title="Akun saya" subtitle="Profil, izin, dan keamanan akun yang sedang masuk." />

        <div className="flex items-center gap-4">
          {username ? <Avatar name={name} seed={username} size="lg" /> : <span className="inline-flex overflow-hidden rounded-full"><Skeleton width={64} height={64} radius={0} /></span>}
          <div className="flex min-w-0 flex-col gap-1">
            <span className="truncate text-title font-title text-(--color-fg)" title={name}>{name}</span>
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-caption text-(--color-muted)">@{username || '…'}</span>
              {role && <Badge variant="neutral" label={ROLE[role].label} />}
            </span>
          </div>
        </div>

        {/* Garis rambut bawaan nyaris tak terlihat di permukaan konten non-bleed; pakai warna border sampai token W0 diperbaiki */}
        <div className="flex flex-col divide-rule rule-t pt-6">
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

          <SettingRow title="Kata sandi" desc="Minimal 8 karakter. Setelah diganti, semua sesi akun ini keluar dan Anda masuk lagi dengan kata sandi baru.">
            {open ? (
              <form
                ref={formRef}
                onSubmit={changePassword}
                className="flex max-w-md flex-col gap-3"
                {...webmcpFormProps({ name: 'change_password', description: "Change the current user's password." })}
              >
                <FormLayout>
                  <PasswordInput label="Kata sandi sekarang" name="old" autoComplete="current-password" defaultValue={draft?.old} error={errs.old} onValue={(v) => setPw((p) => ({ ...p, old: v }))} />
                  <PasswordInput label="Kata sandi baru" name="pass" autoComplete="new-password" defaultValue={draft?.pass} error={errs.pass} onValue={(v) => setPw((p) => ({ ...p, pass: v }))} />
                  <PasswordInput label="Ulangi kata sandi baru" name="confirm" autoComplete="new-password" defaultValue={draft?.confirm} error={errs.confirm} onValue={(v) => setPw((p) => ({ ...p, confirm: v }))} />
                </FormLayout>
                {errs.form && <Banner status="error" title={errs.form} />}
                {/* Aktif hanya bila ketiga isian valid (H25); syaratnya tertulis di deskripsi baris */}
                <Button type="submit" variant="primary" size="sm" label="Ganti kata sandi" className="self-start" isDisabled={!pwValid} />
              </form>
            ) : (
              <span data-pending={sending ? 'pending' : undefined} className="self-start">
                <Button variant="secondary" size="sm" label="Ganti kata sandi" onClick={() => setOpen(true)} />
              </span>
            )}
          </SettingRow>

          <SettingRow title="Token akses agen" desc="Untuk agen seperti Claude yang membaca atau menyunting peta lewat MCP. Hak token mengikuti peran Anda. Cabut token yang tidak dipakai.">
            <AgentTokens viewer={role === 'viewer'} />
          </SettingRow>

          {role === 'admin' && (
            <SettingRow className="lg:hidden" title="Akses" desc="Kelola pengguna dan peran.">
              <Button href="/akses" onClick={onLinkClick} variant="secondary" size="sm" label="Buka Akses" />
            </SettingRow>
          )}

          <SettingRow title="Sesi" desc="Keluar dari NetTwin di perangkat ini.">
            <Button href="/logout" variant="secondary" size="sm" label="Keluar" icon={<LogOut aria-hidden="true" />} />
          </SettingRow>
        </div>
      </div>
    </Shell>
  )
}
