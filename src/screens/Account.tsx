// Akun saya (mockup Profil, token B): kepala identitas, kartu Keamanan (kata sandi, token agen, sesi + Keluar), Profil (nama, username, izin peran), Tampilan (tema).
// Ganti kata sandi = form di tempat yang selalu terpasang (tool WebMCP change_password). Keluar juga ada di menu avatar topbar.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Badge, Button, FormLayout, SegmentedControl, SegmentedControlItem, Skeleton } from '../ui'
import { Check, ChevronDown, ChevronRight, ChevronUp, Lock, LogOut, Minus, Monitor, Moon, ShieldCheck, Sun, UserRound } from '../icons'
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
  const browser = thisBrowser()

  return (
    <Shell crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Akun saya' }]}>
      <div className="mx-auto flex w-full max-w-190 flex-col gap-4">
        {/* Kepala halaman = identitas: avatar, nama tampil (h1), username dan peran */}
        <div className="flex items-center gap-4 pb-4 phone:pb-2">
          {username ? <Avatar name={name} seed={username} size="lg" /> : <span className="inline-flex overflow-hidden rounded-pill"><Skeleton width={48} height={48} radius={0} /></span>}
          <PageHeader
            className="min-w-0 grow"
            title={name || 'Akun saya'}
            subtitle={(
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="min-w-0 wrap-anywhere">@{username || '…'}</span>
                {role && <Badge variant="neutral" label={ROLE[role].label} />}
              </span>
            )}
          />
        </div>

        <Section title="Keamanan" icon={<ShieldCheck aria-hidden="true" size={16} className="shrink-0 text-muted" />}>
          <Row
            label="Kata sandi"
            value="Terpasang"
            desc="Mengganti kata sandi membuat semua sesi keluar."
            action={(
              <span ref={gantiRef} data-pending={sending ? 'pending' : undefined}>
                {phone
                  ? <Button size="sm" variant="ghost" isIconOnly icon={open ? <ChevronUp aria-hidden="true" /> : <ChevronRight aria-hidden="true" />} label={open ? 'Tutup' : 'Ganti'} aria-expanded={open} aria-controls="ganti-sandi" onClick={() => (open ? closeForm() : openForm())} />
                  : <Button size="sm" variant="secondary" label={open ? 'Tutup' : 'Ganti'} aria-expanded={open} aria-controls="ganti-sandi" onClick={() => (open ? closeForm() : openForm())} />}
              </span>
            )}
          />
          {/* Selalu terpasang (tool WebMCP change_password); tersembunyi sampai dibuka. Desktop: isi menjorok ke kolom nilai. */}
          <div
            id="ganti-sandi"
            role="group"
            aria-label="Ganti kata sandi"
            hidden={!open}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); closeForm() } }}
            className="border-t border-hairline px-6 py-6 wide:ps-56 phone:px-4 phone:py-4"
          >
            <form key={formKey} ref={formRef} onSubmit={changePassword} className="flex max-w-112 flex-col gap-4" {...webmcpFormProps({ name: 'change_password', description: "Change the current user's password." })}>
              <Notice status="warning" title={`Setelah diganti, semua sesi akun ini keluar, termasuk ${phone ? 'ponsel' : 'perangkat'} ini. Anda masuk lagi dengan kata sandi baru.`} />
              <FormLayout>
                <PasswordInput size="md" label="Kata sandi sekarang" name="old" autoComplete="current-password" defaultValue={draft?.old} error={errs.old} onValue={(v) => setPw((p) => ({ ...p, old: v }))} />
                <PasswordInput size="md" label="Kata sandi baru" name="pass" autoComplete="new-password" defaultValue={draft?.pass} error={errs.pass ?? hint} onValue={(v) => setPw((p) => ({ ...p, pass: v }))} />
                <PasswordInput size="md" label="Ulangi kata sandi baru" name="confirm" description="Harus sama dengan kata sandi baru." autoComplete="new-password" defaultValue={draft?.confirm} error={errs.confirm} onValue={(v) => setPw((p) => ({ ...p, confirm: v }))} />
              </FormLayout>
              {errs.form && <Notice status="error" title={errs.form} />}
              {/* Kaki form: Batal lalu aksi utama di kanan; di ponsel dua tombol sama lebar */}
              <div className="flex flex-wrap justify-end gap-2 phone:flex-nowrap phone:nm-fill-kids">
                <Button size="md" variant="secondary" label="Batal" onClick={closeForm} />
                {/* Aktif hanya bila ketiga isian valid (H25) */}
                <Button type="submit" size="md" variant="primary" label="Ganti kata sandi" className="phone:min-h-12" isDisabled={!pwValid} />
              </div>
            </form>
          </div>
          <div className={cn(ROW, 'block')}><AgentTokens viewer={role === 'viewer'} /></div>
          <Row
            label="Sesi"
            value={<>Perangkat ini<span className="wide:hidden"> · {browser}</span></>}
            desc={browser}
            action={<Button href="/logout" size="sm" variant="secondary" label="Keluar" icon={<LogOut aria-hidden="true" />} />}
          />
        </Section>

        <Section title="Profil" icon={<UserRound aria-hidden="true" size={16} className="shrink-0 text-muted" />}>
          <Row label="Nama tampil" value={<span className="wrap-anywhere">{name}</span>} />
          <Row
            label="Username"
            value={`@${username || '…'}`}
            action={(
              <span className="inline-flex items-center gap-2 text-body text-muted">
                <Lock aria-hidden="true" size={16} className="shrink-0" />
                <span className="phone:sr-only">Tidak bisa diubah</span>
              </span>
            )}
          />
          <Row
            label="Peran dan izin"
            value={role ? `${ROLE[role].label}, ${allowed} dari ${PERMS.length} izin` : '…'}
            desc="Diubah oleh admin di halaman Akses."
            action={phone
              ? <Button size="sm" variant="ghost" isIconOnly icon={permsOpen ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />} label={permsOpen ? 'Sembunyikan' : 'Lihat izin'} aria-expanded={permsOpen} aria-controls="izin-peran" onClick={() => setPermsOpen((v) => !v)} />
              : <Button size="sm" variant="secondary" label={permsOpen ? 'Sembunyikan' : 'Lihat izin'} endContent={permsOpen ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />} aria-expanded={permsOpen} aria-controls="izin-peran" onClick={() => setPermsOpen((v) => !v)} />}
          >
            {permsOpen && (
              <ul id="izin-peran" className="m-0 grid list-none grid-cols-2 gap-x-6 gap-y-2 p-0 pt-2 phone:grid-cols-1">
                {PERMS.map((p) => {
                  const ok = !!role && p.roles.includes(role)
                  return (
                    <li key={p.label} className={cn('flex items-start gap-3 text-body font-body', ok ? 'text-fg' : 'text-subtle')}>
                      {/* Kotak setinggi satu baris teks (20 px) supaya ikon sejajar baris pertama label yang membungkus */}
                      <span className="flex h-5 shrink-0 items-center">{ok ? <Check aria-hidden="true" size={16} className="shrink-0 text-status-normal" /> : <Minus aria-hidden="true" size={16} className="shrink-0" />}</span>
                      {p.label}
                      <span className="sr-only">{ok ? '(diizinkan)' : '(tidak diizinkan)'}</span>
                    </li>
                  )
                })}
              </ul>
            )}
          </Row>
          {role === 'admin' && (
            <a href="/akses" onClick={onLinkClick} className={cn(ROW, 'flex items-center gap-4 no-underline', LINK)}>
              <span className="flex min-w-0 grow items-start gap-x-4 gap-y-1 phone:flex-col">
                <span className={LABEL}>Pengguna</span>
                <span className={VALUE_COL}>
                  <span className="text-body font-title text-fg">Kelola pengguna dan peran</span>
                  <span className="text-caption text-muted phone:hidden">Tambah akun, ubah peran, dan lihat log aktivitas.</span>
                </span>
              </span>
              <ChevronRight aria-hidden="true" size={16} className="shrink-0 text-muted" />
            </a>
          )}
        </Section>

        <Section title="Tampilan" icon={<Monitor aria-hidden="true" size={16} className="shrink-0 text-muted" />}>
          <Row
            label="Tema"
            value={(
              <SegmentedControl size="md" label="Tema" layout={phone ? 'fill' : 'hug'} value={theme} onChange={(v) => setTheme(v as ThemeMode)}>
                <SegmentedControlItem value="light" label="Terang" icon={<Sun aria-hidden="true" size={16} />} />
                <SegmentedControlItem value="dark" label="Gelap" icon={<Moon aria-hidden="true" size={16} />} />
                <SegmentedControlItem value="system" label="Ikuti sistem" icon={<Monitor aria-hidden="true" size={16} />} />
              </SegmentedControl>
            )}
          />
        </Section>

        <p className="m-0 py-2 text-center text-caption text-muted">Untuk ganti peran atau hapus akun, hubungi admin.</p>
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

