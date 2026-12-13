// Akun saya: profil, izin peran, ganti kata sandi (WebMCP change_password), dan keluar. Keluar juga ada di menu avatar topbar.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { colorVars, radiusVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Check, Lock, LogOut, Minus, Monitor, Moon, ShieldCheck, Sun, UserRound } from '../icons'
import { Banner } from '@astryxdesign/core/Banner'
import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { FormLayout } from '@astryxdesign/core/FormLayout'
import { useMe } from '../collab'
import { authed } from '../live'
import Shell from '../shell/Shell'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { usePhone } from '../shell/phone'
import { useTheme, type ThemeMode } from '../theme'
import { bp, c, mq } from '../styles/app.stylex'
import { fw, t, u } from '../styles/ui'
import { toast, useToastStore } from '../toast'
import { AgentTokens } from '../account/AgentTokens'
import { Avatar } from '../account/Avatar'
import { PasswordInput } from '../account/PasswordInput'
import { PERMS, ROLE } from '../account/roles'
import { firstInvalid, PW_MIN, pwErrors } from '../account/validate'
import { webmcpFormProps } from '../webmcp'
import { onLinkClick } from '../router'

type PwDraft = { old: string; pass: string; confirm: string }
type PwErr = { old?: string; pass?: string; confirm?: string; form?: string }

// Alasan server dipetakan ke field yang relevan; sisanya tampil di bawah form
const errFor = (m: string): PwErr => (m.includes('sekarang') ? { old: m } : m.includes('minimal') ? { pass: m } : { form: m })

