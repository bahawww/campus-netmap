// Akun saya (mockup Profil, token B). Desktop: kepala identitas (avatar 64 tinta, nama 32/40, @username + tag peran), kartu Keamanan
// (kata sandi, token agen, sesi + Keluar), Profil (nama, username, izin peran), Tampilan (tema), catatan kaki. Ponsel: judul kecil di
// atas kotak baris (label 13 di atas nilai, chevron di kanan), Tema selebar penuh, lalu tombol Keluar dari perangkat ini.
// Ganti kata sandi: dialog 480 di desktop, halaman penuh dengan tombol kembali di ponsel. Saat tertutup form tetap terpasang tersembunyi
// (tool WebMCP change_password).
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { BottomSheet, Button, Dialog, FormLayout, Heading, IconButton, Notice, SegmentedControl, SegmentedControlItem, Skeleton, initials } from '../ui'
import { AlertTriangle, ArrowLeft, Check, ChevronDown, ChevronRight, ChevronUp, Lock, LogOut, Minus, Monitor, Moon, ShieldCheck, Sun, UserRound, X } from '../icons'
import { useMe } from '../collab'
import { authed } from '../live'
import Shell from '../shell/Shell'
import { usePhone } from '../shell/phone'
import { useTheme, type ThemeMode } from '../theme'
import { toast } from '../toast'
import { AgentTokens } from '../account/AgentTokens'
import { PasswordInput } from '../account/PasswordInput'
import { PERMS, ROLE } from '../account/roles'
import { firstInvalid, PW_MIN, pwErrors } from '../account/validate'
import { webmcpFormProps } from '../webmcp'
import { cn } from '../ui/cn'
import { CAMPUS } from '../labels'

type PwDraft = { old: string; pass: string; confirm: string }
type PwErr = { old?: string; pass?: string; confirm?: string; form?: string }

// Alasan server dipetakan ke field yang relevan; sisanya tampil di bawah form
const errFor = (m: string): PwErr => (m.includes('sekarang') ? { old: m } : m.includes('minimal') ? { pass: m } : { form: m })

