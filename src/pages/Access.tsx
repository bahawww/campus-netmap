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
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  Wrench,
} from '../icons'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Badge } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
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
import Shell from '../shell/Shell'
import { cx } from '../ui'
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
import { PERMS, ROLE, ROLES, toneVariant, usernameFrom, type Role } from '../account/roles'
import { SettingRow } from '../account/SettingRow'
import { relTime, time, dateTime } from '../format'
import { observe, overlay, runOptimistic, usePending } from '../pending'
import { applyUserOp, newUserRow, type UserPatch } from '../account/userOps'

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
    return { tone: 'success', icon: LogIn, label, isFail: false }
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
    <div className="@container min-w-0">
      <Card variant="transparent">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 @md:flex-row @md:items-start @md:justify-between @md:gap-3">
            <div className="flex min-w-0 flex-col">
              <h3 className="text-title font-title text-(--color-fg)">{title}</h3>
              {subtitle && <p className="line-clamp-2 text-caption text-(--color-muted)" title={subtitle}>{subtitle}</p>}
            </div>
            {meta && <div className="flex shrink-0 flex-wrap items-center gap-2">{meta}</div>}
          </div>
          {children}
        </div>
      </Card>
    </div>
  )
}

function InfoRow({ k, v, mono = false }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] items-baseline gap-x-4 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-caption text-(--color-muted)">{k}</dt>
      <dd className={cx('min-w-0 break-words text-body text-(--color-fg)', mono && 'font-mono')}>{v}</dd>
    </div>
  )
}

const TONE_FG: Record<Tone, string> = {
  success: 'text-(--color-success)',
  warning: 'text-(--color-warning)',
  error: 'text-(--color-error)',
  accent: 'text-(--color-accent)',
  neutral: 'text-(--color-muted)',
}

// Satu entri audit sebagai baris D4: ikon aksi di kolom lead, aksi sebagai judul, aktor · target · detail sebagai meta, waktu di kanan.
// Dipakai di Aktivitas terbaru (detail pengguna) dan di Log aktivitas saat wadah terlalu sempit untuk tabel.
function AuditRow({ x, refDate, actor = true }: { x: AuditEntry; refDate: string; actor?: boolean }) {
  const meta = actionMeta(x.action)
  const Icon = meta.icon
  const iso = new Date(x.t).toISOString()
  return (
    <ListRow
      as="li"
      className="py-2.5 first:pt-0 last:pb-0"
      lead={<Icon aria-hidden="true" className={cx('size-4 shrink-0', TONE_FG[meta.tone])} />}
      title={meta.label}
      emphasis={meta.isFail}
      meta={<Meta items={[actor && <span key="aktor" className="font-mono">{x.user ?? 'sistem'}</span>, x.target, x.detail]} />}
      trail={<time dateTime={iso} title={iso} className="text-caption text-(--color-muted)">{fmtAuditTime(x.t, refDate)}</time>}
    />
  )
}

