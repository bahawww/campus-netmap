// Akses: tab Pengguna berupa panel terbelah (kiri daftar /api/audit/users, kanan detail pengguna terpilih: akun, izin, aktivitas terbaru, kelola via /api/users;
// seleksi di URL /akses/:username). Tab Peran dan Log aktivitas (/api/audit) tetap selebar halaman: loading/error terpisah, filter URL, ekspor CSV.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Check,
  Download,
  History,
  KeyRound,
  LogIn,
  Minus,
  RotateCcw,
  UserPlus,
  Users,
  Wrench,
} from '../icons'
import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { FormLayout } from '@astryxdesign/core/FormLayout'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Selector } from '@astryxdesign/core/Selector'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Table, type TableColumn } from '@astryxdesign/core/Table'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useMe } from '../collab'
import { authed } from '../live'
import { csvCell } from '../report'
import { navigate, onLinkClick, useQueryState, useRoute, userPath } from '../router'
import { useSplitNav } from '../splitNav'
import { usePhone } from '../shell/phone'
import { ChipRow } from '../components/ChipRow'
import Shell from '../shell/Shell'
import * as stylex from '@stylexjs/stylex'
import { bp, c, mq, r } from '../styles/app.stylex'
import { fw, t, u as ux, withClass } from '../styles/ui'
import { StatusText } from '../components/Panel'
import { ListSkeleton, SplitBand, SplitEmpty, SplitOption, SplitPane } from '../components/SplitPane'
import { ListRow, Meta } from '../components/Row'
import { PageHeader } from '../components/PageHeader'
import { TableSkeleton } from '../components/Skeletons'
import { toast } from '../toast'
import type { Tone } from '../formwork/styles'
import { webmcpFormProps } from '../webmcp'
import { Avatar } from '../account/Avatar'
import { PasswordInput } from '../account/PasswordInput'
import { firstInvalid, newPassError, userErrors, type UserErrs } from '../account/validate'
import { RolePicker } from '../account/RolePicker'
import { PERMS, ROLE, ROLES, usernameFrom, type Role } from '../account/roles'
import { SettingRow } from '../account/SettingRow'
import { relTime, time, dateTime } from '../format'
import { observe, overlay, runOptimistic, usePending } from '../pending'
import { applyUserOp, newUserRow, type UserPatch } from '../account/userOps'
import { EmptyFigure } from '../components/EmptyFigure'
import { DataState } from '../components/DataState'

interface AuditUser {
  id: number
  username: string
  name: string
  role: Role
  disabled: number
  created: number
  last: number | null
}
interface AuditEntry extends Record<string, unknown> {
  seq: number
  t: number
  user: string | null
  action: string
  target: string | null
  detail: string | null
}

type UsersState =
  | { status: 'loading' }
  | { status: 'denied' }
  | { status: 'error' }
  | { status: 'ready'; users: AuditUser[]; failed: number; at: number }

type LogState =
  | { status: 'loading' }
  | { status: 'denied' }
  | { status: 'error' }
  | { status: 'ready'; items: AuditEntry[]; at: number; hasMore: boolean; loadingMore: boolean }

const PAGE_LIMIT = 200

type AccessTab = 'pengguna' | 'peran' | 'log'
const TABS: readonly AccessTab[] = ['pengguna', 'peran', 'log']

const ACTION: Record<string, string> = {
  login: 'Masuk',
  'login.gagal': 'Gagal masuk',
  logout: 'Keluar',
  'sandi.ganti': 'Ganti kata sandi',
  'pengguna.tambah': 'Tambah pengguna',
  'pengguna.peran': 'Ubah peran',
  'pengguna.sandi': 'Reset kata sandi',
  'pengguna.nonaktif': 'Nonaktifkan pengguna',
  'pengguna.aktif': 'Aktifkan pengguna',
  'pengguna.hapus': 'Hapus pengguna',
  'versi.simpan': 'Simpan versi',
  'versi.pulihkan': 'Pulihkan versi',
  backup: 'Buat backup',
  'backup.gagal': 'Backup gagal',
  'alarm.ack': 'Konfirmasi alarm',
  'alarm.catatan': 'Catat alarm',
  'maintenance.buat': 'Jadwalkan pemeliharaan',
  'maintenance.hapus': 'Hapus pemeliharaan',
  'denah.unggah': 'Unggah denah',
  'peta.edit': 'Edit peta',
}

const ACTION_GROUPS = [
  { value: 'semua', label: 'Semua aksi' },
  { value: 'gagal', label: 'Hanya gagal (keamanan & backup)' },
  { value: 'keamanan', label: 'Masuk, keluar, & kata sandi' },
  { value: 'pengguna', label: 'Pengelolaan pengguna' },
  { value: 'peta', label: 'Peta, denah, & versi' },
  { value: 'alarm', label: 'Alarm & pemeliharaan' },
  { value: 'backup', label: 'Backup' },
] as const

// Pilihan filter aksi: kelompok dulu, lalu aksi spesifik (satu daftar untuk Selector)
const ACTION_OPTIONS = [
  { type: 'section' as const, title: 'Kelompok aksi', options: ACTION_GROUPS.map((g) => ({ value: g.value, label: g.label })) },
  { type: 'section' as const, title: 'Aksi spesifik', options: Object.entries(ACTION).map(([code, label]) => ({ value: code, label: `${label} (${code})` })) },
]

function fmtAuditTime(t: number, refDateStr: string) {
  return new Date(t).toDateString() === refDateStr ? time(t) : dateTime(t)
}

function fmtRelative(t: number, now: number) {
  return relTime(t, now)
}

function actionMeta(action: string): { tone: Tone; icon: typeof LogIn; label: string; isFail: boolean } {
  const label = ACTION[action] ?? action
  if (action === 'login.gagal' || action === 'backup.gagal') {
    return { tone: 'error', icon: AlertOctagon, label, isFail: true }
  }
  if (action.startsWith('pengguna.')) {
    return { tone: 'accent', icon: Users, label, isFail: false }
  }
  if (action.startsWith('alarm.')) {
    return { tone: 'warning', icon: AlertTriangle, label, isFail: false }
  }
  if (action.startsWith('maintenance.')) {
    return { tone: 'warning', icon: Wrench, label, isFail: false }
  }
  if (action === 'sandi.ganti') {
    return { tone: 'accent', icon: KeyRound, label, isFail: false }
  }
  if (action === 'login' || action === 'logout') {
    return { tone: 'neutral', icon: LogIn, label, isFail: false } // aksi rutin: tanpa warna, supaya kolom aksi tidak jadi pita hijau
  }
  return { tone: 'neutral', icon: History, label, isFail: false }
}

function matchesActionFilter(action: string, filter: string): boolean {
  if (!filter || filter === 'semua') return true
  if (filter === 'gagal') return action === 'login.gagal' || action === 'backup.gagal'
  if (filter === 'keamanan') return action === 'login' || action === 'login.gagal' || action === 'logout' || action === 'sandi.ganti'
  if (filter === 'pengguna') return action.startsWith('pengguna.')
  if (filter === 'peta') return action.startsWith('peta.') || action.startsWith('denah.') || action.startsWith('versi.')
  if (filter === 'alarm') return action.startsWith('alarm.') || action.startsWith('maintenance.')
  if (filter === 'backup') return action === 'backup' || action === 'backup.gagal'
  return action === filter
}

async function fetchJson<T>(url: string): Promise<{ ok: true; data: T } | { ok: false; denied: boolean }> {
  try {
    const r = authed(await fetch(url))
    if (r.status === 403) return { ok: false, denied: true }
    if (!r.ok) return { ok: false, denied: false }
    return { ok: true, data: (await r.json()) as T }
  } catch {
    return { ok: false, denied: false }
  }
}

// Semua aksi kelola pengguna lewat satu endpoint; validasi (admin terakhir, akun sendiri, panjang sandi, audit) di server.
async function userAction(body: Record<string, FormDataEntryValue>): Promise<{ ok: boolean; message: string }> {
  try {
    const r = authed(await fetch('/api/users', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }))
    return (await r.json()) as { ok: boolean; message: string }
  } catch {
    return { ok: false, message: 'Gagal menghubungi server' }
  }
}

