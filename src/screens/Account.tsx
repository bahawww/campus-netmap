// Akun saya (gaya Settings: kelompok kartu berbaris): profil, izin peran, ganti kata sandi (WebMCP change_password), dan keluar. Keluar juga ada di menu avatar topbar.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Check, ChevronRight, Lock, LogOut, Minus, Monitor, Moon, Sun } from '../icons'
import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { FormLayout } from '@astryxdesign/core/FormLayout'
import { useMe } from '../collab'
import { authed } from '../live'
import Shell from '../shell/Shell'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { PageHeader } from '../components/PageHeader'
import { Notice } from '../components/Notice'
import { usePhone } from '../shell/phone'
import { useTheme, type ThemeMode } from '../theme'
import { bp, c, mq, r } from '../styles/app.stylex'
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
      <div {...stylex.props(st.page)}>
        <PageHeader title="Akun saya" subtitle="Profil, keamanan, dan tampilan akun Anda." />

        <div {...stylex.props(st.groups)}>
          <section aria-label="Identitas" {...stylex.props(st.card, st.hero)}>
            {username ? <Avatar name={name} seed={username} size="lg" /> : <span {...stylex.props(st.skel)}><Skeleton width={64} height={64} radius={0} /></span>}
            <div {...stylex.props(st.heroText)}>
              <span {...stylex.props(st.heroName)}>
                <span {...stylex.props(t.title, fw.title, st.fg, st.wrap)}>{name}</span>
                {role && <Badge variant="neutral" label={ROLE[role].label} />}
              </span>
              <span {...stylex.props(t.caption, st.muted, st.mono)}>@{username || '…'}</span>
            </div>
          </section>

          <Section title="Keamanan">
            <Row label="Kata sandi" desc="Terpasang. Menggantinya mengeluarkan semua sesi.">
              <span ref={gantiRef} data-pending={sending ? 'pending' : undefined}>
                <Button size="sm" variant="secondary" label={open ? 'Tutup' : 'Ganti'} xstyle={st.hit} aria-expanded={open} aria-controls="ganti-sandi" onClick={() => (open ? closeForm() : openForm())} />
              </span>
            </Row>
            {/* Selalu terpasang (tool WebMCP change_password); tersembunyi sampai dibuka */}
            <div
              id="ganti-sandi"
              role="group"
              aria-label="Ganti kata sandi"
              hidden={!open}
              onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); closeForm() } }}
              {...stylex.props(st.pwPanel)}
            >
              <form key={formKey} ref={formRef} onSubmit={changePassword} {...stylex.props(st.form)} {...webmcpFormProps({ name: 'change_password', description: "Change the current user's password." })}>
                <p {...stylex.props(t.caption, st.muted)}>Setelah diganti, semua sesi akun ini keluar, termasuk {phone ? 'ponsel' : 'perangkat'} ini. Anda masuk lagi dengan kata sandi baru.</p>
                <FormLayout>
                  <PasswordInput size="md" label="Kata sandi sekarang" name="old" autoComplete="current-password" defaultValue={draft?.old} error={errs.old} onValue={(v) => setPw((p) => ({ ...p, old: v }))} />
                  <PasswordInput size="md" label="Kata sandi baru" name="pass" autoComplete="new-password" defaultValue={draft?.pass} error={errs.pass ?? hint} onValue={(v) => setPw((p) => ({ ...p, pass: v }))} />
                  <PasswordInput size="md" label="Ulangi kata sandi baru" name="confirm" description="Harus sama dengan kata sandi baru." autoComplete="new-password" defaultValue={draft?.confirm} error={errs.confirm} onValue={(v) => setPw((p) => ({ ...p, confirm: v }))} />
                </FormLayout>
                {errs.form && <Notice status="error" title={errs.form} />}
                <div {...stylex.props(st.actions)}>
                  {/* Aktif hanya bila ketiga isian valid (H25) */}
                  <Button type="submit" size="md" variant="primary" label="Ganti kata sandi" xstyle={st.primary} isDisabled={!pwValid} />
                  <Button size="md" variant="ghost" label="Batal" xstyle={st.hit} onClick={closeForm} />
                </div>
              </form>
            </div>
            <Row block><AgentTokens viewer={role === 'viewer'} /></Row>
            <Row label="Sesi" desc="Perangkat ini">
              <span {...stylex.props(t.body, st.muted)}>{thisBrowser()}</span>
            </Row>
          </Section>

          <Section title="Profil">
            <Row label="Nama tampil"><span {...stylex.props(t.body, st.muted, st.wrap, st.end)}>{name}</span></Row>
            <Row label="Username" desc="Tidak bisa diubah.">
              <span {...stylex.props(st.locked, t.body)}><Lock aria-hidden="true" size={16} {...stylex.props(st.noShrink)} /><span {...stylex.props(st.mono)}>@{username || '…'}</span></span>
            </Row>
            <Row label="Peran dan izin" desc={role ? `${ROLE[role].label}, ${allowed} dari ${PERMS.length} izin. Diubah oleh admin di halaman Akses.` : 'Diubah oleh admin di halaman Akses.'}>
              <Button size="sm" variant="secondary" xstyle={st.hit} label={permsOpen ? 'Sembunyikan' : 'Lihat izin'} aria-expanded={permsOpen} onClick={() => setPermsOpen((v) => !v)} />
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
            {role === 'admin' && (
              <a href="/akses" onClick={onLinkClick} {...stylex.props(st.row, st.link)}>
                <span {...stylex.props(st.labelCol)}>
                  <span {...stylex.props(t.body, st.fg)}>Kelola pengguna dan peran</span>
                  <span {...stylex.props(t.caption, st.muted)}>Tambah akun, ubah peran, dan lihat log aktivitas.</span>
                </span>
                <ChevronRight aria-hidden="true" size={20} {...stylex.props(st.noShrink, st.muted)} />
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

          <section aria-label="Keluar" {...stylex.props(st.card)}>
            <a href="/logout" {...stylex.props(st.row, st.link, st.danger)}>
              <span {...stylex.props(t.body, fw.title)}>Keluar dari perangkat ini</span>
              <LogOut aria-hidden="true" size={16} {...stylex.props(st.noShrink)} />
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
    <section aria-label={title} {...stylex.props(st.section)}>
      <h2 {...stylex.props(st.sectionHead, t.caption, fw.title)}>{title}</h2>
      <div {...stylex.props(st.card)}>{children}</div>
    </section>
  )
}
// Label (dan keterangan) di kiri, nilai atau kontrol di kanan; di ponsel kontrol turun ke bawah label. block = isi selebar baris.
function Row({ label, desc, block, children }: { label?: string; desc?: string; block?: boolean; children: ReactNode }) {
  return (
    <div {...stylex.props(st.row, block && st.rowBlock)}>
      {label && (
        <span {...stylex.props(st.labelCol)}>
          <span {...stylex.props(t.body, st.fg)}>{label}</span>
          {desc && <span {...stylex.props(t.caption, st.muted)}>{desc}</span>}
        </span>
      )}
      <div {...stylex.props(st.rowBody, block && st.blockBody)}>{children}</div>
    </div>
  )
}

