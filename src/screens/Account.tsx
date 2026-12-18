// Akun saya (gaya Settings: kelompok kartu berbaris): profil, izin peran, ganti kata sandi (WebMCP change_password), dan keluar. Keluar juga ada di menu avatar topbar.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Badge, Button, FormLayout, SegmentedControl, SegmentedControlItem, Skeleton } from '../ui'
import { Check, ChevronRight, Lock, LogOut, Minus, Monitor, Moon, Sun } from '../icons'
import { useMe } from '../collab'
import { authed } from '../live'
import Shell from '../shell/Shell'
import { PageHeader } from '../components/PageHeader'
import { Notice } from '../components/Notice'
import { usePhone } from '../shell/phone'
import { useTheme, type ThemeMode } from '../theme'
import { toast, useToastStore } from '../toast'
import { AgentTokens } from '../account/AgentTokens'
import { Avatar } from '../account/Avatar'
import { PasswordInput } from '../account/PasswordInput'
import { PERMS, ROLE } from '../account/roles'
import { firstInvalid, PW_MIN, pwErrors } from '../account/validate'
import { webmcpFormProps } from '../webmcp'
import { onLinkClick } from '../router'
import { cn } from '../ui/cn'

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
  const gantiRef = useRef<HTMLSpanElement>(null)
  const toggle = (next: boolean) => {
    setOpen(next)
    if (!next) { setPw({ old: '', pass: '', confirm: '' }); setErrs({}); setDraft(null); setFormKey((k) => k + 1) }
  }
  // Form di tempat (bukan dialog): buka = fokus ke sandi lama, tutup = fokus kembali ke tombol yang membukanya
  const focusOld = () => requestAnimationFrame(() => (formRef.current?.elements.namedItem('old') as HTMLInputElement | null)?.focus())
  const openForm = () => { setOpen(true); focusOld() }
  const closeForm = () => { toggle(false); requestAnimationFrame(() => gantiRef.current?.querySelector('button')?.focus()) }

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
      setOpen(true) // tool WebMCP bisa mengisi saat form tertutup: buka supaya galatnya terlihat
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
    <Shell crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Akun saya' }]}>
      <div className="flex flex-col gap-4 w-full sm:gap-6">
        <PageHeader title="Akun saya" subtitle="Profil, keamanan, dan tampilan akun Anda." />

        <div className="flex flex-col gap-6 max-w-180 w-full">
          <section aria-label="Identitas" className="flex items-center gap-4 overflow-hidden rounded-card border border-hairline bg-surface p-4">
            {username ? <Avatar name={name} seed={username} size="lg" /> : <span className="inline-flex overflow-hidden rounded-pill"><Skeleton width={64} height={64} radius={0} /></span>}
            <div className="flex min-w-0 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-title font-title text-fg min-w-0 wrap-anywhere">{name}</span>
                {role && <Badge variant="neutral" label={ROLE[role].label} />}
              </span>
              <span className="text-caption text-muted font-mono">@{username || '…'}</span>
            </div>
          </section>

          <Section title="Keamanan">
            <Row label="Kata sandi" desc="Terpasang. Menggantinya mengeluarkan semua sesi.">
              <span ref={gantiRef} data-pending={sending ? 'pending' : undefined}>
                <Button size="sm" variant="secondary" label={open ? 'Tutup' : 'Ganti'} aria-expanded={open} aria-controls="ganti-sandi" onClick={() => (open ? closeForm() : openForm())} />
              </span>
            </Row>
            {/* Selalu terpasang (tool WebMCP change_password); tersembunyi sampai dibuka */}
            <div
              id="ganti-sandi"
              role="group"
              aria-label="Ganti kata sandi"
              hidden={!open}
              onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); closeForm() } }}
              className="border-t border-hairline py-4 pe-4"
            >
              <form key={formKey} ref={formRef} onSubmit={changePassword} className="flex max-w-112 flex-col gap-4" {...webmcpFormProps({ name: 'change_password', description: "Change the current user's password." })}>
                <p className="text-caption text-muted">Setelah diganti, semua sesi akun ini keluar, termasuk {phone ? 'ponsel' : 'perangkat'} ini. Anda masuk lagi dengan kata sandi baru.</p>
                <FormLayout>
                  <PasswordInput size="md" label="Kata sandi sekarang" name="old" autoComplete="current-password" defaultValue={draft?.old} error={errs.old} onValue={(v) => setPw((p) => ({ ...p, old: v }))} />
                  <PasswordInput size="md" label="Kata sandi baru" name="pass" autoComplete="new-password" defaultValue={draft?.pass} error={errs.pass ?? hint} onValue={(v) => setPw((p) => ({ ...p, pass: v }))} />
                  <PasswordInput size="md" label="Ulangi kata sandi baru" name="confirm" description="Harus sama dengan kata sandi baru." autoComplete="new-password" defaultValue={draft?.confirm} error={errs.confirm} onValue={(v) => setPw((p) => ({ ...p, confirm: v }))} />
                </FormLayout>
                {errs.form && <Notice status="error" title={errs.form} />}
                <div className="flex flex-wrap gap-2">
                  {/* Aktif hanya bila ketiga isian valid (H25) */}
                  <Button type="submit" size="md" variant="primary" label="Ganti kata sandi" className="phone:min-h-12" isDisabled={!pwValid} />
                  <Button size="md" variant="ghost" label="Batal" onClick={closeForm} />
                </div>
              </form>
            </div>
            <Row block><AgentTokens viewer={role === 'viewer'} /></Row>
            <Row label="Sesi" desc="Perangkat ini">
              <span className="text-body text-muted">{thisBrowser()}</span>
            </Row>
          </Section>

          <Section title="Profil">
            <Row label="Nama tampil"><span className="text-body text-muted min-w-0 wrap-anywhere text-end">{name}</span></Row>
            <Row label="Username" desc="Tidak bisa diubah.">
              <span className="inline-flex items-center gap-2 text-muted text-body"><Lock aria-hidden="true" size={16} className="shrink-0" /><span className="font-mono">@{username || '…'}</span></span>
            </Row>
            <Row label="Peran dan izin" desc={role ? `${ROLE[role].label}, ${allowed} dari ${PERMS.length} izin. Diubah oleh admin di halaman Akses.` : 'Diubah oleh admin di halaman Akses.'}>
              <Button size="sm" variant="secondary" label={permsOpen ? 'Sembunyikan' : 'Lihat izin'} aria-expanded={permsOpen} onClick={() => setPermsOpen((v) => !v)} />
            </Row>
            {permsOpen && (
              <ul className="m-0 grid list-none grid-cols-2 gap-2 border-t border-hairline py-3 pe-4 phone:grid-cols-1">
                {PERMS.map((p) => {
                  const ok = !!role && p.roles.includes(role)
                  return (
                    <li key={p.label} className={cn('flex items-center gap-2 text-body', ok ? 'text-fg' : 'text-subtle')}>
                      {ok ? <Check aria-hidden="true" size={16} className="shrink-0 text-status-normal" /> : <Minus aria-hidden="true" size={16} className="shrink-0" />}
                      {p.label}
                      <span className="sr-only">{ok ? '(diizinkan)' : '(tidak diizinkan)'}</span>
                    </li>
                  )
                })}
              </ul>
            )}
            {role === 'admin' && (
              <a href="/akses" onClick={onLinkClick} className={cn(ROW, 'items-center', LINK, 'text-fg')}>
                <span className={LABEL_COL}>
                  <span className="text-body text-fg">Kelola pengguna dan peran</span>
                  <span className="text-caption text-muted">Tambah akun, ubah peran, dan lihat log aktivitas.</span>
                </span>
                <ChevronRight aria-hidden="true" size={20} className="shrink-0 text-muted" />
              </a>
            )}
          </Section>

          <Section title="Tampilan">
            <Row label="Tema" desc={{ system: 'Mengikuti pengaturan perangkat.', light: 'Selalu terang.', dark: 'Selalu gelap.' }[theme]}>
              <SegmentedControl size="sm" label="Tema" value={theme} onChange={(v) => setTheme(v as ThemeMode)}>
                <SegmentedControlItem value="light" label="Terang" icon={<Sun aria-hidden="true" size={16} />} />
                <SegmentedControlItem value="dark" label="Gelap" icon={<Moon aria-hidden="true" size={16} />} />
                <SegmentedControlItem value="system" label="Sistem" icon={<Monitor aria-hidden="true" size={16} />} />
              </SegmentedControl>
            </Row>
          </Section>

          <section aria-label="Keluar" className="overflow-hidden rounded-card border border-hairline bg-surface ps-4">
            <a href="/logout" className={cn(ROW, 'items-center', LINK, 'text-status-down')}>
              <span className="text-body font-title">Keluar dari perangkat ini</span>
              <LogOut aria-hidden="true" size={16} className="shrink-0" />
            </a>
          </section>
        </div>
      </div>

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