// Aksi optimistic: Idempotency-Key = id op, supaya retry tidak membuat pengguna dua kali
async function postUser(body: Record<string, string>, idemKey: string) {
  return authed(await fetch('/api/users', { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': idemKey }, body: JSON.stringify(body) }))
}

// Tambah pengguna: form tutup dan baris langsung tampil. Sandi hanya dibawa closure kirim, tidak masuk patch store.
function submitAdd(e: FormEvent<HTMLFormElement>, onDone: () => void, refresh: () => void) {
  e.preventDefault()
  const body = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
  const patch: UserPatch = { username: body.username, name: body.name, role: body.role as UserPatch['role'] }
  runOptimistic({
    kind: 'tambah',
    target: 'pengguna',
    patch,
    send: async (k) => { const r = await postUser(body, k); setTimeout(refresh); return r }, // refresh setelah op ditandai terkirim
    landed: (s: { users: { username: string }[] }) => s.users.some((u) => u.username === patch.username),
  })
  onDone()
}

// Form ber-WebMCP: nilai dibaca dari DOM (FormData), jadi agen yang mengisi field langsung tetap terbaca.
function submitUserForm(e: FormEvent<HTMLFormElement>, onDone: () => void) {
  e.preventDefault()
  const form = e.currentTarget
  void userAction(Object.fromEntries(new FormData(form))).then((res) => {
    if (!res.ok) return void toast.error(res.message)
    toast.success(res.message)
    form.reset()
    onDone()
  })
}

// Kartu polos dengan judul; dipakai di detail pengguna, tab Log, dan kop tiap bagian
// Anatomi sama dengan components/Panel (D3): judul 16px, subjudul clamp-2, meta rata kanan yang turun di wadah < 28rem.
function Panel({ title, subtitle, meta, children }: { title: string; subtitle?: string; meta?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} {...stylex.props(st.pRoot)}>
      {/* Tanpa Card pembungkus: overflow:clip-nya memotong huruf pertama kop yang rata tepi; isi di kartu padat sendiri */}
      <div {...stylex.props(st.col2)}>
      <div {...stylex.props(st.pHead)}>
        <div {...stylex.props(st.titles)}>
          <h3 {...stylex.props(t.title, fw.title, st.fg)}>{title}</h3>
          {subtitle && <p {...stylex.props(t.caption, st.muted)}>{subtitle}</p>}
        </div>
        {meta && <div {...stylex.props(st.pMeta)}>{meta}</div>}
      </div>
      <div {...stylex.props(st.pCard)}>{children}</div>
      </div>
    </section>
  )
}

function InfoRow({ k, v, mono = false }: { k: string; v: string; mono?: boolean }) {
  return (
    <div {...stylex.props(st.info)}>
      <dt {...stylex.props(t.caption, st.muted)}>{k}</dt>
      <dd {...stylex.props(st.dd, t.body, st.fg, mono && st.mono)}>{v}</dd>
    </div>
  )
}

const TONE_FG = stylex.create({
  success: { color: c.success },
  warning: { color: c.warning },
  error: { color: c.error },
  accent: { color: c.accent },
  neutral: { color: c.muted },
}) satisfies Record<Tone, unknown>

// Satu entri audit sebagai baris D4: ikon aksi di kolom lead, aksi sebagai judul, aktor · target · detail sebagai meta, waktu di kanan.
// Dipakai di Aktivitas terbaru (detail pengguna) dan di Log aktivitas saat wadah terlalu sempit untuk tabel.
function AuditRow({ x, refDate, actor = true }: { x: AuditEntry; refDate: string; actor?: boolean }) {
  const meta = actionMeta(x.action)
  const Icon = meta.icon
  const iso = new Date(x.t).toISOString()
  return (
    <ListRow
      as="li"
      xstyle={st.auditRow}
      lead={<Icon aria-hidden="true" size={16} {...stylex.props(st.noShrink, TONE_FG[meta.tone])} />}
      title={meta.label}
      emphasis={meta.isFail}
      meta={<Meta items={[actor && <span key="aktor" {...stylex.props(st.mono)}>{x.user ?? 'sistem'}</span>, x.target, x.detail]} />}
      trail={<time dateTime={iso} title={iso} {...stylex.props(t.caption, st.muted)}>{fmtAuditTime(x.t, refDate)}</time>}
    />
  )
}

// Kelola satu pengguna, di dalam kartu detail (satu-satunya render, jadi tiap form WebMCP ada sekali di DOM).
function UserManage({ u, self, onDone }: { u: AuditUser; self: boolean; onDone: () => void }) {
  const deleteRef = useRef<HTMLFormElement>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  // Konfirmasi di tempat menukar tombol: fokus pindah ke Batal saat terbuka, kembali ke Hapus saat dibatalkan
  const deleteWrap = useRef<HTMLDivElement>(null)
  const openConfirm = () => { setConfirmDelete(true); requestAnimationFrame(() => deleteWrap.current?.querySelector<HTMLButtonElement>('[data-batal] button, button[data-batal]')?.focus()) }
  const cancelConfirm = () => { setConfirmDelete(false); requestAnimationFrame(() => deleteWrap.current?.querySelector('button')?.focus()) }
  const submit = (e: FormEvent<HTMLFormElement>) => submitUserForm(e, onDone)
  const [passErr, setPassErr] = useState<string>()
  // Sandi baru divalidasi dulu; salah isi tidak mengirim request
  const submitReset = (e: FormEvent<HTMLFormElement>) => {
    const err = newPassError(String(new FormData(e.currentTarget).get('pass') ?? ''))
    setPassErr(err)
    if (err) { e.preventDefault(); return (e.currentTarget.elements.namedItem('pass') as HTMLInputElement | null)?.focus() }
    submit(e)
  }
  const roleOp = usePending((s) => s.ops.filter((o) => o.kind === 'peran' && (o.patch as UserPatch).username === u.username).at(-1))
  // Pilihan radio tidak terkontrol: form dipasang ulang tiap status op berubah, supaya gagal kembali ke role server
  const shownRole = roleOp?.status === 'pending' ? (roleOp.patch as UserPatch).role : u.role
  // Role langsung berganti; gagal = kembali ke role server dengan alasan di bawah form
  const submitRole = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const role = new FormData(e.currentTarget).get('role') as UserPatch['role']
    const { username, id } = u
    runOptimistic({
      kind: 'peran',
      target: 'pengguna',
      patch: { username, role },
      send: async (k) => { const r = await postUser({ op: 'role', id: String(id), role }, k); setTimeout(onDone); return r },
      landed: (s: { users: { username: string; role: string }[] }) => s.users.some((x) => x.username === username && x.role === role),
    })
  }
  const hidden = (op: string) => (
    <>
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="id" value={u.id} />
    </>
  )
  return (
    <div {...withClass('nm-divide-rule', stylex.props(st.col))}>
      <SettingRow title="Peran" desc="Menentukan apa yang boleh dilakukan akun ini. Sesi aktifnya dimuat ulang dengan izin baru.">
        <form key={`${shownRole}:${roleOp?.id ?? ''}:${roleOp?.status ?? ''}`} onSubmit={submitRole} data-pending={roleOp?.status} {...stylex.props(st.col3)} {...webmcpFormProps({ name: 'admin_set_user_role', description: "Change a user's role (viewer, editor, admin)." })}>
          {hidden('role')}
          <RolePicker defaultValue={shownRole} label={`Peran ${u.username}`} />
          <Button type="submit" variant="secondary" label="Simpan peran" xstyle={[st.selfStart, st.hit]} />
          {roleOp?.status === 'failed' && <p role="alert" {...stylex.props(t.caption, st.err)}>{roleOp.error}</p>}
        </form>
      </SettingRow>
      <SettingRow title="Kata sandi" desc="Atur kata sandi baru lalu berikan ke pemilik akun. Semua sesinya langsung berakhir.">
        <form onSubmit={submitReset} {...stylex.props(st.formMd)} {...webmcpFormProps({ name: 'admin_reset_user_password', description: "Reset a user's password." })}>
          {hidden('pass')}
          <PasswordInput label="Kata sandi baru" name="pass" description="Minimal 8 karakter." generate autoComplete="new-password" error={passErr} />
          <Button type="submit" variant="secondary" label="Reset kata sandi" xstyle={[st.selfStart, st.hit]} />
        </form>
      </SettingRow>
      <SettingRow
        title="Status akun"
        desc={u.disabled ? 'Akun ini tidak bisa masuk. Riwayat dan log auditnya tetap tersimpan.' : 'Nonaktifkan untuk memblokir login tanpa menghapus akun dan riwayatnya.'}
      >
        <form onSubmit={submit} {...stylex.props(st.formRow)} {...webmcpFormProps({ name: 'admin_toggle_user_status', description: 'Enable or disable a user account.' })}>
          {hidden(u.disabled ? 'enable' : 'disable')}
          <StatusText tone={u.disabled ? 'neutral' : 'up'} label={u.disabled ? 'Nonaktif' : 'Aktif'} />
          <Button type="submit" variant="secondary" label={u.disabled ? 'Aktifkan akun' : 'Nonaktifkan akun'} isDisabled={self} xstyle={st.hit} />
        </form>
      </SettingRow>
      <SettingRow title="Hapus pengguna" danger desc="Menghapus akun secara permanen. Tidak bisa dibatalkan.">
        <form ref={deleteRef} onSubmit={submit} {...stylex.props(st.col3)} {...webmcpFormProps({ name: 'admin_delete_user', description: 'Permanently delete a user account.' })}>
          {hidden('delete')}
          {/* Konfirmasi di tempat, bukan dialog: tombol berganti jadi pertanyaan dan dua pilihan */}
          <div ref={deleteWrap}>
          {confirmDelete ? (
            <div
              role="group"
              aria-label={`Hapus pengguna ${u.username}?`}
              // Escape membatalkan konfirmasi saja, bukan menutup detail pengguna
              onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); cancelConfirm() } }}
              {...stylex.props(st.col2)}
            >
              <p {...stylex.props(t.body, st.fg)}>Hapus pengguna <span {...stylex.props(st.mono)}>@{u.username}</span>? Tidak bisa dibatalkan. Sesi pengguna ini ikut berakhir.</p>
              <span {...stylex.props(st.formRow)}>
                <Button variant="destructive" label="Ya, hapus" xstyle={st.hit} onClick={() => { setConfirmDelete(false); deleteRef.current?.requestSubmit() }} />
                <span data-batal><Button variant="ghost" label="Batal" xstyle={st.hit} onClick={cancelConfirm} /></span>
              </span>
            </div>
          ) : (
            <Button variant="secondary" label="Hapus pengguna" isDisabled={self} xstyle={[st.selfStart, st.err, st.hit]} onClick={openConfirm} />
          )}
          </div>
        </form>
        {self && <p {...stylex.props(st.selfNote, t.caption)}>Akun Anda sendiri tidak bisa dinonaktifkan atau dihapus.</p>}
      </SettingRow>
    </div>
  )
}