export default function Account() {
  const { name, username, role } = useMe()
  const [open, setOpen] = useState(false) // dialog (desktop) / halaman (ponsel) ganti sandi
  const [draft, setDraft] = useState<PwDraft | null>(null) // isian yang dipasang lagi saat gagal; dikosongkan setelah sukses
  const [errs, setErrs] = useState<PwErr>({})
  const [pw, setPw] = useState<PwDraft>({ old: '', pass: '', confirm: '' }) // isian terkini, hanya untuk mengaktifkan tombol
  const pwValid = !firstInvalid(pwErrors(pw), ['old', 'pass', 'confirm'])
  const [failCount, setFailCount] = useState(0)
  const [sending, setSending] = useState(false) // request sandi masih jalan: pemicu diberi garis putus
  const formRef = useRef<HTMLFormElement>(null)
  const [formKey, setFormKey] = useState(0) // kunci baru = isian bersih
  const gantiRef = useRef<HTMLDivElement>(null)
  const toggle = (next: boolean) => {
    setOpen(next)
    if (!next) { setPw({ old: '', pass: '', confirm: '' }); setErrs({}); setDraft(null); setFormKey((k) => k + 1) }
  }
  // Buka = fokus ke sandi lama, tutup = fokus kembali ke pemicu
  const focusOld = () => requestAnimationFrame(() => (formRef.current?.elements.namedItem('old') as HTMLInputElement | null)?.focus())
  const openForm = () => { setOpen(true); focusOld() }
  const closeForm = () => { toggle(false); requestAnimationFrame(() => gantiRef.current?.querySelector('button')?.focus()) }

  // Fokus ke sandi lama setelah form dibuka lagi karena gagal
  useEffect(() => {
    if (failCount) requestAnimationFrame(() => (formRef.current?.elements.namedItem('old') as HTMLInputElement | null)?.focus())
  }, [failCount])

  // Hanya tampilkan toast sukses setelah server mengembalikan 200; tombol Ganti tetap nonaktif selama pengiriman
  const fail = (d: PwDraft, message: string) => {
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
      if (r.ok && res.ok) {
        setSending(false)
        setDraft(null)
        toggle(false)
        toast.success('Kata sandi diganti')
        return location.assign('/login') // semua sesi akun ini sudah dicabut server
      }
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
      // Tool WebMCP mengisi form tersembunyi: buka dialog dengan isian yang sama supaya galatnya terlihat
      setPw(d)
      setDraft(d)
      setFormKey((k) => k + 1)
      setOpen(true)
      return void requestAnimationFrame(focus)
    }
    start(d)
  }

  function start(d: PwDraft) {
    if (sending) return
    setErrs({})
    setSending(true)
    void send(d)
  }

  const phone = usePhone()
  const allowed = PERMS.filter((p) => !!role && p.roles.includes(role)).length
  const [permsOpen, setPermsOpen] = useState(false)
  const [tokensOpen, setTokensOpen] = useState(false) // ponsel: lembar Token akses agen
  const theme = useTheme((s) => s.mode)
  const setTheme = useTheme((s) => s.setMode)
  const hint = pw.pass && pw.pass.length < PW_MIN ? `Minimal ${PW_MIN} karakter. Sekarang ${pw.pass.length} karakter.` : undefined
  const browser = thisBrowser()
  const other = role === 'admin' ? ' lain' : '' // admin menghubungi admin lain; peran lain menghubungi admin
  const roleValue = role ? `${ROLE[role].label}, ${allowed} dari ${PERMS.length} izin` : '…'

  // Form ganti sandi: satu isi untuk tiga wadah (tersembunyi, dialog, halaman ponsel). Kaki berbeda per wadah.
  const pwForm = (foot: ReactNode, body = 'flex flex-col gap-5') => (
    <form key={formKey} ref={formRef} onSubmit={changePassword} className="flex min-h-0 flex-col" {...webmcpFormProps({ name: 'change_password', description: "Change the current user's password." })}>
      <div className={body}>
        <WarnCallout>Setelah diganti, semua sesi akun ini keluar, termasuk perangkat ini. Kamu masuk lagi dengan kata sandi baru.</WarnCallout>
        <FormLayout className="gap-5">
          <PasswordInput size="md" label="Kata sandi sekarang" name="old" autoComplete="current-password" defaultValue={draft?.old} error={errs.old} onValue={(v) => setPw((p) => ({ ...p, old: v }))} />
          <PasswordInput size="md" label="Kata sandi baru" name="pass" autoComplete="new-password" defaultValue={draft?.pass} error={errs.pass ?? hint} onValue={(v) => setPw((p) => ({ ...p, pass: v }))} />
          <PasswordInput size="md" label="Ulangi kata sandi baru" name="confirm" placeholder="Ketik sekali lagi" description="Harus sama dengan kata sandi baru." autoComplete="new-password" defaultValue={draft?.confirm} error={errs.confirm} onValue={(v) => setPw((p) => ({ ...p, confirm: v }))} />
        </FormLayout>
        {errs.form && <Notice status="error" title={errs.form} />}
      </div>
      {foot}
    </form>
  )
  // Aktif hanya bila ketiga isian valid (H25) dan tidak sedang mengirim; ponsel: tombol besar 48 selebar penuh
  const submit = <Button type="submit" size={phone ? 'lg' : 'md'} variant="primary" label="Ganti kata sandi" width={phone ? '100%' : undefined} isLoading={sending} isDisabled={!pwValid || sending} />
  const pwPanel = !open
    ? <div hidden>{pwForm(submit)}</div>
    : phone
      ? (
        <BottomSheet label="Ganti kata sandi" isOpen onOpenChange={(v) => { if (!v && !sending) closeForm() }} height="90svh">
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-1 border-b border-line pb-3">
              <IconButton size="md" variant="ghost" label="Kembali" isDisabled={sending} icon={<ArrowLeft aria-hidden="true" size={20} className="shrink-0" />} onClick={closeForm} />
              <h2 className="m-0 text-body font-emphasis text-fg">Ganti kata sandi</h2>
            </div>
            {pwForm(<div className="pt-2">{submit}</div>)}
          </div>
        </BottomSheet>
      )
      : (
        <Dialog label="Ganti kata sandi" isOpen onOpenChange={(v) => { if (!v && !sending) closeForm() }}>
          <div className="flex items-start gap-4 px-6 pt-6">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 className="m-0 text-heading font-emphasis text-fg">Ganti kata sandi</h2>
              <p className="m-0 text-caption text-fg-muted">Akun <span className="tabular-nums slashed-zero">@{username}</span></p>
            </div>
            <IconButton size="sm" variant="ghost" label="Tutup" isDisabled={sending} icon={<X aria-hidden="true" size={16} className="shrink-0" />} onClick={closeForm} />
          </div>
          {pwForm(
            <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
              <Button size="md" variant="secondary" label="Batal" isDisabled={sending} onClick={closeForm} />
              {submit}
            </div>,
            'flex flex-col gap-5 p-6',
          )}
        </Dialog>
      )

  const logout = <Button href="/logout" size={phone ? 'lg' : 'sm'} variant="secondary" label={phone ? 'Keluar dari perangkat ini' : 'Keluar'} width={phone ? '100%' : undefined} icon={<LogOut aria-hidden="true" size={phone ? 16 : 14} className="shrink-0" />} />
  const lock = <Lock aria-hidden="true" size={phone ? 16 : 14} className="shrink-0" />
  const perms = permsOpen && (
    <ul id="izin-peran" className={cn('m-0 grid list-none p-0', phone ? 'grid-cols-1 gap-2 px-4 pb-4' : 'grid-cols-2 gap-x-6 gap-y-2 pb-1')}>
      {PERMS.map((p) => {
        const ok = !!role && p.roles.includes(role)
        return (
          <li key={p.label} className={cn('flex items-start gap-2 text-caption', ok ? 'text-fg' : 'text-fg-muted')}>
            {/* Kotak setinggi satu baris teks (20 px) supaya ikon sejajar baris pertama label yang membungkus */}
            <span className="flex h-5 shrink-0 items-center">{ok ? <Check aria-hidden="true" size={16} className="shrink-0 text-status-ok" /> : <Minus aria-hidden="true" size={16} className="shrink-0" />}</span>
            {p.label}
            <span className="sr-only">{ok ? '(diizinkan)' : '(tidak diizinkan)'}</span>
          </li>
        )
      })}
    </ul>
  )
  const permsToggle = { 'aria-expanded': permsOpen, 'aria-controls': 'izin-peran', onClick: () => setPermsOpen((v) => !v) }

  const ready = !!username
  const head = (
    <div className={cn('flex items-center', phone ? 'gap-3 pt-1' : 'mb-4 gap-4')}>
      {ready ? <ProfileAvatar name={name} phone={phone} /> : <div className="inline-flex shrink-0 overflow-hidden rounded-pill"><Skeleton width={phone ? 56 : 64} height={phone ? 56 : 64} radius={0} /></div>}
      <div className="flex min-w-0 flex-col gap-1">
        <div className="relative flex min-h-8 items-center">
          {phone
            ? <h1 className={cn('m-0 text-heading font-emphasis wrap-anywhere text-fg', !ready && 'opacity-0')}>{ready ? (name || 'Akun saya') : 'Akun saya'}</h1>
            : <Heading level={1} size="page" className={cn('wrap-anywhere', !ready && 'opacity-0')}>{ready ? (name || 'Akun saya') : 'Akun saya'}</Heading>}
          {!ready && (
            <div className="absolute inset-y-0 left-0 flex items-center">
              <Skeleton width={136} height={24} radius={1} />
            </div>
          )}
        </div>
        <div className="flex min-h-5 flex-wrap items-center gap-2 text-caption text-fg-muted">
          {ready ? (
            <>
              <span className="min-w-0 tabular-nums slashed-zero wrap-anywhere">@{username}</span>
              {role && <span className="inline-flex h-5 shrink-0 items-center rounded-badge bg-surface-subtle px-2 text-caption font-emphasis text-fg">{ROLE[role].label}</span>}
              {!phone && <span>{CAMPUS.short}</span>}
            </>
          ) : (
            <>
              <Skeleton width={80} height={12} radius={1} index={1} />
              <div className="inline-flex overflow-hidden rounded-badge"><Skeleton width={52} height={20} radius={0} index={1} /></div>
              {!phone && <Skeleton width={44} height={12} radius={1} index={1} />}
            </>
          )}
        </div>
      </div>
    </div>
  )

  if (phone) {
    return (
      <Shell crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Akun saya' }]}>
        <div className="flex flex-col gap-6 pb-6">
          {head}
          <Group title="Keamanan">
            <div ref={gantiRef} data-pending={sending ? 'pending' : undefined}>
              <PhoneRow label="Kata sandi" value="Terpasang" onClick={openForm} end={<ChevronRight aria-hidden="true" size={16} className="shrink-0" />} aria-haspopup="dialog" />
            </div>
            <AgentTokens viewer={role === 'viewer'} createWidth="100%">
              {(t) => (
                <>
                  <PhoneRow
                    label="Token akses agen"
                    value={t.loading ? (
                      <span role="status" aria-label="Memuat token" className="flex h-5 items-center">
                        <span aria-hidden="true" className="block h-3 w-36 rounded-inset bg-skeleton animate-skeleton motion-reduce:animate-none motion-reduce:opacity-25" />
                        <span className="sr-only">Memuat token…</span>
                      </span>
                    ) : t.value}
                    onClick={() => setTokensOpen(true)}
                    end={<ChevronRight aria-hidden="true" size={16} className="shrink-0" />}
                    aria-haspopup="dialog"
                  />
                  <BottomSheet label="Token akses agen" isOpen={tokensOpen} onOpenChange={setTokensOpen} height="auto">
                    <div className="flex flex-col gap-4">
                      <div className="flex flex-col">
                        <p className="m-0 text-body font-emphasis text-fg">Token akses agen</p>
                        <p className="m-0 text-caption text-fg-muted">{t.desc}</p>
                      </div>
                      {t.list}
                      {t.create}
                    </div>
                  </BottomSheet>
                </>
              )}
            </AgentTokens>
            <PhoneRow label="Sesi" value={`Perangkat ini, ${browser}`} />
          </Group>
          <Group title="Profil">
            <PhoneRow label="Nama tampil" value={ready ? <span className="wrap-anywhere">{name}</span> : <div className="flex h-5 items-center"><Skeleton width={96} height={16} radius={1} /></div>} />
            <PhoneRow label="Username" value={ready ? <span className="tabular-nums slashed-zero">@{username}</span> : <div className="flex h-5 items-center"><Skeleton width={104} height={16} radius={1} index={1} /></div>} end={<><span className="sr-only">Tidak bisa diubah</span>{lock}</>} />
            <div>
              {role ? (
                <PhoneRow label="Peran dan izin" value={roleValue} {...permsToggle} end={permsOpen ? <ChevronUp aria-hidden="true" size={16} className="shrink-0" /> : <ChevronDown aria-hidden="true" size={16} className="shrink-0" />} />
              ) : (
                <PhoneRow label="Peran dan izin" value={<div className="flex h-5 items-center"><Skeleton width={136} height={16} radius={1} index={2} /></div>} end={<ChevronDown aria-hidden="true" size={16} className="shrink-0" />} />
              )}
              {perms}
            </div>
          </Group>
          <section aria-labelledby="akun-tema" className="flex flex-col gap-2">
            <h2 id="akun-tema" className="m-0 text-caption font-emphasis text-fg-muted">Tema</h2>
            <SegmentedControl size="md" label="Tema" layout="fill" value={theme} onChange={(v) => setTheme(v as ThemeMode)}>
              <SegmentedControlItem value="light" label="Terang" icon={<Sun aria-hidden="true" size={16} className="shrink-0" />} />
              <SegmentedControlItem value="dark" label="Gelap" icon={<Moon aria-hidden="true" size={16} className="shrink-0" />} />
              <SegmentedControlItem value="system" label="Sistem" icon={<Monitor aria-hidden="true" size={16} className="shrink-0" />} />
            </SegmentedControl>
          </section>
          {logout}
          <p className="m-0 text-center text-caption text-fg-muted">Ganti peran atau hapus akun lewat admin{other}.</p>
        </div>
        {pwPanel}
      </Shell>
    )
  }

  return (
    <Shell crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Akun saya' }]}>
      {/* Kolom 760 di tengah: kepala identitas, tiga kartu berjarak 16, catatan kaki 24 di bawahnya */}
      <div className="mx-auto flex w-full max-w-190 flex-col gap-4">
        {head}

        <Card title="Keamanan" icon={<ShieldCheck aria-hidden="true" size={18} className="shrink-0" />}>
          <Row
            label="Kata sandi"
            value="Terpasang"
            desc="Mengganti kata sandi membuat semua sesi keluar."
            action={(
              <div ref={gantiRef} data-pending={sending ? 'pending' : undefined}>
                <Button size="sm" variant="secondary" label="Ganti" aria-haspopup="dialog" isDisabled={sending} isLoading={sending} onClick={openForm} />
              </div>
            )}
          />
          <AgentTokens viewer={role === 'viewer'}>
            {(t) => (
              <Row
                label="Token akses agen"
                value={t.loading ? (
                  <div role="status" aria-label="Memuat token" className="flex h-5 items-center">
                    <Skeleton width={144} height={16} radius={1} />
                    <span className="sr-only">Memuat token…</span>
                  </div>
                ) : t.value}
                desc={t.desc}
                action={t.create}
              >
                {t.list}
              </Row>
            )}
          </AgentTokens>
          <Row label="Sesi" value="Perangkat ini" desc={browser} action={logout} />
        </Card>

        <Card title="Profil" icon={<UserRound aria-hidden="true" size={18} className="shrink-0" />}>
          <Row label="Nama tampil" value={ready ? <span className="wrap-anywhere">{name}</span> : <div className="flex h-5 items-center"><Skeleton width={96} height={16} radius={1} /></div>} />
          <Row
            label="Username"
            value={ready ? <span className="tabular-nums slashed-zero">@{username}</span> : <div className="flex h-5 items-center"><Skeleton width={104} height={16} radius={1} index={1} /></div>}
            action={<span className="inline-flex items-center gap-2 text-caption text-fg-muted">{lock}Tidak bisa diubah</span>}
          />
          <Row
            label="Peran dan izin"
            value={role ? roleValue : <div className="flex h-5 items-center"><Skeleton width={136} height={16} radius={1} index={2} /></div>}
            desc={`Diubah oleh admin${other} di halaman Akses.`}
            action={<Button size="sm" variant="secondary" label={permsOpen ? 'Sembunyikan' : 'Lihat izin'} endContent={permsOpen ? <ChevronUp aria-hidden="true" size={14} className="shrink-0" /> : <ChevronDown aria-hidden="true" size={14} className="shrink-0" />} {...permsToggle} />}
          >
            {perms}
          </Row>
        </Card>

        <Card title="Tampilan" icon={<Monitor aria-hidden="true" size={18} className="shrink-0" />}>
          <Row
            label="Tema"
            value={(
              <SegmentedControl size="md" label="Tema" value={theme} onChange={(v) => setTheme(v as ThemeMode)}>
                <SegmentedControlItem value="light" label="Terang" icon={<Sun aria-hidden="true" size={16} className="shrink-0" />} />
                <SegmentedControlItem value="dark" label="Gelap" icon={<Moon aria-hidden="true" size={16} className="shrink-0" />} />
                <SegmentedControlItem value="system" label="Ikuti sistem" icon={<Monitor aria-hidden="true" size={16} className="shrink-0" />} />
              </SegmentedControl>
            )}
          />
        </Card>

        <p className="m-0 mt-2 text-center text-caption text-fg-muted">Untuk ganti peran atau hapus akun, hubungi admin{other}.</p>
      </div>
      {pwPanel}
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

// Avatar identitas: lingkaran tinta 64 (ponsel 56) dengan inisial on-ink 20/28 (mockup Profil .av64)
function ProfileAvatar({ name, phone }: { name: string; phone: boolean }) {
  return (
    <div role="img" aria-label={name} className={cn('flex shrink-0 items-center justify-center rounded-full bg-action text-heading font-emphasis text-on-action', phone ? 'size-14' : 'size-16')}>
      <span aria-hidden="true" className="select-none">{initials(name)}</span>
    </div>
  )
}

// Peringatan dalam form: isian warn-tint radius 12, ikon segitiga 16 warna peringatan, teks 14/20 (mockup dialog Ganti kata sandi)
function WarnCallout({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="flex items-start gap-3 rounded-panel bg-status-warn-surface px-4 py-3 text-body text-fg">
      <span aria-hidden="true" className="flex h-5 shrink-0 items-center"><AlertTriangle className="size-4 shrink-0 text-status-warn" /></span>
      <p className="m-0 min-w-0 flex-1">{children}</p>
    </div>
  )
}

// Kartu desktop: kepala ikon 18 abu + judul 14/500 (padding 16/24, garis bawah), lalu baris bergaris
function Card({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  const id = `akun-${title.toLowerCase()}`
  return (
    <section aria-labelledby={id} className="overflow-hidden rounded-card border border-line bg-surface">
      <h2 id={id} className="m-0 flex items-center gap-2 border-b border-line px-6 py-4 text-body font-emphasis text-fg">
        <span className="inline-flex text-fg-muted">{icon}</span>
        {title}
      </h2>
      <div>{children}</div>
    </section>
  )
}

// Baris kartu desktop: label 168 abu, nilai 14/500 + keterangan 13 abu, satu aksi di kanan, semua di tengah tegak; tinggi min 64.
// children = isi tambahan (daftar token, izin peran) di bawah, menjorok ke kolom nilai (168 + 16).
function Row({ label, value, desc, action, children }: { label: string; value: ReactNode; desc?: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <div className="border-t border-line px-6 py-3 first:border-t-0">
      <div className="flex min-h-10 items-center gap-4">
        <span className="w-42 shrink-0 text-body text-fg-muted">{label}</span>
        <div className="flex min-w-0 grow flex-col">
          <div className="min-w-0 text-body font-emphasis text-fg">{value}</div>
          {desc && <span className="text-caption text-fg-muted">{desc}</span>}
        </div>
        {action && <div className="flex shrink-0 items-center">{action}</div>}
      </div>
      {children && <div className="mt-3 ps-46">{children}</div>}
    </div>
  )
}

// Kelompok ponsel: judul 12/500 abu di atas kotak radius 16 bergaris; baris dipisah garis
function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = `akun-${title.toLowerCase()}`
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="m-0 text-caption font-emphasis text-fg-muted">{title}</h2>
      <div className="overflow-hidden rounded-card border border-line bg-surface divide-y divide-line">{children}</div>
    </section>
  )
}

// Baris ponsel: label 13 abu di atas nilai 14/500, ikon kanan abu; dengan onClick seluruh baris jadi tombol (tinggi min 64)
function PhoneRow({ label, value, end, onClick, ...aria }: { label: string; value: ReactNode; end?: ReactNode; onClick?: () => void; 'aria-expanded'?: boolean; 'aria-controls'?: string; 'aria-haspopup'?: 'dialog' }) {
  const cls = 'flex min-h-16 w-full items-center gap-3 px-4 py-3 text-start'
  if (onClick) {
    return (
      <button type="button" onClick={onClick} {...aria} className={cn(cls, 'cursor-pointer bg-transparent hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive')}>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-caption text-fg-muted">{label}</span>
          <span className="min-w-0 text-body font-emphasis text-fg">{value}</span>
        </span>
        {end && <span className="flex shrink-0 items-center text-fg-subtle">{end}</span>}
      </button>
    )
  }
  return (
    <div className={cls}>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-caption text-fg-muted">{label}</span>
        <div className="min-w-0 text-body font-emphasis text-fg">{value}</div>
      </div>
      {end && <span className="flex shrink-0 items-center text-fg-subtle">{end}</span>}
    </div>
  )
}