// Kelompok setelan bergaya Settings: judul kecil di luar kartu, baris dipisah garis rambut yang menjorok dari kiri
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="m-0 px-4 text-muted text-caption font-title">{title}</h2>
      <div className="overflow-hidden rounded-card border border-hairline bg-surface ps-4">{children}</div>
    </section>
  )
}
// Label (dan keterangan) di kiri, nilai atau kontrol di kanan; di ponsel kontrol turun ke bawah label. block = isi selebar baris.
function Row({ label, desc, block, children }: { label?: string; desc?: string; block?: boolean; children: ReactNode }) {
  return (
    <div className={cn(ROW, block ? 'items-start' : 'items-center')}>
      {label && (
        <span className={LABEL_COL}>
          <span className="text-body text-fg">{label}</span>
          {desc && <span className="text-caption text-muted">{desc}</span>}
        </span>
      )}
      <div className={cn('min-w-0 max-w-full gap-3', block ? 'block grow shrink basis-full' : 'flex shrink-0 items-center justify-end')}>{children}</div>
    </div>
  )
}

// Garis antarbaris menjorok 16px dari kiri (ps-4 di kartu); baris pertama tanpa garis atas
const ROW = 'flex flex-nowrap phone:flex-wrap justify-between gap-x-4 gap-y-2 min-h-12 phone:min-h-14 py-3 pe-4 border-t first:border-t-0 border-hairline'
const LABEL_COL = 'flex min-w-0 grow shrink basis-48 flex-col gap-1'
const LINK = 'no-underline cursor-pointer hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cta'