// Form tambah pengguna: tampil di panel detail (bukan dialog). Username diisi otomatis dari nama sampai diubah manual.
export function AddUser({ onDone, onCancel, refresh }: { onDone: () => void; onCancel: () => void; refresh: () => void }) {
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [errs, setErrs] = useState<UserErrs>({})
  const touched = useRef(false)
  // Validasi lokal sebelum submitAdd (yang memulai optimistic op): salah isi tidak mengirim apa pun
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    const f = new FormData(e.currentTarget)
    const bad = userErrors({ name: String(f.get('name') ?? ''), username: String(f.get('username') ?? ''), pass: String(f.get('pass') ?? '') })
    setErrs(bad)
    const first = firstInvalid(bad, ['name', 'username', 'pass'])
    if (first) { e.preventDefault(); return (e.currentTarget.elements.namedItem(first) as HTMLInputElement | null)?.focus() }
    submitAdd(e, onDone, refresh)
  }
  return (
    <section
      aria-labelledby="tambah-pengguna-judul"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel() } }}
      {...stylex.props(st.addRoot)}
    >
      <div {...stylex.props(st.flexCol)}>
        <h2 id="tambah-pengguna-judul" {...stylex.props(t.title, fw.title, st.fg)}>Tambah pengguna</h2>
        <p {...stylex.props(t.caption, st.muted)}>Akun langsung bisa masuk. Berikan username dan kata sandi awal lewat jalur yang aman.</p>
      </div>
      <form
        onSubmit={onSubmit}
        {...stylex.props(st.addForm)}
        {...webmcpFormProps({ name: 'admin_add_user', description: 'Create a new user account with username, display name, role, and password.' })}
      >
        <input type="hidden" name="op" value="add" />
        <FormLayout>
          <TextInput
            label="Nama tampil"
            htmlName="name"
           
            value={name}
            placeholder="mis. Rina Prasetyo"
            hasAutoFocus
            status={errs.name ? { type: 'error', message: errs.name } : undefined}
            onChange={(v) => { setName(v); if (!touched.current) setUsername(usernameFrom(v)) }}
          />
          <TextInput
            label="Username"
            htmlName="username"
           
            value={username}
            description="Huruf, angka, titik, garis bawah, atau minus. 2 sampai 32 karakter."
            autoComplete="off"
            hasSpellCheck={false}
            controlXstyle={st.mono}
            status={errs.username ? { type: 'error', message: errs.username } : undefined}
            onChange={(v) => { touched.current = true; setUsername(v) }}
          />
          <RolePicker defaultValue="editor" label="Peran pengguna baru" />
          <PasswordInput label="Kata sandi awal" name="pass" description="Minimal 8 karakter. Buat acak menyalin kata sandi ke clipboard." generate autoComplete="new-password" error={errs.pass} />
        </FormLayout>
        <div {...stylex.props(ux.ruleT, st.addFoot)}>
          <Button type="submit" variant="primary" label="Tambah pengguna" xstyle={st.primary} />
          <Button variant="ghost" label="Batal" xstyle={st.hit} onClick={onCancel} />
        </div>
      </form>
    </section>
  )
}

