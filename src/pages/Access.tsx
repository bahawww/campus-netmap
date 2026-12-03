// Akses: tab Pengguna berupa panel terbelah (kiri daftar /api/audit/users, kanan detail pengguna terpilih: akun, izin, aktivitas terbaru, kelola via /api/users;
// seleksi di URL /akses/:username). Tab Peran dan Log aktivitas (/api/audit) tetap selebar halaman: loading/error terpisah, filter URL, ekspor CSV.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  AlertOctagon,
  AlertTriangle,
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
import { useMe } from '../collab'
import { authed } from '../live'
import { csvCell } from '../report'
import { navigate, onLinkClick, useQueryState, useRoute, userPath } from '../router'
import { useSplitNav } from '../splitNav'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { buttonCls } from '../components/ui/buttonStyles'
import { DataTable, type DataColumn } from '../components/ui/DataTable'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { InlineConfirm } from '../components/ui/InlineConfirm'
import { Field, Input, SearchInput, Select } from '../components/ui/Field'
import { TableSkeleton } from '../components/ui/Skeleton'
import { ListSkeleton, SplitOption, SplitPane } from '../components/ui/SplitPane'
import { PageHeader } from '../components/ui/PageHeader'
import { Segmented } from '../components/ui/Segmented'
import { TabPanel, Tabs } from '../components/ui/Tabs'
import { toast } from '../components/ui/Toast'
import { Card, InfoRow } from '../formwork/ui'
import type { Tone } from '../formwork/styles'
import { webmcpFormProps } from '../webmcp'
import { Avatar } from '../account/Avatar'
import { PasswordInput } from '../account/PasswordInput'
import { RolePicker } from '../account/RolePicker'
import { PERMS, ROLE, ROLES, usernameFrom, type Role } from '../account/roles'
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
interface AuditEntry {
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
  'alarm.ack': 'Ack alarm',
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

// Kelola satu pengguna, di dalam kartu detail (satu-satunya render, jadi tiap form WebMCP ada sekali di DOM).
function UserManage({ u, self, onDone }: { u: AuditUser; self: boolean; onDone: () => void }) {
  const deleteRef = useRef<HTMLFormElement>(null)
  const submit = (e: FormEvent<HTMLFormElement>) => submitUserForm(e, onDone)
  const roleOp = usePending((s) => s.ops.filter((o) => o.kind === 'peran' && (o.patch as UserPatch).username === u.username).at(-1))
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
    <div className="flex flex-col divide-y divide-(--color-border)">
      <SettingRow title="Peran" desc="Menentukan apa yang boleh dilakukan akun ini. Sesi aktifnya dimuat ulang dengan izin baru.">
        <form key={u.role} onSubmit={submitRole} data-pending={roleOp?.status} className="flex flex-col gap-3" {...webmcpFormProps({ name: 'admin_set_user_role', description: "Change a user's role (viewer, editor, admin)." })}>
          {hidden('role')}
          <RolePicker defaultValue={u.role} label={`Peran ${u.username}`} />
          <Button type="submit" size="sm" variant="secondary" className="self-start">Simpan peran</Button>
          {roleOp?.status === 'failed' && <p role="alert" className="text-caption text-(--color-error)">{roleOp.error}</p>}
        </form>
      </SettingRow>
      <SettingRow title="Kata sandi" desc="Atur sandi baru lalu berikan ke pemilik akun. Semua sesinya langsung berakhir.">
        <form onSubmit={submit} className="flex max-w-md flex-col gap-3" {...webmcpFormProps({ name: 'admin_reset_user_password', description: "Reset a user's password." })}>
          {hidden('pass')}
          <Field label="Sandi baru" hint="Minimal 8 karakter.">
            <PasswordInput name="pass" generate autoComplete="new-password" required />
          </Field>
          <Button type="submit" size="sm" className="self-start">Reset sandi</Button>
        </form>
      </SettingRow>
      <SettingRow
        title="Status akun"
        desc={u.disabled ? 'Akun ini tidak bisa masuk. Riwayat dan log auditnya tetap tersimpan.' : 'Nonaktifkan untuk memblokir login tanpa menghapus akun dan riwayatnya.'}
      >
        <form onSubmit={submit} className="flex flex-wrap items-center gap-3" {...webmcpFormProps({ name: 'admin_toggle_user_status', description: 'Enable or disable a user account.' })}>
          {hidden(u.disabled ? 'enable' : 'disable')}
          {u.disabled ? <Badge tone="neutral" dot>Nonaktif</Badge> : <Badge tone="success" dot>Aktif</Badge>}
          <Button type="submit" size="sm" disabled={self}>{u.disabled ? 'Aktifkan akun' : 'Nonaktifkan akun'}</Button>
        </form>
      </SettingRow>
      <SettingRow title="Hapus pengguna" danger desc="Menghapus akun secara permanen. Tidak bisa dibatalkan.">
        <form ref={deleteRef} onSubmit={submit} {...webmcpFormProps({ name: 'admin_delete_user', description: 'Permanently delete a user account.' })}>
          {hidden('delete')}
          <InlineConfirm
            label="Hapus pengguna"
            question={`Hapus pengguna ${u.username}?`}
            body="Tidak bisa dibatalkan. Sesi pengguna ini ikut berakhir."
            confirmText="Ya, hapus"
            danger
            size="sm"
            disabled={self}
            onConfirm={() => deleteRef.current?.requestSubmit()}
          />
        </form>
        {self && <p className="mt-2 text-caption text-(--color-subtle)">Akun Anda sendiri tidak bisa dinonaktifkan atau dihapus.</p>}
      </SettingRow>
    </div>
  )
}