const st = stylex.create({
  hit: { minHeight: { default: null, [bp.coarse]: '2.75rem' } },
  primary: { minHeight: { default: null, [mq.phone]: '3rem' } },
  skel: { display: 'inline-flex', overflow: 'hidden', borderRadius: r.pill },
  // Header-isi 16 ponsel, 24 desktop (ritme halaman)
  page: { display: 'flex', flexDirection: 'column', gap: { default: '1rem', [bp.sm]: '1.5rem' }, width: '100%' },
  // Ponsel: kontrol Astryx setinggi 44px walau pointer tidak terdeteksi kasar (target sentuh WCAG 2.5.5)

  groups: { display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: 720, width: '100%' },
  hero: { display: 'flex', alignItems: 'center', gap: '1rem', padding: '1rem' },
  heroText: { display: 'flex', minWidth: 0, flexDirection: 'column', gap: '0.25rem' },
  heroName: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: '0.5rem', rowGap: '0.25rem' },
  fg: { color: c.fg },
  muted: { color: c.muted },
  subtle: { color: c.subtle },
  danger: { color: c.error },
  wrap: { minWidth: 0, overflowWrap: 'anywhere' },
  end: { textAlign: 'end' },
  mono: { fontFamily: 'var(--font-mono)' },
  grow: { minWidth: 0, flex: 1 },
  locked: { display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: c.muted },
  perm: { display: 'flex', alignItems: 'center', gap: '0.5rem' },
  noShrink: { flexShrink: 0 },
  okIcon: { color: c.success },
  form: { display: 'flex', maxWidth: '28rem', flexDirection: 'column', gap: '1rem' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }, // jarak antar tombol >= 8
  // Tanpa display: atribut hidden harus tetap menyembunyikannya
  pwPanel: { paddingBlock: '1rem', paddingInlineEnd: '1rem', borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: c.hairline },
  section: { display: 'flex', flexDirection: 'column', gap: '0.5rem' },
  sectionHead: { margin: 0, paddingInline: '1rem', color: c.muted },
  // Kartu padat (bukan kaca): permukaan, garis rambut, bayangan lembut. Garis antarbaris menjorok 16px dari kiri.
  card: {
    overflow: 'hidden',
    borderRadius: r.card,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: c.hairline,
    backgroundColor: colorVars['--color-background-surface'], // putih di terang, permukaan terangkat di gelap
    paddingInlineStart: '1rem',
  },
  row: {
    display: 'flex',
    flexWrap: { default: 'nowrap', [mq.phone]: 'wrap' },
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '1rem',
    rowGap: '0.5rem',
    minHeight: { default: '3rem', [mq.phone]: '3.5rem' },
    paddingBlock: '0.75rem',
    paddingInlineEnd: '1rem',
    borderTopWidth: { default: 1, ':first-child': 0 },
    borderTopStyle: 'solid',
    borderTopColor: c.hairline,
  },
  rowBlock: { alignItems: 'flex-start' },
  blockBody: { display: 'block', flex: '1 1 100%' },
  labelCol: { display: 'flex', minWidth: 0, flex: '1 1 12rem', flexDirection: 'column', gap: '0.25rem' },
  rowBody: { display: 'flex', flexShrink: 0, maxWidth: '100%', alignItems: 'center', justifyContent: 'flex-end', gap: '0.75rem', minWidth: 0 },
  link: {
    color: c.fg,
    textDecorationLine: 'none',
    cursor: 'pointer',
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface2 } },
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineOffset: { default: null, ':focus-visible': -2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  perms: {
    display: 'grid', gridTemplateColumns: { default: '1fr 1fr', [mq.phone]: '1fr' }, gap: '0.5rem',
    margin: 0, listStyle: 'none', paddingBlock: '0.75rem', paddingInlineEnd: '1rem',
    borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: c.hairline,
  },
})