// Detail satu pengguna: akun, izin menurut peran, aktivitas terbaru (dari log audit yang sudah dimuat), dan kelola akun.
// Sesi aktif tidak punya endpoint daftar; yang ada hanya waktu aktivitas terakhir dan jejak audit.
function UserDetail({ u, self, now, log, onDone }: { u: AuditUser; self: boolean; now: number; log: LogState; onDone: () => void }) {
  const mine = useMemo(() => (log.status === 'ready' ? log.items.filter((x) => x.user === u.username) : []), [log, u.username])
  const refDate = log.status === 'ready' ? new Date(log.at).toDateString() : ''
  const recent = mine.slice(0, 8)
  return (
    <div {...stylex.props(st.pane, st.detail)}>
      <PageHeader
        as="h2"
        size="detail"
        title={u.name}
        badge={
          <span {...stylex.props(st.badges)}>
            <Badge variant="neutral" label={ROLE[u.role].label} />
            {u.disabled ? <Badge variant="neutral" label="Nonaktif" /> : null}
            {self && <Badge variant="neutral" label="Anda" />}
          </span>
        }
        subtitle={<span {...stylex.props(st.mono)}>@{u.username}</span>}
      />

      <Panel title="Akun">
        <dl {...withClass('nm-divide-rule', stylex.props(st.col))}>
          <InfoRow k="Username" v={`@${u.username}`} mono />
          <InfoRow k="Peran" v={ROLE[u.role].label} />
          <InfoRow k="Status" v={u.disabled ? 'Nonaktif, tidak bisa masuk' : 'Aktif'} />
          <InfoRow k="Dibuat" v={dateTime(u.created, { day: 'numeric', month: 'short', year: 'numeric' })} />
          <InfoRow k="Aktivitas terakhir" v={u.last ? fmtRelative(u.last, now) : 'Belum tercatat'} />
        </dl>
      </Panel>

      <Panel title="Izin" subtitle={ROLE[u.role].desc}>
        <ul {...stylex.props(st.col2)}>
          {PERMS.map((p) => {
            const ok = p.roles.includes(u.role)
            return (
              <li key={p.label} {...stylex.props(st.perm, st.permGapLg, t.body, ok ? st.fg : st.subtle)}>
                <span {...stylex.props(st.permIcon, st.h5)}>{ok ? <Check aria-hidden="true" size={16} {...stylex.props(st.okIcon)} /> : <Minus aria-hidden="true" size={16} />}</span>
                <span>{p.label}<span {...stylex.props(ux.srOnly)}>{ok ? ' (diizinkan)' : ' (tidak diizinkan)'}</span></span>
              </li>
            )
          })}
        </ul>
      </Panel>

      <Panel
        title="Aktivitas terbaru"
        subtitle="Dari log audit: masuk, perubahan akun, alarm, dan edit peta oleh pengguna ini."
        meta={<Button variant="ghost" label="Lihat di log" xstyle={st.hit} endContent={<ArrowRight aria-hidden="true" size={16} {...stylex.props(st.noShrink)} />} href={`/akses?tab=log&aktor=${encodeURIComponent(u.username)}`} onClick={(e) => onLinkClick(e)} />}
      >
        {log.status === 'loading' ? (
          <ListSkeleton rows={3} label="Memuat aktivitas pengguna" />
        ) : log.status !== 'ready' ? (
          <EmptyState icon={<EmptyFigure name="Terminal" label="Terminal: log audit tidak tersedia" />} isCompact title="Log audit tidak tersedia" description="Aktivitas pengguna ikut log audit yang belum bisa dimuat. Buka tab Log aktivitas untuk mencoba lagi." />
        ) : recent.length === 0 ? (
          <EmptyState icon={<EmptyFigure name="Terminal" label="Terminal: belum ada aktivitas" />} isCompact title="Belum ada aktivitas" description={`Tidak ada entri atas nama ${u.username} di ${log.items.length} entri terbaru yang dimuat.`} />
        ) : (
          <ul aria-label={`Aktivitas terbaru ${u.username}`} {...withClass('nm-divide-rule', stylex.props(ux.fadeIn, st.col))}>
            {recent.map((x) => <AuditRow key={x.seq} x={x} refDate={refDate} actor={false} />)}
          </ul>
        )}
      </Panel>

      <Panel title="Kelola akun" subtitle="Ubah peran, atur ulang kata sandi, nonaktifkan, atau hapus akun ini.">
        <UserManage u={u} self={self} onDone={onDone} />
      </Panel>
    </div>
  )
}