export default function Account() {
  const { name, username, role } = useMe()
  const [open, setOpen] = useState(false) // dialog ganti sandi
  const [draft, setDraft] = useState<PwDraft | null>(null) // isian yang dikembalikan saat gagal; dikosongkan setelah sukses
  const [errs, setErrs] = useState<PwErr>({})
  const [pw, setPw] = useState<PwDraft>({ old: '', pass: '', confirm: '' }) // isian terkini, hanya untuk mengaktifkan tombol
  const pwValid = !firstInvalid(pwErrors(pw), ['old', 'pass', 'confirm'])
  const [failCount, setFailCount] = useState(0)
  const [sending, setSending] = useState(false) // request sandi masih jalan: baris diberi garis putus
  const formRef = useRef<HTMLFormElement>(null)
  const [formKey, setFormKey] = useState(0) // form selalu terpasang (tool WebMCP change_password); kunci baru = isian bersih
  const toggle = (next: boolean) => {
    setOpen(next)
    if (!next) { setPw({ old: '', pass: '', confirm: '' }); setErrs({}); setDraft(null); setFormKey((k) => k + 1) }
  }

  // Fokus ke sandi lama setelah form dibuka lagi karena gagal
  useEffect(() => {
    if (failCount) requestAnimationFrame(() => (formRef.current?.elements.namedItem('old') as HTMLInputElement | null)?.focus())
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
    setFormKey((k) => k + 1) // isian lama dipasang lagi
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
    if (first) {
      const focus = () => (formRef.current?.elements.namedItem(first) as HTMLInputElement | null)?.focus()
      if (open) return focus()
      setPw(d)
      setOpen(true) // tool WebMCP bisa mengisi saat dialog tertutup: buka supaya galatnya terlihat
      return void requestAnimationFrame(focus)
    }
    start(d)
  }

  function start(d: PwDraft) {
    setErrs({})
    toggle(false)
    setSending(true)
    okToast.current = toast.success('Kata sandi diganti')
    void send(d)
  }

  const phone = usePhone()
  const allowed = PERMS.filter((p) => !!role && p.roles.includes(role)).length
  const [permsOpen, setPermsOpen] = useState(false)
  const theme = useTheme((s) => s.mode)
  const setTheme = useTheme((s) => s.setMode)
  const hint = pw.pass && pw.pass.length < PW_MIN ? `Minimal ${PW_MIN} karakter. Sekarang ${pw.pass.length} karakter.` : undefined

  return (
    <Shell crumbs={[{ label: 'NetTwin Kampus', href: '/' }, { label: 'Akun saya' }]}>
      <div {...stylex.props(st.page)}>
        <header {...stylex.props(st.hero)}>
          {username ? <Avatar name={name} seed={username} size="lg" /> : <span {...stylex.props(st.skel)}><Skeleton width={64} height={64} radius={0} /></span>}
          <div {...stylex.props(st.heroText)}>
            <h1 {...stylex.props(u.truncate, t.page, fw.title, st.fg)} title={name}>{name}</h1>
            <span {...stylex.props(st.heroMeta, t.caption)}>
              <span {...stylex.props(st.mono)}>@{username || '…'}</span>
              {role && <><Badge variant="neutral" label={ROLE[role].label} /><span>{allowed} dari {PERMS.length} izin</span></>}
            </span>
          </div>
        </header>

        <Section icon={<ShieldCheck aria-hidden="true" size={16} />} title="Keamanan">
          <Row label="Kata sandi">
            <Value main="Terpasang" sub="Menggantinya mengeluarkan semua sesi." />
            <span data-pending={sending ? 'pending' : undefined}><Button variant="secondary" size="sm" label="Ganti" onClick={() => setOpen(true)} /></span>
          </Row>
          <Row label="Token akses agen"><div {...stylex.props(st.grow)}><AgentTokens viewer={role === 'viewer'} /></div></Row>
          <Row label="Sesi">
            <Value main="Perangkat ini" sub={thisBrowser()} />
            <Button href="/logout" variant="secondary" size="sm" label="Keluar" icon={<LogOut aria-hidden="true" />} />
          </Row>
        </Section>

        <Section icon={<UserRound aria-hidden="true" size={16} />} title="Profil">
          <Row label="Nama tampil"><Value main={name} /></Row>
          <Row label="Username"><Value main={<span {...stylex.props(st.mono)}>@{username || '…'}</span>} /><span {...stylex.props(st.locked, t.caption)}><Lock aria-hidden="true" size={14} />Tidak bisa diubah</span></Row>
          <Row label="Peran dan izin">
            <Value main={role ? `${ROLE[role].label}, ${allowed} dari ${PERMS.length} izin` : '…'} sub="Diubah oleh admin di halaman Akses." />
            <Button variant="secondary" size="sm" label={permsOpen ? 'Sembunyikan' : 'Lihat izin'} aria-expanded={permsOpen} onClick={() => setPermsOpen((v) => !v)} />
          </Row>
          {permsOpen && (
            <ul {...stylex.props(st.perms)}>
              {PERMS.map((p) => {
                const ok = !!role && p.roles.includes(role)
                return (
                  <li key={p.label} {...stylex.props(st.perm, t.body, ok ? st.fg : st.subtle)}>
                    {ok ? <Check aria-hidden="true" size={16} {...stylex.props(st.noShrink, st.okIcon)} /> : <Minus aria-hidden="true" size={16} {...stylex.props(st.noShrink)} />}
                    {p.label}
                    <span {...stylex.props(u.srOnly)}>{ok ? '(diizinkan)' : '(tidak diizinkan)'}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </Section>

        <Section icon={<Sun aria-hidden="true" size={16} />} title="Tampilan">
          <Row label="Tema">
            <SegmentedControl label="Tema" size="sm" value={theme} onChange={(v) => setTheme(v as ThemeMode)}>
              <SegmentedControlItem value="light" label="Terang" icon={<Sun aria-hidden="true" size={16} />} />
              <SegmentedControlItem value="dark" label="Gelap" icon={<Moon aria-hidden="true" size={16} />} />
              <SegmentedControlItem value="system" label="Sistem" icon={<Monitor aria-hidden="true" size={16} />} />
            </SegmentedControl>
          </Row>
        </Section>

        {role === 'admin' && (
          <div {...stylex.props(st.lgHide)}><Button href="/akses" onClick={onLinkClick} variant="secondary" size="sm" label="Buka Akses" /></div>
        )}
      </div>

      <Dialog isOpen={open} onOpenChange={toggle} purpose="form" width={420} variant={phone ? 'fullscreen' : 'standard'}>
        <DialogHeader title="Ganti kata sandi" subtitle={`Setelah diganti, semua sesi akun ini keluar, termasuk ${phone ? 'ponsel' : 'perangkat'} ini. Anda masuk lagi dengan kata sandi baru.`} onOpenChange={toggle} />
        <form key={formKey} ref={formRef} onSubmit={changePassword} {...stylex.props(st.form)} {...webmcpFormProps({ name: 'change_password', description: "Change the current user's password." })}>
          <FormLayout>
            <PasswordInput label="Kata sandi sekarang" name="old" autoComplete="current-password" defaultValue={draft?.old} error={errs.old} onValue={(v) => setPw((p) => ({ ...p, old: v }))} />
            <PasswordInput label="Kata sandi baru" name="pass" autoComplete="new-password" defaultValue={draft?.pass} error={errs.pass ?? hint} onValue={(v) => setPw((p) => ({ ...p, pass: v }))} />
            <PasswordInput label="Ulangi kata sandi baru" name="confirm" description="Harus sama dengan kata sandi baru." autoComplete="new-password" defaultValue={draft?.confirm} error={errs.confirm} onValue={(v) => setPw((p) => ({ ...p, confirm: v }))} />
          </FormLayout>
          {errs.form && <Banner status="error" title={errs.form} />}
          <div {...stylex.props(st.actions)}>
            <Button variant="secondary" label="Batal" onClick={() => toggle(false)} />
            {/* Aktif hanya bila ketiga isian valid (H25) */}
            <Button type="submit" variant="primary" label="Ganti kata sandi" isDisabled={!pwValid} />
          </div>
        </form>
      </Dialog>
    </Shell>
  )
}

// Peramban dan sistem perangkat ini, cukup untuk mengenali sesi sendiri
function thisBrowser() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const b = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Peramban'
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : ''
  return os ? `${b} di ${os}` : b
}

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section aria-label={title} {...stylex.props(st.card)}>
      <h2 {...stylex.props(st.cardHead)}>{icon}{title}</h2>
      {children}
    </section>
  )
}
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div {...stylex.props(st.row)}>
    <span {...stylex.props(st.rowLabel)}>{label}</span>
    <div {...stylex.props(st.rowBody)}>{children}</div>
  </div>
)
const Value = ({ main, sub }: { main: ReactNode; sub?: string }) => (
  <span {...stylex.props(st.value)}>
    <span {...stylex.props(u.truncate, t.body, fw.title, st.fg)}>{main}</span>
    {sub && <span {...stylex.props(t.caption, st.muted)}>{sub}</span>}
  </span>
)

const st = stylex.create({
  skel: { display: 'inline-flex', overflow: 'hidden', borderRadius: 2147483647 },
  heroText: { display: 'flex', minWidth: 0, flexDirection: 'column', gap: '0.25rem' },
  heroMeta: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', color: c.muted },
  fg: { color: c.fg },
  muted: { color: c.muted },
  subtle: { color: c.subtle },
  mono: { fontFamily: 'var(--font-mono)' },
  grow: { minWidth: 0, flex: 1 },
  locked: { display: 'inline-flex', alignItems: 'center', gap: '0.375rem', color: c.muted },
  perm: { display: 'flex', alignItems: 'center', gap: '0.5rem' },
  noShrink: { flexShrink: 0 },
  okIcon: { color: c.success },
  lgHide: { display: { default: null, [bp.lg]: 'none' } },
  form: { display: 'flex', flexDirection: 'column', gap: '1rem', padding: '1rem' },
  actions: { display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' },
  value: { display: 'flex', minWidth: 0, flex: 1, flexDirection: 'column' },
  page: { display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-4'], maxWidth: 760, width: '100%', marginInline: 'auto' },
  hero: { display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-4'] },
  card: { borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-container'], overflow: 'hidden' },
  cardHead: { display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-2'], margin: 0, paddingBlock: spacingVars['--spacing-3'], paddingInline: spacingVars['--spacing-4'], fontSize: 13, fontWeight: 600 },
  row: {
    display: 'grid', gridTemplateColumns: { default: '180px minmax(0, 1fr)', [mq.phone]: 'minmax(0, 1fr)' }, alignItems: 'center',
    columnGap: spacingVars['--spacing-4'], rowGap: spacingVars['--spacing-1'],
    paddingBlock: spacingVars['--spacing-3'], paddingInline: spacingVars['--spacing-4'],
    borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: colorVars['--color-border'],
  },
  rowLabel: { fontSize: 13, color: colorVars['--color-text-secondary'] },
  rowBody: { display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-3'], minWidth: 0 },
  perms: {
    display: 'grid', gridTemplateColumns: { default: '1fr 1fr', [mq.phone]: '1fr' }, gap: spacingVars['--spacing-2'],
    margin: 0, listStyle: 'none', paddingBlockEnd: spacingVars['--spacing-4'], paddingInlineStart: { default: 212, [mq.phone]: spacingVars['--spacing-4'] }, paddingInlineEnd: spacingVars['--spacing-4'],
  },
})