// Kelola satu pengguna, di dalam kartu detail (satu-satunya render, jadi tiap form WebMCP ada sekali di DOM).
function UserManage({ u, self, onDone }: { u: AuditUser; self: boolean; onDone: () => void }) {
  const deleteRef = useRef<HTMLFormElement>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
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
    <div className="flex flex-col divide-rule">
      <SettingRow title="Peran" desc="Menentukan apa yang boleh dilakukan akun ini. Sesi aktifnya dimuat ulang dengan izin baru.">
        <form key={`${shownRole}:${roleOp?.id ?? ''}:${roleOp?.status ?? ''}`} onSubmit={submitRole} data-pending={roleOp?.status} className="flex flex-col gap-3" {...webmcpFormProps({ name: 'admin_set_user_role', description: "Change a user's role (viewer, editor, admin)." })}>
          {hidden('role')}
          <RolePicker defaultValue={shownRole} label={`Peran ${u.username}`} />
          <Button type="submit" size="sm" variant="secondary" label="Simpan peran" className="self-start" />
          {roleOp?.status === 'failed' && <p role="alert" className="text-caption text-(--color-error)">{roleOp.error}</p>}
        </form>
      </SettingRow>
      <SettingRow title="Kata sandi" desc="Atur kata sandi baru lalu berikan ke pemilik akun. Semua sesinya langsung berakhir.">
        <form onSubmit={submitReset} className="flex max-w-md flex-col gap-3" {...webmcpFormProps({ name: 'admin_reset_user_password', description: "Reset a user's password." })}>
          {hidden('pass')}
          <PasswordInput label="Kata sandi baru" name="pass" description="Minimal 8 karakter." generate autoComplete="new-password" error={passErr} />
          <Button type="submit" size="sm" label="Reset kata sandi" className="self-start" />
        </form>
      </SettingRow>
      <SettingRow
        title="Status akun"
        desc={u.disabled ? 'Akun ini tidak bisa masuk. Riwayat dan log auditnya tetap tersimpan.' : 'Nonaktifkan untuk memblokir login tanpa menghapus akun dan riwayatnya.'}
      >
        <form onSubmit={submit} className="flex flex-wrap items-center gap-3" {...webmcpFormProps({ name: 'admin_toggle_user_status', description: 'Enable or disable a user account.' })}>
          {hidden(u.disabled ? 'enable' : 'disable')}
          <Badge variant={u.disabled ? 'neutral' : 'success'} label={u.disabled ? 'Nonaktif' : 'Aktif'} />
          <Button type="submit" size="sm" label={u.disabled ? 'Aktifkan akun' : 'Nonaktifkan akun'} isDisabled={self} />
        </form>
      </SettingRow>
      <SettingRow title="Hapus pengguna" danger desc="Menghapus akun secara permanen. Tidak bisa dibatalkan.">
        <form ref={deleteRef} onSubmit={submit} {...webmcpFormProps({ name: 'admin_delete_user', description: 'Permanently delete a user account.' })}>
          {hidden('delete')}
          <Button variant="destructive" size="sm" label="Hapus pengguna" isDisabled={self} onClick={() => setConfirmDelete(true)} />
        </form>
        <AlertDialog
          isOpen={confirmDelete}
          onOpenChange={setConfirmDelete}
          title={`Hapus pengguna ${u.username}?`}
          description="Tidak bisa dibatalkan. Sesi pengguna ini ikut berakhir."
          actionLabel="Ya, hapus"
          cancelLabel="Batal"
          onAction={() => { setConfirmDelete(false); deleteRef.current?.requestSubmit() }}
        />
        {self && <p className="mt-2 text-caption text-(--color-subtle)">Akun Anda sendiri tidak bisa dinonaktifkan atau dihapus.</p>}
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
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col">
        <h2 id="tambah-pengguna-judul" className="text-title font-title text-(--color-fg)">Tambah pengguna</h2>
        <p className="text-caption text-(--color-muted)">Akun langsung bisa masuk. Berikan username dan kata sandi awal lewat jalur yang aman.</p>
      </div>
      <form
        onSubmit={onSubmit}
        className="flex max-w-xl flex-col gap-4"
        {...webmcpFormProps({ name: 'admin_add_user', description: 'Create a new user account with username, display name, role, and password.' })}
      >
        <input type="hidden" name="op" value="add" />
        <FormLayout>
          <TextInput
            label="Nama tampil"
            htmlName="name"
            size="sm"
            value={name}
            placeholder="mis. Rina Prasetyo"
            hasAutoFocus
            status={errs.name ? { type: 'error', message: errs.name } : undefined}
            onChange={(v) => { setName(v); if (!touched.current) setUsername(usernameFrom(v)) }}
          />
          <TextInput
            label="Username"
            htmlName="username"
            size="sm"
            value={username}
            description="Huruf, angka, titik, garis bawah, atau minus. 2 sampai 32 karakter."
            autoComplete="off"
            hasSpellCheck={false}
            controlClassName="font-mono"
            status={errs.username ? { type: 'error', message: errs.username } : undefined}
            onChange={(v) => { touched.current = true; setUsername(v) }}
          />
          <RolePicker defaultValue="editor" label="Peran pengguna baru" />
          <PasswordInput label="Kata sandi awal" name="pass" description="Minimal 8 karakter. Buat acak menyalin kata sandi ke clipboard." generate autoComplete="new-password" error={errs.pass} />
        </FormLayout>
        <div className="flex flex-wrap items-center gap-2 rule-t pt-4">
          <Button type="submit" variant="primary" size="sm" label="Tambah pengguna" />
          <Button variant="ghost" size="sm" label="Batal" onClick={onCancel} />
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
    <div className="flex w-full max-w-4xl flex-col gap-4 p-4 sm:p-6">
      <PageHeader
        as="h2"
        title={u.name}
        badge={
          <span className="flex items-center gap-2">
            <Badge variant="neutral" label={ROLE[u.role].label} />
            {u.disabled ? <Badge variant="neutral" label="Nonaktif" /> : null}
            {self && <Badge variant="neutral" label="Anda" />}
          </span>
        }
        subtitle={<span className="font-mono">@{u.username}</span>}
      />

      <Panel title="Akun">
        <dl className="flex flex-col divide-rule">
          <InfoRow k="Username" v={u.username} mono />
          <InfoRow k="Peran" v={ROLE[u.role].label} />
          <InfoRow k="Status" v={u.disabled ? 'Nonaktif, tidak bisa masuk' : 'Aktif'} />
          <InfoRow k="Dibuat" v={dateTime(u.created, { day: 'numeric', month: 'short', year: 'numeric' })} />
          <InfoRow k="Aktivitas terakhir" v={u.last ? fmtRelative(u.last, now) : 'Belum tercatat'} />
        </dl>
      </Panel>

      <Panel title="Izin" subtitle={ROLE[u.role].desc}>
        <ul className="flex flex-col gap-2">
          {PERMS.map((p) => {
            const ok = p.roles.includes(u.role)
            return (
              <li key={p.label} className={cx('grid grid-cols-[1rem_minmax(0,1fr)] gap-x-3 text-body', ok ? 'text-(--color-fg)' : 'text-(--color-subtle)')}>
                <span className="flex h-5 items-center">{ok ? <Check aria-hidden="true" className="size-4 text-(--color-success)" /> : <Minus aria-hidden="true" className="size-4" />}</span>
                <span>{p.label}<span className="sr-only">{ok ? ' (diizinkan)' : ' (tidak diizinkan)'}</span></span>
              </li>
            )
          })}
        </ul>
      </Panel>

      <Panel
        title="Aktivitas terbaru"
        subtitle="Dari log audit: masuk, perubahan akun, alarm, dan edit peta oleh pengguna ini."
        meta={<Button variant="ghost" size="sm" label="Lihat di log" endContent={<ArrowRight aria-hidden="true" className="size-4 shrink-0" />} href={`/akses?tab=log&aktor=${encodeURIComponent(u.username)}`} onClick={(e) => onLinkClick(e)} />}
      >
        {log.status === 'loading' ? (
          <ListSkeleton rows={3} label="Memuat aktivitas pengguna" />
        ) : log.status !== 'ready' ? (
          <EmptyState isCompact title="Log audit tidak tersedia" description="Aktivitas pengguna ikut log audit yang belum bisa dimuat. Buka tab Log aktivitas untuk mencoba lagi." />
        ) : recent.length === 0 ? (
          <EmptyState isCompact title="Belum ada aktivitas" description={`Tidak ada entri atas nama ${u.username} di ${log.items.length} entri terbaru yang dimuat.`} />
        ) : (
          <ul aria-label={`Aktivitas terbaru ${u.username}`} className="fade-in flex flex-col divide-rule">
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
            <time dateTime={iso} title={iso} className="whitespace-nowrap tabular-nums text-(--color-muted)">
              {fmtAuditTime(x.t, logRefDate)}
            </time>
          )
        },
      },
      {
        key: 'actor', width: { type: 'pixel', value: 128 },
        header: 'Aktor',
        renderCell: (x) => <span className="font-mono whitespace-nowrap text-(--color-fg)">{x.user ?? 'sistem'}</span>,
      },
      {
        key: 'action', width: { type: 'pixel', value: 208 },
        header: 'Aksi',
        renderCell: (x) => {
          const meta = actionMeta(x.action)
          const Icon = meta.icon
          return <Badge variant={toneVariant(meta.tone)} label={meta.label} icon={<Icon aria-hidden="true" className="size-4 shrink-0" />} />
        },
      },
      {
        key: 'target',
        header: 'Target',
        renderCell: (x) => <span className="break-words text-(--color-muted)">{x.target ?? '-'}</span>,
      },
      {
        key: 'detail',
        header: 'Detail',
        renderCell: (x) => <span className="break-words text-(--color-muted)">{x.detail ?? '-'}</span>,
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
  const usersHeader = (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-body font-title text-(--color-fg)">Daftar pengguna</span>
        {usersState.status === 'ready' && (
          // Jumlah per peran sudah di kontrol filter; yang tersisa hanya akun nonaktif (bila ada)
          <Meta className="shrink-0 tabular-nums" items={[disabledCount > 0 && `${disabledCount} nonaktif`, `${filteredUsers.length} dari ${users.length}`]} />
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
      <SegmentedControl label="Filter peran pengguna" value={userRole} onChange={(v) => setUserRole(v as 'semua' | Role)} layout="fill" size="sm">
        {/* Angka hanya tampil setelah daftar termuat, supaya "Semua 0" tidak terbaca kosong saat memuat (H24) */}
        <SegmentedControlItem value="semua" label={usersState.status === 'ready' ? `Semua ${users.length}` : 'Semua'} />
        {[...ROLES].reverse().map((r) => (
          <SegmentedControlItem key={r} value={r} label={usersState.status === 'ready' ? `${ROLE[r].label} ${users.filter((u) => u.role === r).length}` : ROLE[r].label} />
        ))}
      </SegmentedControl>
    </>
  )

  const usersList =
    usersState.status === 'loading' ? (
      <ListSkeleton label="Memuat daftar pengguna…" />
    ) : usersState.status === 'denied' ? (
      <div className="px-(--split-x) py-3">
        <EmptyState isCompact icon={<ShieldAlert className="size-5" />} title="Daftar pengguna khusus admin" description="Akun Anda tidak memiliki izin untuk membaca daftar pengguna." />
      </div>
    ) : usersState.status === 'error' ? (
      <div className="px-(--split-x) py-3">
        <Banner
          status="error"
          title="Gagal memuat daftar pengguna"
          description="Server tidak merespons /api/audit/users. Log aktivitas tetap dapat dibuka."
          endContent={<Button variant="secondary" size="sm" label="Coba lagi" onClick={retryUsers} />}
        />
      </div>
    ) : filteredUsers.length === 0 ? (
      <div className="px-(--split-x) py-3">
        <EmptyState
          isCompact
          title={users.length ? 'Pengguna tidak ditemukan' : 'Belum ada pengguna'}
          description={users.length ? 'Ubah kata kunci pencarian atau filter peran.' : 'Tambahkan akun lewat tombol Tambah pengguna.'}
          actions={users.length ? <Button variant="secondary" size="sm" label="Reset filter" onClick={resetUserFilters} /> : undefined}
        />
      </div>
    ) : (
      <div ref={listRef} role="listbox" aria-label="Daftar pengguna" onKeyDown={nav.onKeyDown} className="fade-in">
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
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={cx('truncate', u.disabled && 'text-(--color-muted)')}>{u.name}</span>
                    {u.username === myUsername && <Badge variant="neutral" label="Anda" />}
                  </span>
                }
                meta={
                  <>
                    <Meta className="font-mono" items={[`@${u.username}`]} />
                    {op?.status === 'failed' && <span role="alert" className="text-caption text-(--color-error)">{op.error}</span>}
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
    <div className="w-full max-w-4xl p-4 sm:p-6">
      <AddUser onDone={() => setAdding(false)} onCancel={() => setAdding(false)} refresh={retryUsers} />
    </div>
  ) : selUser ? (
    <UserDetail key={selUser.username} u={selUser} self={selUser.username === myUsername} now={usersAt} log={logState} onDone={retryUsers} />
  ) : user ? (
    <div className="w-full max-w-4xl p-4 sm:p-6">
      {usersState.status === 'ready' ? (
        <EmptyState
          title="Pengguna tidak ditemukan"
          description={`Tidak ada akun dengan username ${user}. Mungkin sudah dihapus.`}
          actions={<Button variant="secondary" label="Kembali ke daftar pengguna" onClick={closeDetail} />}
        />
      ) : usersState.status === 'loading' ? (
        <ListSkeleton rows={4} label="Memuat detail pengguna" />
      ) : (
        <EmptyState isCompact title="Detail tidak tersedia" description="Daftar pengguna belum bisa dimuat. Kembali ke daftar untuk mencoba lagi." />
      )}
    </div>
  ) : (
    <SplitEmpty figure="Lockers" label="Loker akun" title="Pilih pengguna" description="Pilih akun di daftar untuk melihat peran, izin, aktivitas, dan mengelolanya." />
  )

  return (
    <Shell crumbs={[{ label: 'NetTwin Kampus', href: '/' }, { label: 'Akses', href: user || adding ? `/akses${search}` : undefined }, ...(user && onUsers ? [{ label: selUser?.name ?? user }] : [])]} bleed="split">
      <div className="flex min-h-0 flex-col lg:h-full">
        {/* Di layar sempit, saat detail pengguna terbuka, kop disembunyikan supaya detail (dengan tombol kembali) memenuhi layar */}
        <SplitBand hideNarrow={showDetail}>
          <PageHeader
            density="compact"
            title="Akses"
            subtitle="Kelola siapa yang bisa masuk ke NetTwin dan apa yang boleh mereka ubah."
            // Tombol utama selalu tampil, juga di mobile dan saat daftar dimuat (M8); hanya hilang bila akun tidak berhak
            actions={usersState.status !== 'denied' && (
              <Button
                variant={adding ? 'secondary' : 'primary'}
                size="sm"
                label="Tambah pengguna"
                icon={<UserPlus aria-hidden="true" className="size-4 shrink-0" />}
                isDisabled={usersState.status !== 'ready'}
                aria-expanded={adding}
                onClick={() => { setTab('pengguna'); setAdding((v) => !v) }}
              />
            )}
          />

          {!bothDenied && failed24h > 0 && (
            <div role="status">
              <Banner
                status="warning"
                title={`${failed24h} percobaan masuk gagal dalam 24 jam terakhir.`}
                endContent={<Button variant="secondary" size="sm" label="Lihat di log" onClick={() => { setAksi('gagal'); setTab('log') }} />}
              />
            </div>
          )}

          {!bothDenied && (
            <TabList value={tab} onChange={(v) => setTab(v as AccessTab)} role="tablist">
              <Tab value="pengguna" label="Pengguna" icon={<Users aria-hidden="true" />} endContent={usersState.status === 'ready' ? <span className="tabular-nums text-(--color-muted)">{users.length}</span> : undefined} />
              <Tab value="peran" label="Peran" icon={<ShieldCheck aria-hidden="true" />} />
              <Tab value="log" label="Log aktivitas" icon={<History aria-hidden="true" />} />
            </TabList>
          )}
        </SplitBand>

        {bothDenied ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-(--split-x) py-4 sm:py-6">
            <EmptyState
              icon={<ShieldAlert className="size-6" />}
              title="Akses terbatas untuk admin"
              description="Daftar pengguna dan log audit keamanan hanya dapat dibuka oleh akun dengan peran Admin. Hubungi administrator jaringan bila memerlukan akses."
              actions={<Button href="/" variant="secondary" size="sm" label="Kembali ke Ringkasan" onClick={(e) => onLinkClick(e)} />}
            />
          </div>
        ) : (
          <div className="flex-1 lg:min-h-0">
            {/* M3: di bawah lg tanpa scroll bersarang, isi ikut scroll halaman. Tetap terpasang saat tab lain dibuka, supaya posisi gulir daftar terjaga */}
            <div className={cx('lg:h-full', !onUsers && 'hidden')}>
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
                className="px-(--split-x) py-4 lg:h-full lg:overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--color-accent) sm:py-6"
              >
                <div className="@container max-w-[1200px]">
                  {tab === 'peran' && (
                    <div className="grid gap-4 @4xl:grid-cols-3">
                      {ROLES.map((r) => {
                        const members = users.filter((u) => u.role === r)
                        return (
                          <section key={r} aria-labelledby={`peran-${r}`} className="flex flex-col gap-3 rounded-card border border-(--color-border) p-4">
                            <div className="flex items-center justify-between gap-2">
                              <h2 id={`peran-${r}`}>
                                <Badge variant="neutral" label={ROLE[r].label} />
                              </h2>
                              {usersState.status === 'ready' && <span className="text-caption text-(--color-muted) tabular-nums">{members.length} akun</span>}
                            </div>
                            <p className="text-caption text-(--color-muted) @4xl:min-h-8">{ROLE[r].desc}</p>
                            <ul className="flex flex-col gap-2 rule-t pt-3">
                              {PERMS.map((p) => {
                                const ok = p.roles.includes(r)
                                return (
                                  <li key={p.label} className={cx('grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2 text-caption', ok ? 'text-(--color-fg)' : 'text-(--color-subtle)')}>
                                    <span className="flex h-4 items-center">{ok ? <Check aria-hidden="true" className="size-4 text-(--color-success)" /> : <Minus aria-hidden="true" className="size-4" />}</span>
                                    <span>{p.label}<span className="sr-only">{ok ? ' (diizinkan)' : ' (tidak diizinkan)'}</span></span>
                                  </li>
                                )
                              })}
                            </ul>
                            {members.length > 0 && (
                              <div className="mt-auto flex items-center gap-2 rule-t pt-3">
                                <div className="flex -space-x-2">
                                  {members.slice(0, 5).map((u) => <Avatar key={u.id} name={u.name} seed={u.username} size="sm" className="rounded-full ring-2 ring-(--color-bg)" />)}
                                </div>
                                <span className="truncate text-caption text-(--color-muted)">{members.slice(0, 2).map((u) => u.name).join(', ')}{members.length > 2 ? ` +${members.length - 2}` : ''}</span>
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
                        <div className="flex flex-wrap items-center gap-2">
                          {logState.status === 'ready' && (
                            <span className="text-caption text-(--color-muted) tabular-nums">
                              {filteredLog.length} dari {logItems.length} entri
                            </span>
                          )}
                          <Button
                            variant="secondary"
                            size="sm"
                            label="Ekspor CSV log audit"
                            icon={<Download aria-hidden="true" className="size-4 shrink-0" />}
                            isLoading={exporting}
                            isDisabled={logState.status !== 'ready' || !filteredLog.length}
                            onClick={() => void handleExportCsv()}
                          />
                        </div>
                      }
                    >
                      {logState.status === 'loading' ? (
                        <TableSkeleton rows={6} cols={5} label="Memuat tabel log audit…" />
                      ) : logState.status === 'denied' ? (
                        <EmptyState
                          isCompact
                          icon={<ShieldAlert className="size-5" />}
                          title="Log audit khusus admin"
                          description="Akun Anda tidak memiliki izin untuk membaca log audit."
                        />
                      ) : logState.status === 'error' ? (
                        <Banner
                          status="error"
                          title="Gagal memuat log audit"
                          description="Server tidak merespons /api/audit. Data pengguna di atas tetap tersedia."
                          endContent={<Button variant="secondary" size="sm" label="Coba lagi" onClick={retryLog} />}
                        />
                      ) : (
                        <div className="flex flex-col gap-3">
                          {/* Bilah filter tersinkron URL (?aksi=&aktor=&cari=) */}
                          <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2 @4xl:grid-cols-12">
                            <div className="@4xl:col-span-4">
                              <Selector
                                label="Aksi"
                                value={aksi}
                                onChange={(v) => setAksi(v ?? 'semua')}
                                options={ACTION_OPTIONS}
                                hasSearch
                                searchPlaceholder="Cari aksi…"
                                size="sm"
                                width="100%"
                              />
                            </div>
                            <div className="@4xl:col-span-3">
                              <Selector
                                label="Aktor"
                                value={aktor}
                                onChange={(v) => setAktor(v ?? '')}
                                options={[{ value: '', label: 'Semua aktor' }, ...actorOptions.map((a) => ({ value: a, label: a }))]}
                                hasSearch
                                searchPlaceholder="Cari aktor…"
                                size="sm"
                                width="100%"
                              />
                            </div>
                            <div className="flex items-end gap-2 @lg:col-span-2 @4xl:col-span-5">
                              <div className="min-w-0 flex-1">
                                <TextInput
                                  type="search"
                                  label="Cari log audit"
                                  size="sm"
                                  placeholder="Cari aktor, aksi, target, atau detail…"
                                  value={cari}
                                  onChange={setCari}
                                  hasClear
                                />
                              </div>
                              {hasAuditFilter && (
                                <Button variant="ghost" size="sm" label="Reset" icon={<RotateCcw aria-hidden="true" className="size-4 shrink-0" />} onClick={resetAuditFilters} />
                              )}
                            </div>
                          </div>

                          {filteredLog.length === 0 ? (
                            <EmptyState
                              isCompact
                              title={hasAuditFilter ? 'Tidak ada log yang cocok' : 'Belum ada aktivitas tercatat'}
                              description={
                                hasAuditFilter
                                  ? 'Ubah filter aksi, aktor, atau kata kunci pencarian untuk melihat entri lain.'
                                  : 'Aktivitas login, perubahan akun, alarm, dan edit peta akan muncul di sini.'
                              }
                              actions={hasAuditFilter ? <Button variant="secondary" size="sm" label="Reset filter" onClick={resetAuditFilters} /> : undefined}
                            />
                          ) : (
                            <div className="fade-in">
                              <div className="hidden @3xl:block">
                                <Table data={filteredLog} idKey={(x) => x.seq} columns={auditColumns} density="compact" />
                              </div>
                              {/* Wadah sempit: satu baris D4 per entri, tanpa gulir horizontal */}
                              <ul aria-label="Log audit keamanan" className="flex flex-col divide-rule @3xl:hidden">
                                {filteredLog.map((x) => <AuditRow key={x.seq} x={x} refDate={logRefDate} />)}
                              </ul>
                            </div>
                          )}

                          {logState.hasMore && (
                            <div className="flex justify-center pt-1">
                              <Button variant="secondary" size="sm" label="Muat log lebih lama" isLoading={logState.loadingMore} onClick={() => void loadMoreLog()} />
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