// Form tambah pengguna: tampil di panel detail (bukan dialog). Username diisi otomatis dari nama sampai diubah manual.
function AddUser({ onDone, onCancel, refresh }: { onDone: () => void; onCancel: () => void; refresh: () => void }) {
  const userRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const touched = useRef(false)
  useEffect(() => nameRef.current?.focus(), [])
  return (
    <section
      aria-labelledby="tambah-pengguna-judul"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel() } }}
      className="rounded-card bg-(--color-surface) p-4 md:p-6"
    >
      <div className="mb-5 flex flex-col gap-1">
        <h2 id="tambah-pengguna-judul" className="text-body font-title text-(--color-fg)">Tambah pengguna</h2>
        <p className="text-caption text-(--color-muted)">Akun langsung bisa masuk. Berikan username dan sandi awal lewat jalur yang aman.</p>
      </div>
      <form
        onSubmit={(e) => submitAdd(e, onDone, refresh)}
        className="grid gap-4 md:grid-cols-2"
        {...webmcpFormProps({ name: 'admin_add_user', description: 'Create a new user account with username, display name, role, and password.' })}
      >
        <input type="hidden" name="op" value="add" />
        <Field label="Nama tampil">
          <Input
            ref={nameRef}
            size="sm"
            name="name"
            maxLength={60}
            required
            placeholder="mis. Rina Prasetyo"
            onChange={(e) => { if (!touched.current && userRef.current) userRef.current.value = usernameFrom(e.target.value) }}
          />
        </Field>
        <Field label="Username" hint="Huruf, angka, titik, garis bawah, atau minus. 2 sampai 32 karakter.">
          <Input ref={userRef} size="sm" name="username" autoComplete="off" spellCheck={false} required pattern="[A-Za-z0-9._\-]{2,32}" className="font-mono" onChange={() => { touched.current = true }} />
        </Field>
        <div className="flex flex-col gap-1 md:col-span-2">
          <span className="text-caption font-title text-(--color-muted)">Peran</span>
          <RolePicker defaultValue="editor" label="Peran pengguna baru" />
        </div>
        <Field label="Sandi awal" hint="Minimal 8 karakter. Buat acak menyalin sandi ke clipboard." className="md:col-span-2 md:max-w-md">
          <PasswordInput name="pass" generate autoComplete="new-password" required />
        </Field>
        <div className="flex flex-wrap justify-end gap-2 border-t border-(--color-border) pt-4 md:col-span-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Batal</Button>
          <Button type="submit" variant="primary" size="sm">Tambah pengguna</Button>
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
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-4 p-4 sm:p-6">
      <PageHeader
        as="h2"
        title={u.name}
        badge={
          <span className="flex items-center gap-2">
            <Badge tone={ROLE[u.role].tone}>{ROLE[u.role].label}</Badge>
            {u.disabled ? <Badge tone="neutral" dot>Nonaktif</Badge> : null}
            {self && <Badge>Anda</Badge>}
          </span>
        }
        subtitle={<span className="font-mono">@{u.username}</span>}
      />

      <Card variant="plain" title="Akun">
        <dl className="flex flex-col">
          <InfoRow k="Username" v={u.username} mono />
          <InfoRow k="Peran" v={ROLE[u.role].label} />
          <InfoRow k="Status" v={u.disabled ? 'Nonaktif, tidak bisa masuk' : 'Aktif'} />
          <InfoRow k="Dibuat" v={dateTime(u.created, { day: 'numeric', month: 'short', year: 'numeric' })} />
          <InfoRow k="Aktivitas terakhir" v={u.last ? fmtRelative(u.last, now) : 'Belum tercatat'} />
        </dl>
      </Card>

      <Card variant="plain" title="Izin" subtitle={ROLE[u.role].desc}>
        <ul className="flex flex-col gap-2">
          {PERMS.map((p) => {
            const ok = p.roles.includes(u.role)
            return (
              <li key={p.label} className={cx('flex items-start gap-2 text-body', ok ? 'text-(--color-fg)' : 'text-(--color-subtle)')}>
                {ok ? <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-(--color-success)" /> : <Minus aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
                <span>{p.label}<span className="sr-only">{ok ? ' (diizinkan)' : ' (tidak diizinkan)'}</span></span>
              </li>
            )
          })}
        </ul>
      </Card>

      <Card
        variant="plain"
        title="Aktivitas terbaru"
        subtitle="Dari log audit: masuk, perubahan akun, alarm, dan edit peta oleh pengguna ini."
        meta={
          <a
            href={`/akses?tab=log&aktor=${encodeURIComponent(u.username)}`}
            onClick={(e) => onLinkClick(e)}
            className="inline-flex min-h-11 items-center rounded-chip text-(--color-accent) hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) pointer-fine:min-h-8"
          >
            Lihat di log
          </a>
        }
      >
        {log.status === 'loading' ? (
          <ListSkeleton rows={3} label="Memuat aktivitas pengguna" />
        ) : log.status !== 'ready' ? (
          <EmptyState compact title="Log audit tidak tersedia" description="Aktivitas pengguna ikut log audit yang belum bisa dimuat. Buka tab Log aktivitas untuk mencoba lagi." />
        ) : recent.length === 0 ? (
          <EmptyState compact title="Belum ada aktivitas" description={`Tidak ada entri atas nama ${u.username} di ${log.items.length} entri terbaru yang dimuat.`} />
        ) : (
          <ul aria-label={`Aktivitas terbaru ${u.username}`} className="flex flex-col">
            {recent.map((x) => {
              const meta = actionMeta(x.action)
              const Icon = meta.icon
              const iso = new Date(x.t).toISOString()
              const more = [x.target, x.detail].filter(Boolean).join(' · ')
              return (
                <li key={x.seq} className="flex flex-col gap-1 border-b border-(--color-border) py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone={meta.tone} size="sm">
                      <Icon aria-hidden="true" className="size-4 shrink-0" />
                      <span>{meta.label}</span>
                    </Badge>
                    <time dateTime={iso} title={iso} className="text-caption tabular-nums text-(--color-muted)">{fmtAuditTime(x.t, refDate)}</time>
                  </span>
                  {more && <span className="break-words text-caption text-(--color-muted)">{more}</span>}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card variant="plain" title="Kelola akun" subtitle="Ubah peran, atur ulang kata sandi, nonaktifkan, atau hapus akun ini.">
        <UserManage u={u} self={self} onDone={onDone} />
      </Card>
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
  const blob = new Blob(['\ufeff' + [head, ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' })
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

  const auditColumns = useMemo<readonly DataColumn<AuditEntry>[]>(
    () => [
      {
        key: 'time',
        header: 'Waktu',
        muted: true,
        cell: (x) => {
          const iso = new Date(x.t).toISOString()
          return (
            <time dateTime={iso} title={iso} className="whitespace-nowrap tabular-nums">
              {fmtAuditTime(x.t, logRefDate)}
            </time>
          )
        },
      },
      {
        key: 'actor',
        header: 'Aktor',
        mono: true,
        cell: (x) => <span className="whitespace-nowrap text-(--color-fg)">{x.user ?? 'sistem'}</span>,
      },
      {
        key: 'action',
        header: 'Aksi',
        cell: (x) => {
          const meta = actionMeta(x.action)
          const Icon = meta.icon
          return (
            <Badge tone={meta.tone}>
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              <span>{meta.label}</span>
            </Badge>
          )
        },
      },
      {
        key: 'target',
        header: 'Target',
        muted: true,
        cell: (x) => <span className="break-words">{x.target ?? '-'}</span>,
      },
      {
        key: 'detail',
        header: 'Detail',
        muted: true,
        cell: (x) => <span className="break-words">{x.detail ?? '-'}</span>,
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

  const usersHeader = (
    <>
      <SearchInput
        aria-label="Cari pengguna"
        placeholder="Cari nama atau username…"
        value={userSearch}
        onChange={(e) => setUserSearch(e.target.value)}
        onClear={() => setUserSearch('')}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); nav.focusList() } }}
      />
      <div className="max-w-full scroll-fade-x">
        <Segmented
          label="Filter peran pengguna"
          value={userRole}
          onChange={setUserRole}
          options={[
            { value: 'semua', label: <span>Semua <span className="tabular-nums opacity-70">{users.length}</span></span> },
            ...[...ROLES].reverse().map((r) => ({
              value: r,
              label: <span>{ROLE[r].label} <span className="tabular-nums opacity-70">{users.filter((u) => u.role === r).length}</span></span>,
            })),
          ]}
        />
      </div>
      {usersState.status === 'ready' && (
        <p className="text-caption text-(--color-muted) tabular-nums">
          {filteredUsers.length} dari {users.length} akun, {users.filter((u) => u.role === 'admin' && !u.disabled).length} admin aktif, {users.filter((u) => u.disabled).length} nonaktif
        </p>
      )}
    </>
  )

  const usersList =
    usersState.status === 'loading' ? (
      <ListSkeleton label="Memuat daftar pengguna…" />
    ) : usersState.status === 'denied' ? (
      <div className="p-3">
        <EmptyState compact icon={<ShieldAlert className="size-5" />} title="Daftar pengguna khusus admin" description="Akun Anda tidak memiliki izin untuk membaca daftar pengguna." />
      </div>
    ) : usersState.status === 'error' ? (
      <div className="p-3">
        <ErrorState title="Gagal memuat daftar pengguna" description="Server tidak merespons /api/audit/users. Log aktivitas tetap dapat dibuka." onRetry={retryUsers} />
      </div>
    ) : filteredUsers.length === 0 ? (
      <div className="p-3">
        <EmptyState
          compact
          title={users.length ? 'Pengguna tidak ditemukan' : 'Belum ada pengguna'}
          description={users.length ? 'Ubah kata kunci pencarian atau filter peran.' : 'Tambahkan akun lewat tombol Tambah pengguna.'}
          actionLabel={users.length ? 'Reset filter' : undefined}
          onAction={users.length ? resetUserFilters : undefined}
        />
      </div>
    ) : (
      <div ref={listRef} role="listbox" aria-label="Daftar pengguna" onKeyDown={nav.onKeyDown}>
        {filteredUsers.map((u) => (
          <SplitOption key={u.username} id={u.username} href={hrefOf(u.username)} selected={u.username === user && !adding} tabbable={u.username === nav.tabbableId}>
            <span className="flex items-center gap-3" data-pending={userOp(u.username)?.status}>
              <Avatar name={u.name} seed={u.username} size="sm" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex min-w-0 items-center gap-2">
                  <span className={cx('truncate text-body font-title', u.disabled ? 'text-(--color-muted)' : 'text-(--color-fg)')}>{u.name}</span>
                  {u.username === myUsername && <Badge size="sm">Anda</Badge>}
                </span>
                <span className="truncate font-mono text-caption text-(--color-muted)">@{u.username}</span>
                {userOp(u.username)?.status === 'failed' && <span role="alert" className="text-caption text-(--color-error)">{userOp(u.username)?.error}</span>}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <Badge tone={ROLE[u.role].tone} size="sm">{ROLE[u.role].label}</Badge>
                {u.disabled ? <Badge tone="neutral" size="sm" dot>Nonaktif</Badge> : <span className="text-caption text-(--color-muted)">{u.last ? fmtRelative(u.last, usersAt) : 'Belum tercatat'}</span>}
              </span>
            </span>
          </SplitOption>
        ))}
      </div>
    )

  const usersDetail = adding ? (
    <div className="mx-auto w-full max-w-[960px] p-4 sm:p-6">
      <AddUser onDone={() => setAdding(false)} onCancel={() => setAdding(false)} refresh={retryUsers} />
    </div>
  ) : selUser ? (
    <UserDetail key={selUser.username} u={selUser} self={selUser.username === myUsername} now={usersAt} log={logState} onDone={retryUsers} />
  ) : user ? (
    <div className="mx-auto w-full max-w-[960px] p-4 sm:p-6">
      {usersState.status === 'ready' ? (
        <EmptyState
          title="Pengguna tidak ditemukan"
          description={`Tidak ada akun dengan username ${user}. Mungkin sudah dihapus.`}
          action={<Button variant="secondary" onClick={closeDetail}>Kembali ke daftar pengguna</Button>}
        />
      ) : usersState.status === 'loading' ? (
        <ListSkeleton rows={4} label="Memuat detail pengguna" />
      ) : (
        <EmptyState compact title="Detail tidak tersedia" description="Daftar pengguna belum bisa dimuat. Kembali ke daftar untuk mencoba lagi." />
      )}
    </div>
  ) : (
    <div className="flex h-full items-center justify-center p-6">
      <EmptyState
        align="center"
        icon={<Users aria-hidden="true" className="size-6" />}
        title="Pilih pengguna"
        description="Pilih akun di daftar untuk melihat peran, izin, aktivitas, dan mengelolanya. Tekan J dan K atau tombol panah untuk berpindah."
        className="max-w-md"
      />
    </div>
  )

  return (
    <Shell crumbs={[{ label: 'NetTwin Kampus', href: '/' }, { label: 'Akses', href: user || adding ? `/akses${search}` : undefined }, ...(user && onUsers ? [{ label: selUser?.name ?? user }] : [])]} bleed="split">
      <div className="flex h-full min-h-0 flex-col">
        {/* Di layar sempit, saat detail pengguna terbuka, kop disembunyikan supaya detail (dengan tombol kembali) memenuhi layar */}
        <div className={cx('flex shrink-0 flex-col gap-3 border-b border-(--color-border) px-4 pt-3 sm:px-6', bothDenied && 'pb-3', showDetail && 'max-lg:hidden')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-col">
              <h1 className="text-title font-title text-(--color-fg)">Akses</h1>
              <p className="text-caption text-(--color-muted)">Kelola siapa yang bisa masuk ke NetTwin dan apa yang boleh mereka ubah.</p>
            </div>
            {usersState.status === 'ready' && (
              <Button
                variant={adding ? 'secondary' : 'primary'}
                size="sm"
                className="pointer-coarse:min-h-11"
                icon={<UserPlus aria-hidden="true" className="size-4 shrink-0" />}
                aria-expanded={adding}
                onClick={() => { setTab('pengguna'); setAdding((v) => !v) }}
              >
                Tambah pengguna
              </Button>
            )}
          </div>

          {!bothDenied && failed24h > 0 && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-(--color-error)/30 bg-(--color-surface-error) px-4 py-2">
              <span className="flex items-center gap-3 text-body text-(--color-fg)">
                <ShieldAlert aria-hidden="true" className="size-4 shrink-0 text-(--color-error)" />
                <span><span className="font-title tabular-nums">{failed24h}</span> percobaan masuk gagal dalam 24 jam terakhir.</span>
              </span>
              <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => { setAksi('gagal'); setTab('log') }}>Lihat di log</Button>
            </div>
          )}

          {!bothDenied && (
            <Tabs
              value={tab}
              onChange={setTab}
              label="Bagian akses"
              variant="underline"
              idPrefix="akses"
              items={[
                { id: 'pengguna', label: 'Pengguna', icon: <Users aria-hidden="true" className="size-4 shrink-0" />, badge: usersState.status === 'ready' ? users.length : undefined },
                { id: 'peran', label: 'Peran', icon: <ShieldCheck aria-hidden="true" className="size-4 shrink-0" /> },
                { id: 'log', label: 'Log aktivitas', icon: <History aria-hidden="true" className="size-4 shrink-0" /> },
              ]}
            />
          )}
        </div>

        {bothDenied ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            <EmptyState
              icon={<ShieldAlert className="size-6" />}
              title="Akses terbatas untuk admin"
              description="Daftar pengguna dan log audit keamanan hanya dapat dibuka oleh akun dengan peran Admin. Hubungi administrator jaringan bila memerlukan akses."
              action={
                <a href="/" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
                  Kembali ke Ringkasan
                </a>
              }
            />
          </div>
        ) : (
          <div className="min-h-0 flex-1">
            <TabPanel id="pengguna" value={tab} idPrefix="akses" className="h-full">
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
            </TabPanel>
            {tab !== 'pengguna' && (
              <div
                role="region"
                aria-label={tab === 'peran' ? 'Peran dan izin' : 'Log aktivitas'}
                tabIndex={0}
                className="h-full overflow-y-auto p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--color-accent) sm:p-6"
              >
                <div className="mx-auto max-w-[1200px]">
            <TabPanel id="peran" value={tab} idPrefix="akses" className="grid gap-4 md:grid-cols-3">
              {ROLES.map((r) => {
                const members = users.filter((u) => u.role === r)
                return (
                  <section key={r} aria-labelledby={`peran-${r}`} className="flex flex-col gap-4 rounded-card border border-(--color-border) p-5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 id={`peran-${r}`} className="flex items-center gap-2 text-body font-title text-(--color-fg)">
                        <Badge tone={ROLE[r].tone} size="sm">{ROLE[r].label}</Badge>
                      </h2>
                      {usersState.status === 'ready' && <span className="text-caption text-(--color-muted) tabular-nums">{members.length} akun</span>}
                    </div>
                    <p className="text-caption text-(--color-muted)">{ROLE[r].desc}</p>
                    <ul className="flex flex-col gap-2 border-t border-(--color-border) pt-4">
                      {PERMS.map((p) => {
                        const ok = p.roles.includes(r)
                        return (
                          <li key={p.label} className={cx('flex items-start gap-2 text-caption', ok ? 'text-(--color-fg)' : 'text-(--color-subtle)')}>
                            {ok ? <Check aria-hidden="true" className="mt-px size-4 shrink-0 text-(--color-success)" /> : <Minus aria-hidden="true" className="mt-px size-4 shrink-0" />}
                            <span>{p.label}<span className="sr-only">{ok ? ' (diizinkan)' : ' (tidak diizinkan)'}</span></span>
                          </li>
                        )
                      })}
                    </ul>
                    {members.length > 0 && (
                      <div className="mt-auto flex items-center gap-2 border-t border-(--color-border) pt-4">
                        <div className="flex -space-x-2">
                          {members.slice(0, 5).map((u) => <Avatar key={u.id} name={u.name} seed={u.username} size="sm" className="ring-2 ring-(--color-bg)" />)}
                        </div>
                        <span className="truncate text-caption text-(--color-muted)">{members.slice(0, 2).map((u) => u.name).join(', ')}{members.length > 2 ? ` +${members.length - 2}` : ''}</span>
                      </div>
                    )}
                  </section>
                )
              })}
            </TabPanel>
            <TabPanel id="log" value={tab} idPrefix="akses" className="flex flex-col gap-4">
            <Card
              variant="plain"
              title="Log audit"
              subtitle="Catatan aktivitas masuk, perubahan akun, versi peta, alarm, pemeliharaan, dan backup."
              meta={
                <div className="flex flex-wrap items-center gap-2">
                  {logState.status === 'ready' && (
                    <span className="tabular-nums">
                      {filteredLog.length} dari {logItems.length} entri
                    </span>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Download aria-hidden="true" className="size-4 shrink-0" />}
                    loading={exporting}
                    disabled={logState.status !== 'ready' || !filteredLog.length}
                    onClick={() => void handleExportCsv()}
                  >
                    Ekspor CSV log audit
                  </Button>
                </div>
              }
            >
              {logState.status === 'loading' ? (
                <TableSkeleton rows={6} cols={5} label="Memuat tabel log audit…" />
              ) : logState.status === 'denied' ? (
                <EmptyState
                  compact
                  icon={<ShieldAlert className="size-5" />}
                  title="Log audit khusus admin"
                  description="Akun Anda tidak memiliki izin untuk membaca log audit."
                />
              ) : logState.status === 'error' ? (
                <ErrorState
                  title="Gagal memuat log audit"
                  description="Server tidak merespons /api/audit. Data pengguna di atas tetap tersedia."
                  onRetry={retryLog}
                />
              ) : (
                <div className="flex flex-col gap-3">
                  {/* Bilah filter tersinkron URL (?aksi=&aktor=&cari=) */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-12">
                    <div className="lg:col-span-4">
                      <Select
                        size="sm"
                        aria-label="Filter aksi audit"
                        value={aksi}
                        onChange={(e) => setAksi(e.target.value)}
                        className="w-full"
                      >
                        <optgroup label="Kelompok aksi">
                          {ACTION_GROUPS.map((g) => (
                            <option key={g.value} value={g.value}>{g.label}</option>
                          ))}
                        </optgroup>
                        <optgroup label="Aksi spesifik">
                          {Object.entries(ACTION).map(([code, label]) => (
                            <option key={code} value={code}>{label} ({code})</option>
                          ))}
                        </optgroup>
                      </Select>
                    </div>
                    <div className="lg:col-span-3">
                      <Select
                        size="sm"
                        aria-label="Filter aktor audit"
                        value={aktor}
                        onChange={(e) => setAktor(e.target.value)}
                        className="w-full"
                      >
                        <option value="">Semua aktor</option>
                        {actorOptions.map((a) => (
                          <option key={a} value={a}>{a}</option>
                        ))}
                      </Select>
                    </div>
                    <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-5">
                      <SearchInput
                        size="sm"
                        aria-label="Cari log audit"
                        placeholder="Cari aktor, aksi, target, atau detail…"
                        value={cari}
                        onChange={(e) => setCari(e.target.value)}
                        onClear={() => setCari('')}
                        className="min-w-0 flex-1"
                      />
                      {hasAuditFilter && (
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<RotateCcw aria-hidden="true" className="size-4 shrink-0" />}
                          onClick={resetAuditFilters}
                        >
                          Reset
                        </Button>
                      )}
                    </div>
                  </div>

                  <DataTable
                    caption="Tabel log audit keamanan"
                    density="compact"
                    stickyHeader
                    columns={auditColumns}
                    rows={filteredLog}
                    rowKey={(x) => String(x.seq)}
                    minWidth="min-w-[680px]"
                    empty={
                      <EmptyState
                        compact
                        title={hasAuditFilter ? 'Tidak ada log yang cocok' : 'Belum ada aktivitas tercatat'}
                        description={
                          hasAuditFilter
                            ? 'Ubah filter aksi, aktor, atau kata kunci pencarian untuk melihat entri lain.'
                            : 'Aktivitas login, perubahan akun, alarm, dan edit peta akan muncul di sini.'
                        }
                        actionLabel={hasAuditFilter ? 'Reset filter' : undefined}
                        onAction={hasAuditFilter ? resetAuditFilters : undefined}
                      />
                    }
                    mobileCard={(x) => {
                      const meta = actionMeta(x.action)
                      const Icon = meta.icon
                      const iso = new Date(x.t).toISOString()
                      return (
                        <div className="flex flex-col gap-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Badge tone={meta.tone} size="sm">
                              <Icon aria-hidden="true" className="size-4 shrink-0" />
                              <span>{meta.label}</span>
                            </Badge>
                            <time dateTime={iso} title={iso} className="text-caption text-(--color-muted) tabular-nums">
                              {fmtAuditTime(x.t, logRefDate)}
                            </time>
                          </div>
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-body">
                            <span className="font-mono text-caption font-title text-(--color-fg)">{x.user ?? 'sistem'}</span>
                            {x.target && <span className="break-words text-caption text-(--color-muted)">{x.target}</span>}
                          </div>
                          {x.detail && <p className="break-words text-caption text-(--color-muted)">{x.detail}</p>}
                        </div>
                      )
                    }}
                  />

                  {logState.hasMore && (
                    <div className="flex justify-center pt-1">
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={logState.loadingMore}
                        onClick={() => void loadMoreLog()}
                      >
                        Muat log lebih lama
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </Card>
            </TabPanel>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Shell>
  )
}