function exportAuditCsv(rows: readonly AuditEntry[]) {
  const head = 'Urutan,Waktu (ISO),Aktor,Kode aksi,Keterangan aksi,Target,Detail'
  const body = rows.map((x) =>
    [
      x.seq,
      new Date(x.t).toISOString(),
      x.user ?? 'sistem',
      x.action,
      ACTION[x.action] ?? x.action,
      x.target ?? '',
      x.detail ?? '',
    ]
      .map(csvCell)
      .join(','),
  )
  const blob = new Blob(['﻿' + [head, ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `netmap-audit-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

export default function Access({ user }: { user?: string }) {
  const myUsername = useMe((s) => s.username)
  const [tab, setTab] = useQueryState<AccessTab>('tab', 'pengguna', TABS)
  const [adding, setAdding] = useState(false)
  const [usersState, setUsersState] = useState<UsersState>({ status: 'loading' })
  const [logState, setLogState] = useState<LogState>({ status: 'loading' })
  const [usersTick, setUsersTick] = useState(0)
  const [logTick, setLogTick] = useState(0)

  // Filter daftar pengguna lokal
  const [userSearch, setUserSearch] = useState('')
  const [userRole, setUserRole] = useState<'semua' | Role>('semua')
  const phone = usePhone()

  // Filter log audit tersinkron ke URL via useQueryState
  const [aksi, setAksi] = useQueryState<string>('aksi', 'semua')
  const [aktor, setAktor] = useQueryState<string>('aktor', '')
  const [cari, setCari] = useQueryState<string>('cari', '')
  const [exporting, setExporting] = useState(false)

  // Fetch terpisah 1: Daftar pengguna (/api/audit/users)
  useEffect(() => {
    let live = true
    setUsersState((s) => (s.status === 'ready' ? s : { status: 'loading' })) // muat ulang setelah aksi: tanpa kedip skeleton
    void fetchJson<{ users: AuditUser[]; failed: number }>('/api/audit/users').then((res) => {
      if (!live) return
      if (res.ok) {
        observe(res.data) // op yang sudah termuat di daftar server dilepas dari overlay
        setUsersState({ status: 'ready', users: res.data.users, failed: res.data.failed, at: Date.now() })
      } else {
        setUsersState({ status: res.denied ? 'denied' : 'error' })
      }
    })
    return () => {
      live = false
    }
  }, [usersTick])

  // Fetch terpisah 2: Log audit (/api/audit)
  useEffect(() => {
    let live = true
    setLogState({ status: 'loading' })
    void fetchJson<AuditEntry[]>(`/api/audit?limit=${PAGE_LIMIT}`).then((res) => {
      if (!live) return
      if (res.ok) {
        setLogState({
          status: 'ready',
          items: res.data,
          at: Date.now(),
          hasMore: res.data.length >= PAGE_LIMIT,
          loadingMore: false,
        })
      } else {
        setLogState({ status: res.denied ? 'denied' : 'error' })
      }
    })
    return () => {
      live = false
    }
  }, [logTick])

  const retryUsers = useCallback(() => setUsersTick((n) => n + 1), [])
  const retryLog = useCallback(() => setLogTick((n) => n + 1), [])

  const loadMoreLog = async () => {
    if (logState.status !== 'ready' || logState.loadingMore || !logState.hasMore || !logState.items.length) return
    const oldestSeq = logState.items[logState.items.length - 1].seq
    setLogState((s) => (s.status === 'ready' ? { ...s, loadingMore: true } : s))
    const res = await fetchJson<AuditEntry[]>(`/api/audit?limit=${PAGE_LIMIT}&before=${oldestSeq}`)
    if (!res.ok) {
      toast.error('Gagal memuat log audit lebih lama')
      setLogState((s) => (s.status === 'ready' ? { ...s, loadingMore: false } : s))
      return
    }
    setLogState((s) => {
      if (s.status !== 'ready') return s
      const seen = new Set(s.items.map((x) => x.seq))
      const appended = res.data.filter((x) => !seen.has(x.seq))
      return {
        ...s,
        items: [...s.items, ...appended],
        hasMore: res.data.length >= PAGE_LIMIT,
        loadingMore: false,
      }
    })
  }

  const bothDenied = usersState.status === 'denied' && logState.status === 'denied'

  const serverUsers = useMemo(() => (usersState.status === 'ready' ? usersState.users : []), [usersState])
  const usersAt = usersState.status === 'ready' ? usersState.at : 0
  const failed24h = usersState.status === 'ready' ? usersState.failed : 0

  // Tampilan = daftar server + op pengguna yang tertunda. Tambah yang gagal tetap tampil dengan alasannya sampai di-retry atau ditutup.
  const ops = usePending((s) => s.ops)
  const users = useMemo(() => {
    const merged = overlay(serverUsers, ops, applyUserOp)
    const failedAdds = ops.filter((o) => o.kind === 'tambah' && o.status === 'failed').map((o) => newUserRow(o.patch as UserPatch, o.at))
    return [...merged, ...failedAdds.filter((f) => !merged.some((m) => m.username === f.username))]
  }, [serverUsers, ops])
  const userOp = (username: string) => ops.filter((o) => (o.kind === 'tambah' || o.kind === 'peran') && (o.patch as UserPatch).username === username).at(-1)

  // Gagal = toast dengan alasan server dan tombol coba lagi, sekali per kegagalan
  const toasted = useRef(new Set<string>())
  useEffect(() => {
    for (const op of ops) {
      if (op.kind !== 'tambah' && op.kind !== 'peran') continue
      if (op.status === 'pending') toasted.current.delete(op.id)
      else if (!toasted.current.has(op.id)) {
        toasted.current.add(op.id)
        toast.error(op.error ?? 'Gagal menyimpan', { action: { label: 'Coba lagi', onClick: op.retry } })
      }
    }
  }, [ops])

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase()
    return users.filter((u) => {
      if (userRole !== 'semua' && u.role !== userRole) return false
      if (!q) return true
      return u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)
    })
  }, [users, userSearch, userRole])

  const logItems = logState.status === 'ready' ? logState.items : []
  const logRefDate = logState.status === 'ready' ? new Date(logState.at).toDateString() : ''

  const actorOptions = useMemo(() => {
    const set = new Set<string>()
    for (const item of logItems) set.add(item.user ?? 'sistem')
    if (aktor) set.add(aktor)
    return [...set].sort((a, b) => a.localeCompare(b, 'id'))
  }, [logItems, aktor])

  const filteredLog = useMemo(() => {
    const q = cari.trim().toLowerCase()
    return logItems.filter((x) => {
      if (!matchesActionFilter(x.action, aksi)) return false
      const actorName = x.user ?? 'sistem'
      if (aktor && actorName !== aktor) return false
      if (!q) return true
      const label = (ACTION[x.action] ?? x.action).toLowerCase()
      return (
        actorName.toLowerCase().includes(q) ||
        x.action.toLowerCase().includes(q) ||
        label.includes(q) ||
        (x.target ?? '').toLowerCase().includes(q) ||
        (x.detail ?? '').toLowerCase().includes(q)
      )
    })
  }, [logItems, aksi, aktor, cari])

  const hasAuditFilter = aksi !== 'semua' || aktor !== '' || cari !== ''
  const resetAuditFilters = () => {
    setAksi('semua')
    setAktor('')
    setCari('')
  }

  const handleExportCsv = async () => {
    if (exporting || logState.status !== 'ready' || !filteredLog.length) return
    setExporting(true)
    try {
      await Promise.resolve()
      exportAuditCsv(filteredLog)
      toast.success(`Log audit (${filteredLog.length} baris) diunduh`)
    } catch (e) {
      toast.error(e instanceof Error ? `Gagal mengekspor CSV: ${e.message}` : 'Gagal mengekspor log audit')
    } finally {
      setExporting(false)
    }
  }

  const auditColumns = useMemo<TableColumn<AuditEntry>[]>(
    () => [
      {
        key: 'time', width: { type: 'pixel', value: 112 },
        header: 'Waktu',
        renderCell: (x) => {
          const iso = new Date(x.t).toISOString()
          return (
            <time dateTime={iso} title={iso} {...stylex.props(st.nowrap, st.tabular, st.muted)}>
              {fmtAuditTime(x.t, logRefDate)}
            </time>
          )
        },
      },
      {
        key: 'actor', width: { type: 'pixel', value: 128 },
        header: 'Aktor',
        renderCell: (x) => <span {...stylex.props(st.mono, st.nowrap, st.fg)}>{x.user ?? 'sistem'}</span>,
      },
      {
        key: 'action', width: { type: 'pixel', value: 208 },
        header: 'Aksi',
        renderCell: (x) => {
          const meta = actionMeta(x.action)
          const Icon = meta.icon
          return <span {...stylex.props(st.actionCell, meta.isFail && fw.title, meta.isFail ? st.err : st.fg)}><Icon aria-hidden="true" size={16} {...stylex.props(st.noShrink, TONE_FG[meta.tone])} />{meta.label}</span>
        },
      },
      {
        key: 'target',
        header: 'Target',
        renderCell: (x) => <span {...stylex.props(st.wrap, st.muted)}>{x.target ?? '—'}</span>,
      },
      {
        key: 'detail',
        header: 'Detail',
        renderCell: (x) => <span {...stylex.props(st.wrap, st.muted)}>{x.detail ?? '—'}</span>,
      },
    ],
    [logRefDate],
  )

  // Pengguna: seleksi di URL (/akses/:username); pencarian dan filter peran lokal. Tombol Tambah membuka formulir di panel detail.
  const search = useRoute((s) => s.search)
  const onUsers = tab === 'pengguna'
  const selUser = user ? users.find((u) => u.username === user) : undefined
  const showDetail = onUsers && (adding || !!user)
  const closeDetail = () => {
    if (adding) setAdding(false) // formulir tambah menutup dulu; di layar sempit kembali ke detail yang tadi terbuka
    else if (user) navigate(`/akses${search}`)
  }
  const hrefOf = (name: string) => `${userPath(name)}${search}`
  const detailRef = useRef<HTMLElement | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const ids = useMemo(() => filteredUsers.map((u) => u.username), [filteredUsers])
  const nav = useSplitNav({
    ids,
    selectedId: onUsers ? (user ?? null) : null,
    onSelect: (name) => { setAdding(false); navigate(hrefOf(name), { replace: true }) },
    onOpen: (name) => { setAdding(false); navigate(hrefOf(name)) },
    onClear: closeDetail,
    listRef,
    detailRef,
  })

  const resetUserFilters = () => { setUserSearch(''); setUserRole('semua') }

  const disabledCount = users.filter((u) => u.disabled).length
  // Segmen = kata saja (seragam, muat utuh di kolom tablet 311px); jumlah per peran (juga 0) dibacakan lewat aria-label
  const roleAria = (r: Role) => (usersState.status === 'ready' ? `${ROLE[r].label} ${users.filter((u) => u.role === r).length}` : ROLE[r].label)
  const usersHeader = (
    <>
      <div {...stylex.props(st.listHead)}>
        <span {...stylex.props(t.body, fw.title, st.fg)}>Daftar pengguna</span>
        {usersState.status === 'ready' && (
          // Jumlah per peran sudah di kontrol filter; yang tersisa hanya akun nonaktif (bila ada)
          <Meta xstyle={st.metaFix} items={[disabledCount > 0 && `${disabledCount} nonaktif`, `${filteredUsers.length} dari ${users.length}`]} />
        )}
      </div>
      <TextInput
        type="search"
        label="Cari pengguna"
        isLabelHidden
        placeholder="Cari pengguna…"
        value={userSearch}
        onChange={setUserSearch}
        hasClear
        startIcon="search"
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); nav.focusList() } }}
      />
      {/* Kolom daftar sempit (tablet): kontrol bergulir mendatar, label + jumlah tetap utuh */}
      <div {...stylex.props(st.segScroll)}><div {...stylex.props(st.segMin)}>
      {phone ? (
        <ChipRow
          label="Filter peran pengguna"
          value={userRole}
          onChange={setUserRole}
          chips={[{ value: 'semua', label: 'Semua' }, ...[...ROLES].reverse().map((r) => ({ value: r as 'semua' | Role, label: ROLE[r].label, ariaLabel: roleAria(r) }))]}
        />
      ) : (
      <SegmentedControl label="Filter peran pengguna" value={userRole} onChange={(v) => setUserRole(v as 'semua' | Role)} layout="fill">
        {/* Total sudah di kop daftar ("7 dari 7") dan di tab "Pengguna 7"; jumlah per peran di aria-label (H24: setelah termuat) */}
        <SegmentedControlItem value="semua" label="Semua" />
        {[...ROLES].reverse().map((r) => (
          <SegmentedControlItem key={r} value={r} label={ROLE[r].label} aria-label={roleAria(r)} />
        ))}
      </SegmentedControl>
      )}
      </div></div>
    </>
  )

  const usersList =
    usersState.status === 'loading' || usersState.status === 'error' ? (
      <DataState
        label="daftar pengguna"
        loading={usersState.status === 'loading'}
        error={usersState.status === 'error' ? 'Server tidak merespons /api/audit/users. Log aktivitas tetap dapat dibuka' : null}
        onRetry={retryUsers}
        xstyle={st.splitPad}
        skeleton={<ListSkeleton label="Memuat daftar pengguna…" />}
      />
    ) : usersState.status === 'denied' ? (
      <div {...stylex.props(st.splitPad)}>
        <EmptyState isCompact icon={<EmptyFigure name="Padlock" label="Padlock: khusus admin" />} title="Daftar pengguna khusus admin" description="Akun Anda tidak memiliki izin untuk membaca daftar pengguna." />
      </div>
    ) : filteredUsers.length === 0 ? (
      <div {...stylex.props(st.splitPad)}>
        <EmptyState icon={users.length ? <EmptyFigure name="Sieve" label="Sieve: filter tanpa hasil" /> : <EmptyFigure name="Lockers" label="Lockers: belum ada pengguna" />}
          isCompact
          title={users.length ? 'Pengguna tidak ditemukan' : 'Belum ada pengguna'}
          description={users.length ? 'Ubah kata kunci pencarian atau filter peran.' : 'Tambahkan akun lewat tombol Tambah pengguna.'}
          actions={users.length ? <Button variant="secondary" label="Reset filter" xstyle={st.hit} onClick={resetUserFilters} /> : undefined}
        />
      </div>
    ) : (
      <div ref={listRef} role="listbox" aria-label="Daftar pengguna" onKeyDown={nav.onKeyDown} {...stylex.props(ux.fadeIn)}>
        {filteredUsers.map((u) => {
          const op = userOp(u.username)
          return (
            <SplitOption key={u.username} id={u.username} href={hrefOf(u.username)} selected={u.username === user && !adding} tabbable={u.username === nav.tabbableId} pending={op?.status}>
              <ListRow
                as="span"
                leadWidth="2rem"
                lead={<Avatar name={u.name} seed={u.username} size="sm" />}
                titleText={u.name}
                title={
                  <span {...stylex.props(st.nameRow)}>
                    <span {...stylex.props(ux.truncate, !!u.disabled && st.muted)}>{u.name}</span>
                    {u.username === myUsername && <Badge variant="neutral" label="Anda" />}
                  </span>
                }
                meta={
                  <>
                    <Meta xstyle={st.mono} items={[`@${u.username}`]} />
                    {op?.status === 'failed' && <span role="alert" {...stylex.props(t.caption, st.err)}>{op.error}</span>}
                  </>
                }
                trail={<Badge variant="neutral" label={ROLE[u.role].label} />}
                trailSub={u.disabled ? 'Nonaktif' : u.last ? fmtRelative(u.last, usersAt) : 'Belum tercatat'}
              />
            </SplitOption>
          )
        })}
      </div>
    )

  const usersDetail = adding ? (
    <div {...stylex.props(st.pane)}>
      <AddUser onDone={() => setAdding(false)} onCancel={() => setAdding(false)} refresh={retryUsers} />
    </div>
  ) : selUser ? (
    <UserDetail key={selUser.username} u={selUser} self={selUser.username === myUsername} now={usersAt} log={logState} onDone={retryUsers} />
  ) : user ? (
    <div {...stylex.props(st.pane)}>
      {usersState.status === 'ready' ? (
        <EmptyState icon={<EmptyFigure name="Query" label="Query: pengguna tidak ditemukan" page />}
          title="Pengguna tidak ditemukan"
          description={`Tidak ada akun dengan username ${user}. Mungkin sudah dihapus.`}
          actions={<Button variant="secondary" label="Kembali ke daftar pengguna" xstyle={st.hit} onClick={closeDetail} />}
        />
      ) : usersState.status === 'loading' ? (
        <ListSkeleton rows={4} label="Memuat detail pengguna" />
      ) : (
        <EmptyState icon={<EmptyFigure name="Query" label="Query: detail tidak tersedia" />} isCompact title="Detail tidak tersedia" description="Daftar pengguna belum bisa dimuat. Kembali ke daftar untuk mencoba lagi." />
      )}
    </div>
  ) : (
    <SplitEmpty figure="Lockers" label="Loker akun" title="Pilih pengguna" description="Pilih akun di daftar untuk melihat peran, izin, aktivitas, dan mengelolanya." />
  )

  return (
    <Shell crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Akses', href: user || adding ? `/akses${search}` : undefined }, ...(adding ? [{ label: 'Tambah pengguna' }] : user && onUsers ? [{ label: selUser?.name ?? user }] : [])]} bleed="split">
      <div {...stylex.props(st.page)}>
        {/* Di layar sempit, saat detail pengguna terbuka, kop disembunyikan supaya detail (dengan tombol kembali) memenuhi layar */}
        <SplitBand hideNarrow={showDetail}>
          <PageHeader
            density="compact"
            title="Akses"
            subtitle="Kelola siapa yang bisa masuk ke Campus NetMap dan apa yang boleh mereka ubah."
            // Tombol utama selalu tampil, juga di mobile dan saat daftar dimuat (M8); hanya hilang bila akun tidak berhak
            actions={usersState.status !== 'denied' && (
              <Button
                variant={adding ? 'secondary' : 'primary'}
                xstyle={st.primary}
                label="Tambah pengguna"
                icon={<UserPlus aria-hidden="true" size={16} {...stylex.props(st.noShrink)} />}
                isDisabled={usersState.status !== 'ready'}
                aria-expanded={adding}
                onClick={() => { setTab('pengguna'); setAdding((v) => !v) }}
              />
            )}
          />

          {!bothDenied && failed24h > 0 && (
            <div role="status" {...stylex.props(st.warn)}>
              <AlertTriangle aria-hidden="true" size={18} {...stylex.props(st.warnIcon, st.noShrink)} />
              <span {...stylex.props(t.body, st.fg, st.warnText)}>{failed24h} percobaan masuk gagal dalam 24 jam terakhir.</span>
              <Button variant="secondary" label="Lihat di log" xstyle={st.hit} onClick={() => { setAksi('gagal'); setTab('log') }} />
            </div>
          )}

          {!bothDenied && (
            // Sama dengan Alarm: TabList dibungkus gulir supaya pil tab duduk di talang isi (inset -14px hanya untuk anak langsung pita)
            <div {...stylex.props(st.tabScroll)}>
            <TabList value={tab} onChange={(v) => setTab(v as AccessTab)} role="tablist" xstyle={st.tabs}>
              <Tab value="pengguna" xstyle={st.tab} label="Pengguna" endContent={usersState.status === 'ready' ? <span {...stylex.props(st.tabular, st.muted)}>{users.length}</span> : undefined} />
              <Tab value="peran" xstyle={st.tab} label="Peran" />
              <Tab value="log" xstyle={st.tab} label="Log aktivitas" />
            </TabList>
            </div>
          )}
        </SplitBand>

        {bothDenied ? (
          <div {...stylex.props(st.denied)}>
            <EmptyState
              icon={<EmptyFigure name="Padlock" label="Padlock: akses terbatas untuk admin" page />}
              title="Akses terbatas untuk admin"
              description="Daftar pengguna dan log audit keamanan hanya dapat dibuka oleh akun dengan peran Admin. Hubungi administrator jaringan bila memerlukan akses."
              actions={<Button href="/" variant="secondary" label="Kembali ke Ringkasan" onClick={(e) => onLinkClick(e)} />}
            />
          </div>
        ) : (
          <div {...stylex.props(st.body)}>
            {/* M3: di bawah lg tanpa scroll bersarang, isi ikut scroll halaman. Tetap terpasang saat tab lain dibuka, supaya posisi gulir daftar terjaga */}
            <div {...stylex.props(st.fullLg, !onUsers && st.none)}>
              <SplitPane
                listLabel="Daftar pengguna"
                detailLabel="Detail pengguna"
                listHeader={usersHeader}
                list={usersList}
                detailRef={detailRef}
                detailKey={adding ? '+' : (user ?? '')}
                showDetail={showDetail}
                onBack={closeDetail}
                backLabel="Daftar pengguna"
                detail={usersDetail}
              />
            </div>
            {tab !== 'pengguna' && (
              <div
                role="region"
                aria-label={tab === 'peran' ? 'Peran dan izin' : 'Log aktivitas'}
                tabIndex={0}
                {...stylex.props(st.region)}
              >
                <div {...stylex.props(st.cont)}>
                  {tab === 'peran' && (
                    <div {...stylex.props(st.roles)}>
                      {ROLES.map((r) => {
                        const members = users.filter((u) => u.role === r)
                        return (
                          <section key={r} aria-labelledby={`peran-${r}`} {...stylex.props(st.roleCard)}>
                            <div {...stylex.props(st.roleHead)}>
                              <h2 id={`peran-${r}`}>
                                <Badge variant="neutral" label={ROLE[r].label} />
                              </h2>
                              {usersState.status === 'ready' && <span {...stylex.props(t.caption, st.muted, st.tabular)}>{members.length} akun</span>}
                            </div>
                            <p {...stylex.props(t.caption, st.muted, st.roleDesc)}>{ROLE[r].desc}</p>
                            <ul {...stylex.props(ux.ruleT, st.permList)}>
                              {PERMS.map((p) => {
                                const ok = p.roles.includes(r)
                                return (
                                  <li key={p.label} {...stylex.props(st.perm, st.permGapSm, t.caption, ok ? st.fg : st.subtle)}>
                                    <span {...stylex.props(st.permIcon, st.h4)}>{ok ? <Check aria-hidden="true" size={16} {...stylex.props(st.okIcon)} /> : <Minus aria-hidden="true" size={16} />}</span>
                                    <span>{p.label}<span {...stylex.props(ux.srOnly)}>{ok ? ' (diizinkan)' : ' (tidak diizinkan)'}</span></span>
                                  </li>
                                )
                              })}
                            </ul>
                            {usersState.status === 'ready' && members.length === 0 && (
                              <div {...stylex.props(ux.ruleT, st.members)}><span {...stylex.props(t.caption, st.muted)}>Belum ada akun</span></div>
                            )}
                            {members.length > 0 && (
                              <div {...stylex.props(ux.ruleT, st.members)}>
                                <div {...stylex.props(st.stack)}>
                                  {members.slice(0, 3).map((m, i, a) => <Avatar key={m.id} name={m.name} seed={m.username} size="sm" xstyle={i < a.length - 1 ? st.ringOverlap : st.ring} />)}
                                </div>
                                <span {...stylex.props(ux.truncate, t.caption, st.muted)}>{members.slice(0, 2).map((u) => u.name).join(', ')}{members.length > 2 ? ` +${members.length - 2}` : ''}</span>
                              </div>
                            )}
                          </section>
                        )
                      })}
                    </div>
                  )}

                  {tab === 'log' && (
                    <Panel
                      title="Log audit"
                      subtitle="Catatan aktivitas masuk, perubahan akun, versi peta, alarm, pemeliharaan, dan backup."
                      meta={
                        <div {...stylex.props(st.pMeta2)}>
                          {logState.status === 'ready' && (
                            <span {...stylex.props(t.caption, st.muted, st.tabular)}>
                              {filteredLog.length} dari {logItems.length} entri
                            </span>
                          )}
                          <Button
                            variant="secondary"
                           
                            label="Ekspor CSV log audit"
                            xstyle={st.hit}
                            icon={<Download aria-hidden="true" size={16} {...stylex.props(st.noShrink)} />}
                            isLoading={exporting}
                            isDisabled={logState.status !== 'ready' || !filteredLog.length}
                            onClick={() => void handleExportCsv()}
                          />
                        </div>
                      }
                    >
                      {logState.status === 'loading' || logState.status === 'error' ? (
                        <DataState
                          label="log audit"
                          loading={logState.status === 'loading'}
                          error={logState.status === 'error' ? 'Server tidak merespons /api/audit. Data pengguna tetap tersedia' : null}
                          onRetry={retryLog}
                          skeleton={<TableSkeleton rows={6} cols={5} label="Memuat tabel log audit…" />}
                        />
                      ) : logState.status === 'denied' ? (
                        <EmptyState
                          isCompact
                          icon={<EmptyFigure name="Padlock" label="Padlock: log audit khusus admin" />}
                          title="Log audit khusus admin"
                          description="Akun Anda tidak memiliki izin untuk membaca log audit."
                        />
                      ) : (
                        <div {...stylex.props(st.col3)}>
                          {/* Bilah filter tersinkron URL (?aksi=&aktor=&cari=) */}
                          <div {...stylex.props(st.filters)}>
                            <div {...stylex.props(st.fAksi)}>
                              <Selector
                                label="Aksi"
                                value={aksi}
                                onChange={(v) => setAksi(v ?? 'semua')}
                                options={ACTION_OPTIONS}
                                hasSearch
                                searchPlaceholder="Cari aksi…"
                               
                                width="100%"
                              />
                            </div>
                            <div {...stylex.props(st.fAktor)}>
                              <Selector
                                label="Aktor"
                                value={aktor}
                                onChange={(v) => setAktor(v ?? '')}
                                options={[{ value: '', label: 'Semua aktor' }, ...actorOptions.map((a) => ({ value: a, label: a }))]}
                                hasSearch
                                searchPlaceholder="Cari aktor…"
                               
                                width="100%"
                              />
                            </div>
                            <div {...stylex.props(st.fCari)}>
                              <div {...stylex.props(st.grow)}>
                                <TextInput
                                  type="search"
                                  label="Cari log audit"
                                 
                                  placeholder="Cari aktor, aksi, target, atau detail…"
                                  value={cari}
                                  onChange={setCari}
                                  hasClear
                                />
                              </div>
                              {hasAuditFilter && (
                                <Button variant="ghost" label="Reset" xstyle={st.hit} icon={<RotateCcw aria-hidden="true" size={16} {...stylex.props(st.noShrink)} />} onClick={resetAuditFilters} />
                              )}
                            </div>
                          </div>

                          {filteredLog.length === 0 ? (
                            <EmptyState icon={<EmptyFigure name="Terminal" label="Terminal: belum ada aktivitas" />}
                              isCompact
                              title={hasAuditFilter ? 'Tidak ada log yang cocok' : 'Belum ada aktivitas tercatat'}
                              description={
                                hasAuditFilter
                                  ? 'Ubah filter aksi, aktor, atau kata kunci pencarian untuk melihat entri lain.'
                                  : 'Aktivitas login, perubahan akun, alarm, dan edit peta akan muncul di sini.'
                              }
                              actions={hasAuditFilter ? <Button variant="secondary" label="Reset filter" xstyle={st.hit} onClick={resetAuditFilters} /> : undefined}
                            />
                          ) : (
                            <div {...stylex.props(ux.fadeIn)}>
                              <div {...stylex.props(st.wide)}>
                                <Table data={filteredLog} idKey={(x) => x.seq} columns={auditColumns} density="compact" />
                              </div>
                              {/* Wadah sempit: satu baris D4 per entri, tanpa gulir horizontal */}
                              <ul aria-label="Log audit keamanan" {...withClass('nm-divide-rule', stylex.props(st.narrow))}>
                                {filteredLog.map((x) => <AuditRow key={x.seq} x={x} refDate={logRefDate} />)}
                              </ul>
                            </div>
                          )}

                          {logState.hasMore && (
                            <div {...stylex.props(st.more)}>
                              <Button variant="secondary" label="Muat log lebih lama" xstyle={st.hit} isLoading={logState.loadingMore} onClick={() => void loadMoreLog()} />
                            </div>
                          )}
                        </div>
                      )}
                    </Panel>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Shell>
  )
}

const cMd = '@container (width >= 28rem)'
const cLg = '@container (32rem <= width < 56rem)' // dua rentang yang saling lepas: urutan rule container StyleX tidak terjamin, jadi tidak boleh tumpang tindih
const c3xl = '@container (width >= 48rem)'
const c4xl = '@container (width >= 56rem)'
const st = stylex.create({
  // Layar sentuh: kontrol kecil (sm 36) naik ke 44; xstyle Astryx tidak menerima pseudo-elemen, jadi .nm-hit tidak bisa dipakai di sini
  hit: { minHeight: { default: null, [bp.coarse]: '2.75rem' } },
  // Ponsel: tombol primer 48 tinggi
  primary: { minHeight: { default: null, [mq.phone]: '3rem' } },
  // Peringatan netral: isi tersier + garis rambut, hanya ikon kuning; ponsel membungkus tombol di bawah teks
  warn: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem 0.75rem', padding: '0.625rem 0.75rem', borderRadius: r.tile, backgroundColor: 'var(--fill-tertiary)', borderWidth: 1, borderStyle: 'solid', borderColor: c.hairline },
  warnIcon: { color: 'var(--color-warning)' },
  warnText: { flex: '1 1 14rem', minWidth: 0 },
  tabScroll: { marginInline: '-0.25rem', overflowX: 'auto', paddingInline: '0.25rem', scrollbarWidth: 'none' },
  tabs: { width: 'max-content', minWidth: '100%', '--spacing-3': { default: null, [bp.maxSm]: '4px' } },
  tab: { minHeight: { default: null, [mq.phone]: '2.75rem' } },
  segScroll: { overflowX: 'auto', scrollbarWidth: 'none', minWidth: 0, paddingBlock: { default: null, [mq.phone]: '0.25rem' } },
  segMin: { minWidth: 'max-content' },
  fg: { color: c.fg },
  // Ponsel: kontrol Astryx setinggi 44px walau pointer tidak terdeteksi kasar (target sentuh WCAG 2.5.5)

  muted: { color: c.muted },
  subtle: { color: c.subtle },
  err: { color: c.error },
  okIcon: { color: c.success },
  mono: { fontFamily: 'var(--font-mono)' },
  noShrink: { flexShrink: 0 },
  nowrap: { whiteSpace: 'nowrap' },
  tabular: { fontVariantNumeric: 'tabular-nums' },
  wrap: { overflowWrap: 'break-word' },
  none: { display: 'none' },
  grow: { minWidth: 0, flex: 1 },
  selfStart: { alignSelf: 'flex-start' },
  col: { display: 'flex', flexDirection: 'column' },
  flexCol: { display: 'flex', flexDirection: 'column' },
  col2: { display: 'flex', flexDirection: 'column', gap: '0.5rem' },
  col3: { display: 'flex', flexDirection: 'column', gap: '0.75rem' },
  pRoot: { containerType: 'inline-size', minWidth: 0 },
  // Kartu padat: permukaan, garis rambut, sudut kartu; tepi kiri segaris dengan kop detail
  pCard: { borderRadius: r.card, borderWidth: 1, borderStyle: 'solid', borderColor: c.hairline, backgroundColor: 'var(--color-background-surface)', padding: '1rem' },
  actionCell: { display: 'inline-flex', alignItems: 'center', gap: '0.5rem', whiteSpace: 'nowrap' },
  pHead: {
    display: 'flex',
    flexDirection: { default: 'column', [cMd]: 'row' },
    alignItems: { default: null, [cMd]: 'flex-start' },
    justifyContent: { default: null, [cMd]: 'space-between' },
    gap: { default: '0.5rem', [cMd]: '0.75rem' },
  },
  titles: { display: 'flex', minWidth: 0, flexDirection: 'column' },
  pMeta: { display: 'flex', flexShrink: 0, flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' },
  pMeta2: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' },
  // ':nth-last-child(1)', bukan ':last-child': selektor :last-child ikut menggeser tumpukan Toast Astryx
  info: {
    display: 'grid', gridTemplateColumns: 'minmax(0,10rem) minmax(0,1fr)', alignItems: 'baseline', columnGap: '1rem',
    paddingTop: { default: '0.75rem', ':first-child': 0 }, paddingBottom: { default: '0.75rem', ':nth-last-child(1)': 0 },
  },
  dd: { minWidth: 0, overflowWrap: 'break-word' },
  auditRow: { paddingTop: { default: '0.75rem', ':first-child': 0 }, paddingBottom: { default: '0.75rem', ':nth-last-child(1)': 0 } },
  formMd: { display: 'flex', maxWidth: '28rem', flexDirection: 'column', gap: '0.75rem' },
  formRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' },
  selfNote: { marginTop: '0.5rem', color: c.subtle },
  addRoot: { display: 'flex', flexDirection: 'column', gap: '1.25rem' },
  addForm: { display: 'flex', maxWidth: '28rem', flexDirection: 'column', gap: '1rem' },
  addFoot: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', paddingTop: '1rem' },
  // Tepi isi segaris dengan pita dan daftar (--split-x), lebar baca sama dengan detail Laporan
  pane: { width: '100%', maxWidth: 960, paddingInline: 'var(--split-x)', paddingBlock: { default: '1rem', [bp.sm]: '1.5rem' } },
  detail: { display: 'flex', flexDirection: 'column', gap: { default: '1rem', [mq.phone]: '1.5rem' } },
  badges: { display: 'flex', alignItems: 'center', gap: '0.5rem' },
  perm: { display: 'grid', gridTemplateColumns: '1rem minmax(0,1fr)' },
  permGapLg: { columnGap: '0.75rem' },
  permGapSm: { columnGap: '0.5rem' },
  permIcon: { display: 'flex', alignItems: 'center' },
  h4: { height: '1rem' },
  h5: { height: '1.25rem' },
  listHead: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem' },
  metaFix: { flexShrink: 0, fontVariantNumeric: 'tabular-nums' },
  splitPad: { paddingInline: 'var(--split-x)', paddingBlock: '0.75rem' },
  nameRow: { display: 'flex', minWidth: 0, alignItems: 'center', gap: '0.5rem' },
  page: { display: 'flex', minHeight: 0, flexDirection: 'column', height: { default: null, [bp.lg]: '100%' } },
  denied: { minHeight: 0, flex: 1, overflowY: 'auto', paddingInline: 'var(--split-x)', paddingBlock: { default: '1rem', [bp.sm]: '1.5rem' } },
  body: { flex: 1, minHeight: { default: null, [bp.lg]: 0 } },
  fullLg: { height: { default: null, [bp.lg]: '100%' } },
  region: {
    paddingInline: 'var(--split-x)',
    paddingBlock: { default: '1rem', [bp.sm]: '1.5rem' },
    height: { default: null, [bp.lg]: '100%' },
    overflowY: { default: null, [bp.lg]: 'auto' },
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineOffset: { default: null, ':focus-visible': -2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  cont: { containerType: 'inline-size', maxWidth: 1440 },
  roles: { display: 'grid', gap: '1rem', gridTemplateColumns: { default: null, [c4xl]: 'repeat(3,minmax(0,1fr))' } },
  roleCard: { display: 'flex', flexDirection: 'column', gap: '0.75rem', borderRadius: r.card, borderWidth: 1, borderStyle: 'solid', borderColor: c.hairline, backgroundColor: 'var(--color-background-surface)', padding: '1rem' },
  roleHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
  roleDesc: { minHeight: { default: null, [c4xl]: '2rem' } },
  permList: { display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingTop: '0.75rem' },
  members: { marginTop: 'auto', display: 'flex', alignItems: 'center', gap: '0.5rem', paddingTop: '0.75rem' },
  stack: { display: 'flex' },
  ring: { borderRadius: r.pill, boxShadow: `0 0 0 2px ${c.bg}` },
  ringOverlap: { borderRadius: r.pill, boxShadow: `0 0 0 2px ${c.bg}`, marginInlineEnd: '-0.5rem' },
  filters: {
    display: 'grid', gap: '0.75rem',
    gridTemplateColumns: { default: 'repeat(1,minmax(0,1fr))', [cLg]: 'repeat(2,minmax(0,1fr))', [c4xl]: 'repeat(12,minmax(0,1fr))' },
  },
  fAksi: { gridColumn: { default: null, [c4xl]: 'span 4 / span 4' } },
  fAktor: { gridColumn: { default: null, [c4xl]: 'span 3 / span 3' } },
  fCari: { display: 'flex', alignItems: 'flex-end', gap: '0.5rem', gridColumn: { default: null, [cLg]: 'span 2 / span 2', [c4xl]: 'span 5 / span 5' } },
  wide: { display: { default: 'none', [c3xl]: 'block' } },
  narrow: { display: { default: 'flex', [c3xl]: 'none' }, flexDirection: 'column' },
  more: { display: 'flex', justifyContent: 'center', paddingTop: '0.25rem' },
})