// Kartu berkelompok (mockup Profil): desktop = kartu dengan kepala ikon + judul; ponsel = judul kecil di atas kartu.
function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  const id = `akun-${title.toLowerCase()}`
  return (
    <section aria-labelledby={id} className="flex flex-col wide:overflow-hidden wide:rounded-card wide:border wide:border-hairline wide:bg-surface phone:gap-2 phone:pt-2">
      <h2 id={id} className="m-0 flex items-center gap-3 text-body font-title text-fg wide:border-b wide:border-hairline wide:px-6 wide:py-4 phone:text-caption phone:text-muted">
        <span className="inline-flex phone:hidden">{icon}</span>
        {title}
      </h2>
      <div className="phone:overflow-hidden phone:rounded-card phone:border phone:border-hairline phone:bg-surface">{children}</div>
    </section>
  )
}

// Baris setelan: label di kolom kiri (184 px), nilai + keterangan di tengah, satu aksi di kanan.
// Ponsel: label kecil di atas nilai, keterangan disembunyikan, aksi tetap di kanan. children = isi tambahan di bawah nilai.
function Row({ label, value, desc, action, children }: { label: string; value: ReactNode; desc?: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <div className={cn(ROW, 'flex gap-4', children ? 'items-start' : 'items-center')}>
      <div className="flex min-w-0 grow items-start gap-x-4 gap-y-1 phone:flex-col">
        <span className={LABEL}>{label}</span>
        <div className={VALUE_COL}>
          <div className="min-w-0 text-body font-title text-fg">{value}</div>
          {desc && <span className="text-caption text-muted phone:hidden">{desc}</span>}
          {children}
        </div>
      </div>
      {action && <div className="flex shrink-0 items-center">{action}</div>}
    </div>
  )
}

// Garis antarbaris selebar kartu; baris pertama tanpa garis atas (kepala kartu sudah bergaris bawah)
const ROW = 'min-h-14 border-t border-hairline px-6 py-4 first:border-t-0 phone:px-4 phone:py-3'
const LABEL = 'w-46 shrink-0 text-body text-muted phone:w-auto phone:text-caption'
const VALUE_COL = 'flex min-w-0 grow flex-col gap-1'
const LINK = 'cursor-pointer hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'
