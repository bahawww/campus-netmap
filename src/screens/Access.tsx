// Akses: tab Pengguna berupa panel terbelah (kiri daftar /api/audit/users, kanan detail pengguna terpilih: akun, izin, aktivitas terbaru;
// kelola lewat dialog ke /api/users; seleksi di URL /akses/:username). Tab Peran = tangga peran + matriks izin (hanya baca).
// Tab Log aktivitas (/api/audit) = daftar per hari dengan baris yang bisa dibuka, filter di URL, ekspor CSV.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Copy,
  Download,
  Eye,
  History,
  KeyRound,
  Lock,
  LogIn,
  Minus,
  MoreHorizontal,
  PencilRuler,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash,
  UserPlus,
  UserRound,
  Users,
  Wrench,
  X,
} from '../icons'
import { BottomSheet, Button, CheckboxInput, Dialog, DropdownMenu, EmptyState, IconButton, SegmentedControl, SegmentedControlItem, Selector, Skeleton, StatusDot, Tab, TabList, TextInput } from '../ui'
import { useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { authed } from '../live'
import { csvCell } from '../report'
import { AUDIT_ACTION, auditAction, auditKind, auditVerb, type AuditKind } from '../auditLabels'
import { navigate, onLinkClick, useQueryState, useRoute, userPath, withViewTransition } from '../router'
import { useKept } from '../menuMemory'
import { useSplitNav } from '../splitNav'
import { usePhone } from '../shell/phone'
import Shell, { PhoneBack } from '../shell/Shell'
import { SplitEmpty } from '../components/SplitPane'
import { PageHeader } from '../components/PageHeader'
import { Notice } from '../components/Notice'
import { TableSkeleton } from '../components/Skeletons'
import { toast } from '../toast'
import { webmcpFormProps } from '../webmcp'
import { Avatar } from '../account/Avatar'
import { PasswordInput } from '../account/PasswordInput'
import { firstInvalid, newPassError, userErrors, type UserErrs } from '../account/validate'
import { RolePicker } from '../account/RolePicker'
import { ownPerms, permGroup, ROLE_GIST } from '../account/rolePerms'
import { PERMS, ROLE, ROLES, randomPassword, usernameFrom, type Role } from '../account/roles'
import { relTime, time, dateTime } from '../format'
import { observe, overlay, runOptimistic, usePending } from '../pending'
import { CAMPUS } from '../labels'
import { useDetailFade } from './alarmParts'
import { applyUserOp, newUserRow, type UserPatch } from '../account/userOps'
import { EmptyFigure } from '../components/EmptyFigure'
import { DataState } from '../components/DataState'
import { cn } from '../ui/cn'

interface AuditUser {
  id: number
  username: string
  name: string
  role: Role
  disabled: number
  created: number
  last: number | null
  allowedBuildings?: string[] | null
}
interface SiteSettings {
  campusName: string
  shortName: string
  slaTarget: number
  librenmsUrlTemplate?: string
  backupUrlTemplate?: string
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
  | { status: 'ready'; items: AuditEntry[]; at: number; hari: Range; hasMore: boolean; loadingMore: boolean }
type LogReady = Extract<LogState, { status: 'ready' }>

const PAGE_LIMIT = 200
const DAY_MS = 86_400_000

// Data terakhir selama dokumen ini terbuka: kunjungan ulang tanpa kerangka, lalu disegarkan di belakang. Dikosongkan saat server
// menjawab 403 dan setelah aksi kelola akun. Keluar dan ganti akun memuat ulang dokumen penuh, jadi tidak menyeberang ke akun lain.
const kept: { users: Extract<UsersState, { status: 'ready' }> | null; log: LogReady | null; site: SiteSettings | null } = { users: null, log: null, site: null }

type AccessTab = 'pengguna' | 'peran' | 'log' | 'pengaturan'
const TABS: readonly AccessTab[] = ['pengguna', 'peran', 'log', 'pengaturan']

// Rentang log (hari). Masa simpan log aktivitas = 180 hari (server/audit.ts KEEP_DAYS = 180).
type Range = '7' | '30' | '90' | '180'
const RANGES: readonly Range[] = ['7', '30', '90', '180']
const RANGE_LABEL: Record<Range, string> = { '7': '7 hari', '30': '30 hari', '90': '90 hari', '180': '180 hari' }

// Chip filter desktop = jenis log (kolom Jenis, hi-fi 18 Des): Semua, Akses, Alarm, Peta, Backup. Kelompok lain (gagal, masuk
// dan sandi, pengguna) tetap sah lewat URL ?aksi= dan pemilih jenis di ponsel; saat aktif tampil sebagai chip tambahan.
const ACTION_GROUPS = [
  { value: 'semua', label: 'Semua jenis', chip: 'Semua' },
  { value: 'akses', label: 'Akses (masuk, sandi, pengguna)', chip: 'Akses' },
  { value: 'gagal', label: 'Hanya gagal (keamanan & backup)', chip: 'Gagal' },
  { value: 'keamanan', label: 'Masuk, keluar, & kata sandi', chip: 'Masuk dan sandi' },
  { value: 'pengguna', label: 'Pengelolaan pengguna', chip: 'Pengguna' },
  { value: 'peta', label: 'Peta, denah, & versi', chip: 'Peta' },
  { value: 'alarm', label: 'Alarm', chip: 'Alarm' },
  { value: 'backup', label: 'Backup', chip: 'Backup' },
] as const
const CHIP_GROUPS: readonly string[] = ['semua', 'akses', 'alarm', 'peta', 'backup']

// Pilihan filter aksi (Selector di layar sempit): kelompok dulu, lalu aksi spesifik
const ACTION_OPTIONS = [
  ...ACTION_GROUPS.map((g) => ({ value: g.value, label: g.label })),
  ...Object.entries(AUDIT_ACTION).map(([code, label]) => ({ value: code, label: `${label} (${code})` })),
]

function fmtAuditTime(t: number, refDateStr: string) {
  return new Date(t).toDateString() === refDateStr ? time(t) : dateTime(t)
}

function actionMeta(action: string): { icon: typeof LogIn; label: string; isFail: boolean } {
  const label = auditAction(action)
  if (action === 'login.gagal' || action === 'backup.gagal') return { icon: AlertOctagon, label, isFail: true }
  if (action.startsWith('pengguna.')) return { icon: Users, label, isFail: false }
  if (action.startsWith('alarm.')) return { icon: AlertTriangle, label, isFail: false }
  if (action.startsWith('maintenance.')) return { icon: Wrench, label, isFail: false }
  if (action === 'sandi.ganti') return { icon: KeyRound, label, isFail: false }
  if (action === 'login' || action === 'logout') return { icon: LogIn, label, isFail: false }
  return { icon: History, label, isFail: false }
}

function matchesActionFilter(action: string, filter: string): boolean {
  if (!filter || filter === 'semua') return true
  if (filter === 'akses') return auditKind(action) === 'Akses'
  if (filter === 'gagal') return action === 'login.gagal' || action === 'backup.gagal'
  if (filter === 'keamanan') return action === 'login' || action === 'login.gagal' || action === 'logout' || action === 'sandi.ganti'
  if (filter === 'pengguna') return action.startsWith('pengguna.')
  if (filter === 'peta') return action.startsWith('peta.') || action.startsWith('denah.') || action.startsWith('versi.')
  if (filter === 'alarm') return action.startsWith('alarm.') || action.startsWith('maintenance.')
  if (filter === 'backup') return action === 'backup' || action === 'backup.gagal'
  return action === filter
}

/** Halaman pertama log yang baru + halaman lebih lama yang sudah dimuat, asal keduanya bersambung (tanpa celah entri). */
export function mergeLog(prev: LogReady | null, rows: AuditEntry[], at: number, hari: Range): LogReady {
  const oldest = rows.at(-1)?.seq
  const hasMore = rows.length >= PAGE_LIMIT
  if (hasMore && prev?.hari === hari && oldest !== undefined && prev.items.some((x) => x.seq === oldest)) {
    return { ...prev, items: [...rows, ...prev.items.filter((x) => x.seq < oldest)], at }
  }
  return { status: 'ready', items: rows, at, hari, hasMore, loadingMore: false }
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

// Tambah pengguna: dialog tutup dan baris langsung tampil. Sandi hanya dibawa closure kirim, tidak masuk patch store.
function submitAdd(e: FormEvent<HTMLFormElement>, onDone: () => void, refresh: () => void) {
  e.preventDefault()
  const body = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
  const patch: UserPatch = { username: body.username, name: body.name, role: body.role as UserPatch['role'] }
  runOptimistic({
    kind: 'tambah',
    target: 'pengguna',
    domain: 'users',
    patch,
    send: async (k) => { const r = await postUser(body, k); setTimeout(refresh); return r }, // refresh setelah op ditandai terkirim
    landed: (s: { users?: { username: string }[] }) => Array.isArray(s?.users) && s.users.some((u) => u.username === patch.username),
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

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name

// Tag statis peran (hi-fi .tag.line): radius 4, tinggi 20, garis emphasized, 12/500 sekunder. Netral untuk semua peran.
function RoleTag({ role, muted }: { role: Role; muted?: boolean }) {
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center rounded-badge border border-line-strong px-2 text-caption font-emphasis whitespace-nowrap', muted ? 'text-fg-subtle' : 'text-fg-muted')}>
      {ROLE[role].label}
    </span>
  )
}

// Tag jenis log (Akses, Alarm, ...): isian muted, radius 4, tinggi 20, 12/500
function KindTag({ kind }: { kind: AuditKind }) {
  return <span className="inline-flex h-5 shrink-0 items-center rounded-badge bg-surface-subtle px-2 text-caption font-emphasis text-fg-muted whitespace-nowrap">{kind}</span>
}

// Tautan teks aksen (Ubah peran, Semua di Log aktivitas): 13 di desktop, garis bawah saat hover, offset 4
function TextLink({ children, onClick, href, size = 'caption' }: { children: ReactNode; onClick?: () => void; href?: string; size?: 'caption' | 'body' }) {
  const cls = cn('inline-flex shrink-0 items-center gap-1 rounded-badge text-interactive cursor-pointer hover:underline underline-offset-4 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive', size === 'body' ? 'text-body' : 'text-caption')
  return href
    ? <a href={href} onClick={(e) => onLinkClick(e)} className={cls}>{children}</a>
    : <button type="button" onClick={onClick} className={cls}>{children}</button>
}

// Dialog di layar lebar (480, di atas scrim, padding 24), lembar bawah 85svh di ponsel. Kop: judul 16/500, keterangan 13, tombol tutup 32.
function Modal({ label, title, subtitle, isOpen, onOpenChange, children }: {
  label: string
  title: ReactNode
  subtitle?: ReactNode
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  const phone = usePhone()
  const head = (
    <div className="flex items-start gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="text-body font-emphasis text-fg">{title}</h2>
        {subtitle && <p className="text-caption text-fg-muted">{subtitle}</p>}
      </div>
      {!phone && <IconButton size="sm" variant="ghost" label="Tutup" icon={<X aria-hidden="true" size={16} className="shrink-0" />} onClick={() => onOpenChange(false)} />}
    </div>
  )
  if (phone) {
    return (
      <BottomSheet label={label} isOpen={isOpen} onOpenChange={onOpenChange} height="85svh">
        <div className="flex flex-col gap-4">{head}{children}</div>
      </BottomSheet>
    )
  }
  return (
    <Dialog label={label} isOpen={isOpen} onOpenChange={onOpenChange} width={480}>
      <div className="flex max-h-svh flex-col gap-5 overflow-y-auto p-6">{head}{children}</div>
    </Dialog>
  )
}

// Kaki dialog: Batal + aksi utama rata kanan, jarak 8; di ponsel keduanya sama lebar (tinggi 48)
function ModalFooter({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-end gap-2 pt-1 phone:nm-fill-kids">{children}</div>
}

// Kop isian (label 13/500) dengan catatan kanan opsional ("Bisa diubah nanti", 13 sekunder)
function FieldHead({ label, note }: { label: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-caption font-emphasis text-fg">{label}</span>
      {note && <span className="text-caption text-fg-muted">{note}</span>}
    </div>
  )
}

// Daftar dampak ganti peran: izin yang didapat (+ tinta), yang hilang (merah), dan yang tetap tidak bisa (minus abu, peran pemiliknya di kanan)
function RoleImpact({ from, to, who }: { from: Role; to: Role; who: string }) {
  const has = (r: Role, p: (typeof PERMS)[number]) => p.roles.includes(r)
  const gained = PERMS.filter((p) => has(to, p) && !has(from, p))
  const lost = PERMS.filter((p) => has(from, p) && !has(to, p))
  const still = PERMS.filter((p) => !has(to, p) && !has(from, p))
  const minRole = (p: (typeof PERMS)[number]) => ROLES.find((r) => has(r, p)) ?? 'admin'
  const Item = ({ sign, label, note, tone }: { sign: 'plus' | 'minus' | 'none'; label: string; note?: string; tone?: 'lost' }) => (
    <li className={cn('flex min-h-8 items-center gap-3 text-body', sign === 'none' ? 'text-fg-muted' : tone === 'lost' ? 'text-status-danger' : 'text-fg')}>
      <span aria-hidden="true" className={cn('flex size-5 shrink-0 items-center justify-center rounded-full', sign === 'plus' && 'bg-action text-on-action', sign === 'minus' && 'bg-status-danger text-on-action', sign === 'none' && 'bg-surface-subtle text-fg-muted')}>
        {sign === 'plus' ? <Plus aria-hidden="true" size={12} className="shrink-0" /> : <Minus aria-hidden="true" size={12} className="shrink-0" />}
      </span>
      <span className="min-w-0 flex-1">{label}</span>
      {note && <span className="shrink-0 text-caption text-fg-muted">{note}</span>}
    </li>
  )
  if (from === to) return <p className="text-caption text-fg-muted">Pilih peran lain untuk melihat dampaknya.</p>
  const head = 'pb-1 text-caption font-emphasis text-fg-muted'
  return (
    <div className="flex flex-col gap-5">
      {gained.length > 0 && (
        <section aria-label="Izin baru" className="flex flex-col">
          <p className={head}>{who} jadi bisa ({gained.length})</p>
          <ul className="flex flex-col">{gained.map((p) => <Item key={p.label} sign="plus" label={p.label} />)}</ul>
        </section>
      )}
      {lost.length > 0 && (
        <section aria-label="Izin yang hilang" className="flex flex-col">
          <p className={head}>{who} tidak lagi bisa ({lost.length})</p>
          <ul className="flex flex-col">{lost.map((p) => <Item key={p.label} sign="minus" tone="lost" label={p.label} />)}</ul>
        </section>
      )}
      {still.length > 0 && (
        <section aria-label="Tetap tidak bisa" className="flex flex-col">
          <p className={head}>Tetap tidak bisa</p>
          <ul className="flex flex-col">{still.map((p) => <Item key={p.label} sign="none" label={p.label} note={ROLE[minRole(p)].label} />)}</ul>
        </section>
      )}
    </div>
  )
}

// Kotak info netral (bukan status, hi-fi .ctx): ikon 16 tersier + teks 13 sekunder di atas latar muted, radius 8, padding 12
function InfoBox({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-inset bg-surface-subtle p-3 text-caption text-fg-muted">
      <span className="flex h-5 shrink-0 items-center text-fg-muted"><CircleAlert aria-hidden="true" size={16} className="shrink-0" /></span>
      <p className="min-w-0">{children}</p>
    </div>
  )
}

const NO_BUILDINGS: readonly { id: string; name: string }[] = []
type ManageDialog = 'peran' | 'sandi' | 'status' | 'hapus' | 'gedung' | null

// Kelola satu pengguna: lima dialog (peran, gedung untuk editor, sandi, status, hapus).
// Tiap dialog memegang satu form WebMCP; dirender sekali di detail pengguna, jadi tiap form ada paling banyak sekali di DOM.
function UserManage({ u, self, dialog, setDialog, onDone, onDeleted }: { u: AuditUser; self: boolean; dialog: ManageDialog; setDialog: (d: ManageDialog) => void; onDone: () => void; onDeleted: () => void }) {
  const phone = usePhone()
  const btn = phone ? 'lg' : 'md'
  const buildings = useDataStore((s) => s.data?.buildings) ?? NO_BUILDINGS
  const [picked, setPicked] = useState<Role | null>(null)
  const [pickedBuildings, setPickedBuildings] = useState<string[]>(() => u.allowedBuildings ?? [])
  const [savingBuildings, setSavingBuildings] = useState(false)
  useEffect(() => {
    if (dialog === 'gedung') setPickedBuildings(u.allowedBuildings ?? [])
  }, [dialog, u.allowedBuildings])
  const close = () => { setPicked(null); setDialog(null) }
  const closeDone = () => { close(); onDone() }
  const submit = (e: FormEvent<HTMLFormElement>) => submitUserForm(e, closeDone)
  const submitDelete = (e: FormEvent<HTMLFormElement>) => submitUserForm(e, () => { close(); onDeleted() })
  const toggleBuilding = (id: string, checked: boolean) => {
    setPickedBuildings((prev) => (checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id)))
  }
  const saveBuildings = async (e: FormEvent) => {
    e.preventDefault()
    if (savingBuildings) return
    setSavingBuildings(true)
    try {
      const r = authed(await fetch('/api/users', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ op: 'allowedBuildings', id: u.id, allowedBuildings: pickedBuildings }),
      }))
      const j = (await r.json().catch(() => null)) as { ok?: boolean; message?: string; error?: string } | null
      if (!r.ok || j?.ok === false) {
        toast.error(j?.message ?? j?.error ?? `Gagal menyimpan akses gedung (HTTP ${r.status}).`)
        return
      }
      toast.success(j?.message ?? 'Akses gedung diperbarui.')
      closeDone()
    } catch {
      toast.error('Gagal menghubungi server.')
    } finally {
      setSavingBuildings(false)
    }
  }
  const [passErr, setPassErr] = useState<string>()
  // Sandi baru divalidasi dulu; salah isi tidak mengirim request
  const submitReset = (e: FormEvent<HTMLFormElement>) => {
    const err = newPassError(String(new FormData(e.currentTarget).get('pass') ?? ''))
    setPassErr(err)
    if (err) { e.preventDefault(); return (e.currentTarget.elements.namedItem('pass') as HTMLInputElement | null)?.focus() }
    submit(e)
  }
  const roleOp = usePending((s) => s.ops.filter((o) => o.kind === 'peran' && (o.patch as UserPatch).username === u.username).at(-1))
  const shownRole = roleOp?.status === 'pending' ? (roleOp.patch as UserPatch).role : u.role
  const nextRole = picked ?? shownRole // pilihan di dialog; kembali ke peran sekarang tiap dialog ditutup
  // Peran langsung berganti (optimistic); gagal = kembali ke peran server, alasan lewat toast dan di baris daftar
  const submitRole = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const role = new FormData(e.currentTarget).get('role') as UserPatch['role']
    const { username, id } = u
    runOptimistic({
      kind: 'peran',
      target: 'pengguna',
      domain: 'users',
      patch: { username, role },
      send: async (k) => { const r = await postUser({ op: 'role', id: String(id), role }, k); setTimeout(onDone); return r },
      landed: (s: { users?: { username: string; role: string }[] }) => Array.isArray(s?.users) && s.users.some((x) => x.username === username && x.role === role),
    })
    close()
  }
  const hidden = (op: string) => (
    <>
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="id" value={u.id} />
    </>
  )
  const who = firstName(u.name)
  const changed = nextRole !== shownRole
  return (
    <>
      <Modal
        label={`Ubah peran ${u.username}`}
        title={changed ? `Jadikan ${who} ${ROLE[nextRole].label}?` : `Ubah peran ${who}`}
        subtitle={<>{u.name}, <span className="tabular-nums">@{u.username}</span></>}
        isOpen={dialog === 'peran'}
        onOpenChange={(o) => { if (!o) close() }}
      >
        <form onSubmit={submitRole} className="flex flex-col gap-5" {...webmcpFormProps({ name: 'admin_set_user_role', description: "Change a user's role (viewer, editor, admin)." })}>
          {hidden('role')}
          <div className="flex flex-col gap-2">
            <FieldHead label="Peran baru" />
            <RolePicker value={nextRole} onChange={setPicked} label={`Peran ${u.username}`} />
          </div>
          {changed && (
            <div className="flex items-center gap-3" aria-label={`${ROLE[shownRole].label} menjadi ${ROLE[nextRole].label}`}>
              <span className="inline-flex h-8 items-center rounded-pill border border-line-strong px-3 text-caption font-emphasis text-fg-muted">{ROLE[shownRole].label}</span>
              <ArrowRight aria-hidden="true" size={16} className="shrink-0 text-fg-muted" />
              <span className="inline-flex h-8 items-center rounded-pill border border-action bg-action px-3 text-caption font-emphasis text-on-action">{ROLE[nextRole].label}</span>
            </div>
          )}
          <RoleImpact from={shownRole} to={nextRole} who={who} />
          <InfoBox>Berlaku saat {who} memuat ulang halaman. Perubahan tercatat di <span className="font-emphasis text-fg">Log aktivitas</span> atas nama Anda.</InfoBox>
          <ModalFooter>
            <Button size={btn} variant="secondary" label="Batal" onClick={close} />
            <Button type="submit" size={btn} variant="primary" label={changed ? `Jadikan ${ROLE[nextRole].label}` : 'Simpan peran'} isDisabled={!changed} />
          </ModalFooter>
        </form>
      </Modal>

      <Modal
        label={`Reset kata sandi ${u.username}`}
        title={`Reset kata sandi ${who}`}
        subtitle="Atur kata sandi baru lalu berikan ke pemilik akun lewat jalur yang aman. Semua sesinya langsung berakhir."
        isOpen={dialog === 'sandi'}
        onOpenChange={(o) => { if (!o) { setPassErr(undefined); close() } }}
      >
        <form onSubmit={submitReset} className="flex flex-col gap-5" {...webmcpFormProps({ name: 'admin_reset_user_password', description: "Reset a user's password." })}>
          {hidden('pass')}
          <PasswordInput size="md" label="Kata sandi baru" name="pass" description="Minimal 8 karakter." generate autoComplete="new-password" error={passErr} />
          <ModalFooter>
            <Button size={btn} variant="secondary" label="Batal" onClick={close} />
            <Button type="submit" size={btn} variant="primary" label="Reset kata sandi" />
          </ModalFooter>
        </form>
      </Modal>

      <Modal
        label={u.disabled ? `Aktifkan ${u.username}` : `Nonaktifkan ${u.username}`}
        title={u.disabled ? `Aktifkan ${who}?` : `Nonaktifkan ${who}?`}
        subtitle={u.disabled ? 'Akun ini bisa masuk lagi dengan kata sandinya yang sekarang.' : 'Login diblokir tanpa menghapus akun. Riwayat dan log auditnya tetap tersimpan.'}
        isOpen={dialog === 'status'}
        onOpenChange={(o) => { if (!o) close() }}
      >
        <form onSubmit={submit} className="flex flex-col gap-5" {...webmcpFormProps({ name: 'admin_toggle_user_status', description: 'Enable or disable a user account.' })}>
          {hidden(u.disabled ? 'enable' : 'disable')}
          <ModalFooter>
            <Button size={btn} variant="secondary" label="Batal" onClick={close} />
            <Button type="submit" size={btn} variant={u.disabled ? 'primary' : 'destructive'} label={u.disabled ? 'Aktifkan akun' : 'Nonaktifkan akun'} isDisabled={self} />
          </ModalFooter>
        </form>
      </Modal>

      <Modal
        label={`Hapus pengguna ${u.username}?`}
        title={`Hapus ${who}?`}
        subtitle={<>Akun <span className="tabular-nums">@{u.username}</span> dihapus permanen dan tidak bisa dibatalkan. Sesi pengguna ini ikut berakhir.</>}
        isOpen={dialog === 'hapus'}
        onOpenChange={(o) => { if (!o) close() }}
      >
        <form onSubmit={submitDelete} className="flex flex-col gap-5" {...webmcpFormProps({ name: 'admin_delete_user', description: 'Permanently delete a user account.' })}>
          {hidden('delete')}
          <ModalFooter>
            <Button size={btn} variant="secondary" label="Batal" onClick={close} />
            <Button type="submit" size={btn} variant="destructive" label="Ya, hapus" holdToConfirm isDisabled={self} />
          </ModalFooter>
        </form>
      </Modal>

      <Modal
        label={`Akses gedung ${u.username}`}
        title={`Akses gedung untuk ${who}`}
        subtitle="Kosongkan semua centang agar editor bisa mengedit seluruh gedung kampus."
        isOpen={dialog === 'gedung'}
        onOpenChange={(o) => { if (!o) close() }}
      >
        <form onSubmit={(e) => void saveBuildings(e)} className="flex flex-col gap-5">
          {buildings.length === 0 ? (
            <p className="text-caption text-fg-muted">Belum ada gedung pada data peta.</p>
          ) : (
            <div className="flex max-h-64 flex-col gap-3 overflow-y-auto rounded-inset border border-line bg-surface-subtle p-3">
              {buildings.map((b) => (
                <CheckboxInput
                  key={b.id}
                  label={b.name.trim() || b.id}
                  value={pickedBuildings.includes(b.id)}
                  onChange={(on) => toggleBuilding(b.id, on)}
                />
              ))}
            </div>
          )}
          <ModalFooter>
            <Button size={btn} variant="secondary" label="Batal" onClick={close} />
            <Button type="submit" size={btn} variant="primary" label="Simpan akses gedung" isLoading={savingBuildings} isDisabled={savingBuildings} />
          </ModalFooter>
        </form>
      </Modal>
    </>
  )
}

// Isian sandi sementara: dibuat acak saat dialog dibuka, terlihat (bukan titik) supaya bisa dibacakan, Salin + Buat ulang.
function TempPassword({ error }: { error?: string }) {
  const [value, setValue] = useState(() => randomPassword())
  const copy = () => {
    if (!value) return
    navigator.clipboard?.writeText(value).then(() => toast.success('Kata sandi sementara disalin'), () => toast.info('Salin manual kata sandi sementara sebelum menyimpan.'))
  }
  return (
    <div className="flex flex-col gap-2">
      <TextInput
        label="Kata sandi sementara"
        size="md"
        htmlName="pass"
        value={value}
        onChange={setValue}
        description="Minimal 8 karakter. Berikan ke pengguna lewat jalur yang aman."
        autoComplete="off"
        hasSpellCheck={false}
        controlClassName="tabular-nums slashed-zero"
        status={error ? { type: 'error', message: error } : undefined}
      />
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" label="Salin" icon={<Copy aria-hidden="true" size={16} className="shrink-0" />} isDisabled={!value} onClick={copy} />
        <Button size="sm" variant="ghost" label="Buat ulang" icon={<RefreshCw aria-hidden="true" size={16} className="shrink-0" />} onClick={() => setValue(randomPassword())} />
      </div>
    </div>
  )
}

// Form tambah pengguna (isi dialog/lembar bawah). Username diisi otomatis dari nama sampai diubah manual.
export function AddUser({ onDone, onCancel, refresh }: { onDone: () => void; onCancel: () => void; refresh: () => void }) {
  const phone = usePhone()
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
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-5"
      {...webmcpFormProps({ name: 'admin_add_user', description: 'Create a new user account with username, display name, role, and password.' })}
    >
      <input type="hidden" name="op" value="add" />
      <TextInput
        label="Nama tampil"
        size="md"
        htmlName="name"
        value={name}
        hasAutoFocus
        status={errs.name ? { type: 'error', message: errs.name } : undefined}
        onChange={(v) => { setName(v); if (!touched.current) setUsername(usernameFrom(v)) }}
      />
      <TextInput
        label="Username"
        size="md"
        htmlName="username"
        value={username}
        description="Huruf, angka, titik, garis bawah, atau minus. Tidak bisa diubah setelah dibuat."
        autoComplete="off"
        hasSpellCheck={false}
        startIcon={<span aria-hidden="true" className="text-body text-fg-muted">@</span>}
        status={errs.username ? { type: 'error', message: errs.username } : undefined}
        onChange={(v) => { touched.current = true; setUsername(v) }}
      />
      <div className="flex flex-col gap-2">
        <FieldHead label="Peran" note="Bisa diubah nanti" />
        <RolePicker defaultValue="viewer" label="Peran pengguna baru" />
      </div>
      <TempPassword error={errs.pass} />
      <ModalFooter>
        <Button size={phone ? 'lg' : 'md'} variant="secondary" label="Batal" onClick={onCancel} />
        <Button type="submit" size={phone ? 'lg' : 'md'} variant="primary" label={phone ? 'Tambah' : 'Tambah pengguna'} />
      </ModalFooter>
    </form>
  )
}

// Kalimat satu entri log: aktor (nama tampil bila dikenal) + kata kerja + target. Detail ada di baris yang dibuka.
function Sentence({ x, names, actor = true }: { x: AuditEntry; names: Map<string, string>; actor?: boolean }) {
  const fail = x.action === 'login.gagal' || x.action === 'backup.gagal'
  const who = x.user ? (names.get(x.user) ?? x.user) : 'Sistem'
  const verb = auditVerb(x.action)
  const target = x.target ? (names.get(x.target) ?? x.target) : null
  const head = actor ? null : verb.charAt(0).toUpperCase() + verb.slice(1)
  return (
    <span className="min-w-0 text-fg">
      {actor && <span className="font-emphasis">{who}</span>}
      {actor ? ' ' : ''}
      <span className={cn(fail && 'text-status-danger')}>{head ?? verb}</span>
      {target && <> <span className="font-emphasis">{target}</span></>}
    </span>
  )
}

// Fakta akun yang diturunkan dari log audit yang termuat (terbaru dulu): masuk terakhir + IP, asal sandi, dan pembuat akun.
// Log hanya memuat halaman terbaru; fakta yang tidak ada di sana ditulis "tidak tercatat", bukan ditebak.
function accountFacts(u: AuditUser, log: LogState) {
  const items = log.status === 'ready' ? log.items : []
  const login = items.find((x) => x.action === 'login' && x.user === u.username)
  // Sandi terakhir: diganti sendiri, direset admin, atau sandi awal dari admin saat akun dibuat (yang terbaru menang)
  const pass = items.find((x) => (x.action === 'sandi.ganti' && x.user === u.username) || ((x.action === 'pengguna.sandi' || x.action === 'pengguna.tambah') && x.target === u.username))
  const made = items.find((x) => x.action === 'pengguna.tambah' && x.target === u.username)
  return { login, pass, made, ready: log.status === 'ready' }
}

const shortDate = (t: number) => dateTime(t, { day: 'numeric', month: 'short' })

const DETAIL_CELL = 'flex min-h-12 min-w-0 items-center justify-between gap-4 rule-b @xl:min-h-0 @xl:flex-col @xl:items-stretch @xl:justify-start @xl:gap-1 @xl:py-3 @xl:odd:pr-6 @xl:even:pl-6 @xl:even:rule-l'

const USER_SKEL_ROWS: readonly [string, string][] = [
  ['56%', '40%'],
  ['48%', '36%'],
  ['64%', '44%'],
  ['52%', '38%'],
  ['60%', '42%'],
]

function UsersListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col">
      {USER_SKEL_ROWS.map(([nameW, userW], i) => (
        <div
          key={nameW}
          className={cn(
            'flex min-h-16 items-center gap-3 py-3 lg:pr-4 lg:pl-5',
            i < USER_SKEL_ROWS.length - 1 && 'rule-b',
          )}
        >
          <div className="inline-flex shrink-0 overflow-hidden rounded-full">
            <Skeleton width={32} height={32} radius={0} index={i} />
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex h-5 items-center"><Skeleton width={nameW} height={16} radius={1} index={i} /></div>
            <div className="flex h-4 items-center"><Skeleton width={userW} height={12} radius={1} index={i} /></div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <div className="inline-flex overflow-hidden rounded-badge"><Skeleton width={52} height={20} radius={0} index={i} /></div>
            <div className="flex h-4 items-center"><Skeleton width={76} height={12} radius={1} index={i} /></div>
          </div>
          <div aria-hidden="true" className="size-5 shrink-0 lg:hidden" />
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  )
}

function ActivityRowsSkeleton({ rows = 3, label }: { rows?: number; label?: string }) {
  const widths = ['48%', '36%', '44%', '32%', '40%']
  return (
    <div role={label ? 'status' : undefined} aria-label={label} className="flex flex-col">
      {widths.slice(0, rows).map((w, i) => (
        <div key={w} className={cn('flex min-h-10 items-center gap-3', i > 0 && 'rule-t')}>
          <div className="inline-flex shrink-0 overflow-hidden rounded-full"><Skeleton width={16} height={16} radius={0} index={i} /></div>
          <div className="flex w-30 shrink-0 items-center"><Skeleton width={48} height={12} radius={1} index={i} /></div>
          <div className="flex min-w-0 flex-1 items-center"><Skeleton width={w} height={12} radius={1} index={i} /></div>
        </div>
      ))}
      {label && <span className="sr-only">{label}</span>}
    </div>
  )
}

const DETAIL_SKEL_CELLS: readonly [number, number][] = [
  [64, 104],
  [40, 64],
  [44, 56],
  [88, 128],
  [40, 120],
  [44, 96],
]

function UserDetailSkeleton({ phone }: { phone: boolean }) {
  const av = phone ? 56 : 48
  return (
    <div role="status" aria-label="Memuat detail pengguna" className="@container flex flex-1 flex-col">
      <div className="flex items-center gap-4 lg:px-6 lg:pt-6">
        <div className="inline-flex shrink-0 overflow-hidden rounded-full">
          <Skeleton width={av} height={av} radius={0} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex h-8 items-center"><Skeleton width={144} height={24} radius={1} /></div>
          <div className="flex h-4 items-center"><Skeleton width={192} height={12} radius={1} index={1} /></div>
        </div>
        {!phone && (
          <div className="flex shrink-0 items-center gap-2">
            <div className="inline-flex overflow-hidden rounded-pill"><Skeleton width={112} height={32} radius={0} /></div>
            <div className="inline-flex overflow-hidden rounded-pill"><Skeleton width={32} height={32} radius={0} /></div>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2 pt-6 lg:px-6">
        <div className="flex h-5 items-center"><Skeleton width={48} height={16} radius={1} index={1} /></div>
        <div className="grid grid-cols-1 rule-t @xl:grid-cols-2">
          {DETAIL_SKEL_CELLS.map(([dtW, ddW], i) => (
            <div key={i} className={DETAIL_CELL}>
              <div className="flex h-5 shrink-0 items-center @xl:h-4"><Skeleton width={dtW} height={12} radius={1} index={i % 3} /></div>
              <div className="flex h-5 items-center"><Skeleton width={ddW} height={16} radius={1} index={i % 3} /></div>
            </div>
          ))}
        </div>
      </div>

      {phone ? (
        <div className="flex flex-col gap-2 pt-6">
          <div className="grid grid-cols-2 gap-2">
            <div className="inline-flex h-ctl overflow-hidden rounded-pill"><Skeleton width="100%" height="100%" radius={0} index={3} /></div>
            <div className="inline-flex h-ctl overflow-hidden rounded-pill"><Skeleton width="100%" height="100%" radius={0} index={3} /></div>
          </div>
          <div className="inline-flex h-ctl overflow-hidden rounded-pill"><Skeleton width="100%" height="100%" radius={0} index={4} /></div>
        </div>
      ) : (
        <div className="flex flex-col gap-2 px-6 pt-6 pb-4 max-lg:px-0">
          <div className="flex items-center justify-between gap-4">
            <div className="flex h-5 items-center"><Skeleton width={128} height={16} radius={1} index={2} /></div>
            <div className="flex h-4 items-center"><Skeleton width={144} height={12} radius={1} index={2} /></div>
          </div>
          <ActivityRowsSkeleton rows={3} />
        </div>
      )}

      {!phone && (
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2 pr-4 pl-6 rule-t max-lg:px-0">
          <div className="flex h-4 items-center"><Skeleton width={240} height={12} radius={1} index={4} /></div>
          <div className="inline-flex overflow-hidden rounded-pill"><Skeleton width={132} height={32} radius={0} index={4} /></div>
        </div>
      )}
      <span className="sr-only">Memuat detail pengguna</span>
    </div>
  )
}

function FieldSkeleton({ labelWidth, hasHint = false, index = 0 }: { labelWidth: number; hasHint?: boolean; index?: number }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex h-4 items-center"><Skeleton width={labelWidth} height={12} radius={1} index={index} /></div>
      <div className="inline-flex h-ctl w-full overflow-hidden rounded-pill"><Skeleton width="100%" height="100%" radius={0} index={index} /></div>
      {hasHint && <div className="flex h-4 items-center"><Skeleton width="56%" height={12} radius={1} index={index} /></div>}
    </div>
  )
}

// Detail satu pengguna (hi-fi pengguna-d / pengguna-detail-m): kop (avatar 48, nama 20, peran · ringkas, Reset sandi + menu),
// Akun (kisi 2 kolom di kartu lebar, baris label-nilai di kartu sempit), Aktivitas terbaru, kaki Nonaktifkan akun.
// Sesi aktif tidak punya endpoint daftar; yang ada hanya waktu aktivitas terakhir dan jejak audit.
function UserDetail({ u, self, now, log, names, onDone, onDeleted }: { u: AuditUser; self: boolean; now: number; log: LogState; names: Map<string, string>; onDone: () => void; onDeleted: () => void }) {
  const phone = usePhone()
  const buildings = useDataStore((s) => s.data?.buildings) ?? NO_BUILDINGS
  const [dialog, setDialog] = useState<ManageDialog>(null)
  const open = (d: ManageDialog) => () => setDialog(d)
  const buildingSummary = u.allowedBuildings?.length
    ? u.allowedBuildings.map((bid) => buildings.find((b) => b.id === bid)?.name.trim() || bid).join(', ')
    : 'Semua gedung'
  const mine = useMemo(() => (log.status === 'ready' ? log.items.filter((x) => x.user === u.username) : []), [log, u.username])
  const refDate = log.status === 'ready' ? new Date(log.at).toDateString() : ''
  const recent = mine.slice(0, 5)
  const facts = accountFacts(u, log)
  const who = firstName(u.name)
  const roleOp = usePending((s) => s.ops.filter((o) => o.kind === 'peran' && (o.patch as UserPatch).username === u.username).at(-1))
  const off = !!u.disabled
  // Kartu lebar (>= 36rem): kisi 2 kolom, label 12 di atas nilai 14. Kartu sempit (ponsel): baris 48 label kiri, nilai kanan.
  const cell = DETAIL_CELL
  const dt = 'shrink-0 text-body text-fg-muted @xl:text-caption'
  const dd = 'flex min-w-0 items-center justify-end gap-2 text-right text-body text-fg @xl:justify-start @xl:text-left'
  const statusTone = off ? 'neutral' : 'success'
  const menu = (
    <DropdownMenu
      alignment="end"
      button={{ size: 'sm', variant: 'secondary', label: `Aksi lain untuk ${u.username}` }}
      trigger={<IconButton size="sm" variant="secondary" label={`Aksi lain untuk ${u.username}`} icon={<MoreHorizontal aria-hidden="true" size={16} className="shrink-0" />} />}
      items={[
        { id: 'peran', label: 'Ubah peran', icon: <ShieldCheck aria-hidden="true" size={16} className="shrink-0" />, onClick: open('peran') },
        { type: 'divider' },
        { id: 'hapus', label: 'Hapus pengguna', icon: <Trash aria-hidden="true" size={16} className="shrink-0" />, isDisabled: self, onClick: open('hapus') },
      ]}
    />
  )
  return (
    <div className="@container flex flex-1 flex-col">
      <header className="flex items-center gap-4 lg:px-6 lg:pt-6">
        <Avatar name={u.name} seed={u.username} size={phone ? 'xl' : 'lg'} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className={cn('min-w-0 text-heading font-emphasis wrap-break-word', off ? 'text-fg-muted' : 'text-fg')}>{u.name}</h2>
            {self && <span className="inline-flex h-5 items-center rounded-badge bg-surface-subtle px-2 text-caption font-emphasis text-fg-muted">Anda</span>}
            {off ? <span className="inline-flex h-5 items-center rounded-badge bg-surface-subtle px-2 text-caption font-emphasis text-fg-muted">Nonaktif</span> : null}
          </div>
          <p className="text-caption text-fg-muted">{ROLE[u.role].label}, {ROLE_GIST[u.role]}</p>
        </div>
        {!phone && (
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" variant="secondary" label="Reset sandi" icon={<KeyRound aria-hidden="true" size={16} className="shrink-0" />} onClick={open('sandi')} />
            {menu}
          </div>
        )}
      </header>

      <section aria-labelledby="akun-judul" className="flex flex-col gap-2 pt-6 lg:px-6">
        <h3 id="akun-judul" className="text-body font-emphasis text-fg">Akun</h3>
        <dl className="grid grid-cols-1 rule-t @xl:grid-cols-2">
          <div className={cell}>
            <dt className={dt}>Username</dt>
            <dd className={cn(dd, 'tabular-nums slashed-zero')}>@{u.username}</dd>
          </div>
          <div className={cell}>
            <dt className={dt}>Peran</dt>
            <dd className={cn(dd, 'flex-wrap gap-x-3')}>
              <span>{ROLE[u.role].label}</span>
              <span className="@xl:ml-auto"><TextLink size={phone ? 'body' : 'caption'} onClick={open('peran')}>{phone ? 'Ubah' : 'Ubah peran'}</TextLink></span>
              {roleOp?.status === 'failed' && <span role="alert" className="basis-full text-caption text-status-danger">{roleOp.error}</span>}
            </dd>
          </div>
          <div className={cell}>
            <dt className={dt}>Status</dt>
            <dd className={dd}>
              <StatusDot variant={statusTone} label={off ? 'Nonaktif' : 'Aktif'} />
              <span>{off ? 'Nonaktif, tidak bisa masuk' : 'Aktif'}</span>
            </dd>
          </div>
          <div className={cell}>
            <dt className={dt}>Terakhir masuk</dt>
            <dd className={cn(dd, 'tabular-nums slashed-zero')}>
              {facts.login ? (
                <>
                  <time dateTime={new Date(facts.login.t).toISOString()}>{dateTime(facts.login.t)}</time>
                  {facts.login.detail && !phone && <span className="text-caption text-fg-muted">{facts.login.detail}</span>}
                </>
              ) : u.last ? <time dateTime={new Date(u.last).toISOString()} title={dateTime(u.last)}>{relTime(u.last, now)}</time> : 'Belum masuk'}
            </dd>
          </div>
          <div className={cell}>
            <dt className={dt}>Sandi</dt>
            <dd className={cn(dd, 'tabular-nums')}>
              {!facts.pass ? (
                facts.ready ? <span className="text-fg-muted">Tidak tercatat di log</span>
                  : log.status === 'loading' ? <div className="flex h-5 items-center"><Skeleton width={112} height={16} radius={1} /><span className="sr-only">Memuat…</span></div>
                  : <span className="text-fg-muted">Tidak tercatat di log</span>
              ) : facts.pass.action === 'sandi.ganti' ? <span>Diganti sendiri {shortDate(facts.pass.t)}</span>
                : <><span>Diatur admin {shortDate(facts.pass.t)}</span>{!phone && <span className="text-fg-muted">belum diganti</span>}</>}
            </dd>
          </div>
          <div className={cell}>
            <dt className={dt}>Dibuat</dt>
            <dd className={cn(dd, 'tabular-nums')}>
              {dateTime(u.created, phone ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })}
              {facts.made?.user ? ` oleh ${phone ? firstName(names.get(facts.made.user) ?? facts.made.user) : (names.get(facts.made.user) ?? facts.made.user)}` : ''}
            </dd>
          </div>
          {u.role === 'editor' && (
            <div className={cn(cell, '@xl:col-span-2')}>
              <dt className={dt}>Akses gedung</dt>
              <dd className={cn(dd, 'flex-wrap gap-x-3')}>
                <span className="wrap-anywhere">{buildingSummary}</span>
                <span className="@xl:ml-auto"><TextLink size={phone ? 'body' : 'caption'} onClick={open('gedung')}>Ubah gedung</TextLink></span>
              </dd>
            </div>
          )}
        </dl>
      </section>

      {phone ? (
        <div className="flex flex-col gap-2 pt-6">
          <div className="grid grid-cols-2 gap-2">
            <Button size="md" variant="secondary" label="Reset sandi" icon={<KeyRound aria-hidden="true" size={16} className="shrink-0" />} onClick={open('sandi')} />
            <Button size="md" variant="secondary" label={off ? 'Aktifkan' : 'Nonaktifkan'} className={cn(!off && !self && '*:text-status-danger')} icon={<UserRound aria-hidden="true" size={16} className="shrink-0" />} isDisabled={self} onClick={open('status')} />
          </div>
          <Button size="md" variant="ghost" label="Hapus pengguna" icon={<Trash aria-hidden="true" size={16} className="shrink-0" />} isDisabled={self} onClick={open('hapus')} />
          {self && <p className="text-caption text-fg-muted">Akun Anda sendiri tidak bisa dinonaktifkan atau dihapus.</p>}
        </div>
      ) : (
        <section aria-labelledby="aktivitas-judul" className="flex flex-col gap-2 px-6 pt-6 pb-4 max-lg:px-0">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <h3 id="aktivitas-judul" className="text-body font-emphasis text-fg">Aktivitas terbaru</h3>
            <TextLink href={`/akses?tab=log&aktor=${encodeURIComponent(u.username)}`}>Semua di Log aktivitas<ArrowRight aria-hidden="true" size={14} className="shrink-0" /></TextLink>
          </div>
          {log.status === 'loading' ? (
            <ActivityRowsSkeleton rows={3} label="Memuat aktivitas pengguna" />
          ) : log.status !== 'ready' ? (
            <EmptyState icon={<EmptyFigure name="Terminal" label="Terminal: log audit tidak tersedia" />} isCompact title="Log audit tidak tersedia" description="Aktivitas pengguna ikut log audit yang belum bisa dimuat. Buka tab Log aktivitas untuk mencoba lagi." />
          ) : recent.length === 0 ? (
            <EmptyState icon={<EmptyFigure name="Terminal" label="Terminal: belum ada aktivitas" />} isCompact title="Belum ada aktivitas" description={`Tidak ada entri atas nama ${u.username} di ${log.items.length} entri terbaru yang dimuat.`} />
          ) : (
            <ul aria-label={`Aktivitas terbaru ${u.username}`} className="flex flex-col">
              {recent.map((x, i) => {
                const Icon = actionMeta(x.action).icon
                const iso = new Date(x.t).toISOString()
                return (
                  <li key={x.seq} className={cn('flex min-h-10 items-center gap-3 text-caption', i > 0 && 'rule-t')}>
                    <Icon aria-hidden="true" size={16} className="shrink-0 text-fg-muted" />
                    <time dateTime={iso} title={iso} className="w-30 shrink-0 text-fg-muted tabular-nums">{fmtAuditTime(x.t, refDate)}</time>
                    <span className="min-w-0 flex-1 text-caption"><Sentence x={x} names={names} actor={false} /></span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      {!phone && (
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2 pr-4 pl-6 text-caption text-fg-muted rule-t max-lg:px-0">
          <span className="min-w-0">
            {self ? 'Akun Anda sendiri tidak bisa dinonaktifkan atau dihapus.' : off ? `Akun ${who} tidak bisa masuk. Riwayatnya tetap di log.` : `Menonaktifkan akun menyimpan semua riwayat ${who} di log.`}
          </span>
          <Button size="sm" variant="ghost" label={off ? 'Aktifkan akun' : 'Nonaktifkan akun'} className={cn(!off && !self && '*:text-status-danger')} icon={<UserRound aria-hidden="true" size={16} className="shrink-0" />} isDisabled={self} onClick={open('status')} />
        </div>
      )}

      <UserManage u={u} self={self} dialog={dialog} setDialog={setDialog} onDone={onDone} onDeleted={onDeleted} />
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
      auditAction(x.action),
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

const ROLE_ICON: Record<Role, typeof Eye> = { viewer: Eye, editor: PencilRuler, admin: ShieldCheck }

// Sel matriks izin: izin yang mulai di peran ini (bulat tinta), turunan dari peran bawah (bulat garis), atau tidak ada (minus)
function PermMark({ state }: { state: 'own' | 'inherit' | 'none' }) {
  if (state === 'none') return <span className="inline-flex size-5 items-center justify-center text-fg-muted"><Minus aria-hidden="true" size={12} className="shrink-0" /><span className="sr-only">Tidak</span></span>
  return (
    <span className={cn('inline-flex size-5 items-center justify-center rounded-full', state === 'own' ? 'bg-action text-on-action' : 'border border-line-strong text-fg-muted')}>
      <Check aria-hidden="true" size={12} className="shrink-0" />
      <span className="sr-only">{state === 'own' ? 'Ya, mulai di peran ini' : 'Ya, ikut dari peran di bawah'}</span>
    </span>
  )
}

const permState = (p: (typeof PERMS)[number], r: Role): 'own' | 'inherit' | 'none' => {
  if (!p.roles.includes(r)) return 'none'
  const below = ROLES[ROLES.indexOf(r) - 1]
  return below && p.roles.includes(below) ? 'inherit' : 'own'
}

// Tab Peran (hi-fi peran-d / peran-m): tangga peran (Admin di atas) + matriks izin per bagian. Hanya baca; peran seseorang diubah dari tab Pengguna.
function RolesView({ users, ready, loading, phone }: { users: AuditUser[]; ready: boolean; loading: boolean; phone: boolean }) {
  const [sel, setSel] = useState<Role>('editor')
  const ladder = [...ROLES].reverse()
  const members = (r: Role) => users.filter((u) => u.role === r)
  const roleCard = (r: Role, expandable: boolean) => {
    const Icon = ROLE_ICON[r]
    const m = members(r)
    const on = sel === r
    return (
      <button
        type="button"
        aria-pressed={expandable ? undefined : on}
        aria-expanded={expandable ? on : undefined}
        onClick={() => setSel(r)}
        className={cn('flex w-full cursor-pointer items-start gap-3 rounded-panel p-4 text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive', !expandable && (on ? 'bg-surface-subtle' : 'hover:bg-surface-subtle'))}
      >
        <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-inset', on ? 'border border-line-strong bg-surface' : 'bg-surface-subtle')}>
          <Icon aria-hidden="true" size={20} className="shrink-0 text-fg" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center gap-2">
            <span className="text-body font-emphasis text-fg">{ROLE[r].label}</span>
            {ready ? (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-pill bg-surface-subtle px-2 text-caption text-fg-muted tabular-nums">{m.length}</span>
            ) : loading ? (
              <span aria-hidden="true" className="inline-block h-5 w-6 rounded-pill bg-skeleton animate-skeleton motion-reduce:animate-none motion-reduce:opacity-25" />
            ) : null}
          </span>
          <span className="text-caption text-fg-muted">{ROLE[r].desc}</span>
          {ready ? (
            m.length ? (
              <span className="flex min-w-0 items-center gap-2 pt-2">
                <span className="flex shrink-0 gap-1">{m.slice(0, phone ? 5 : 3).map((x) => <Avatar key={x.id} name={x.name} seed={x.username} size="sm" />)}</span>
                {phone
                  ? m.length > 5 && <span className="text-caption text-fg-muted tabular-nums">+{m.length - 5}</span>
                  : <span className="truncate text-caption text-fg-muted">{m.slice(0, 3).map((x) => x.name).join(', ')}{m.length > 3 ? ` +${m.length - 3}` : ''}</span>}
              </span>
            ) : <span className="flex min-h-6 items-center pt-2 text-caption text-fg-muted">Belum ada akun</span>
          ) : loading ? (
            <span aria-hidden="true" className="flex min-w-0 items-center gap-2 pt-2">
              <span className="inline-block size-6 shrink-0 rounded-full bg-skeleton animate-skeleton motion-reduce:animate-none motion-reduce:opacity-25" />
              <span className="inline-block h-3 w-28 rounded-inset bg-skeleton animate-skeleton motion-reduce:animate-none motion-reduce:opacity-25" />
            </span>
          ) : null}
        </span>
        {expandable && <ChevronDown aria-hidden="true" size={16} className={cn('mt-2 shrink-0 text-fg-muted transition-transform motion-reduce:transition-none', on && 'rotate-180')} />}
      </button>
    )
  }
  const lockNote = (
    <p className="flex items-start gap-2 rounded-inset bg-surface-subtle p-3 text-caption text-fg-muted">
      <span className="flex h-5 shrink-0 items-center"><Lock aria-hidden="true" size={16} className="shrink-0" /></span>
      Tiga peran ini tetap. Ubah peran seseorang dari tab Pengguna.
    </p>
  )

  if (phone) {
    return (
      <div className="flex flex-col gap-3">
        {ladder.map((r) => {
          const below = ROLES[ROLES.indexOf(r) - 1]
          const own = ownPerms(r)
          const inherited = below ? PERMS.filter((p) => p.roles.includes(below)).length : 0
          return (
            <section key={r} aria-labelledby={`peran-${r}`} className="rounded-card border border-line bg-surface">
              <h2 id={`peran-${r}`} className="sr-only">{ROLE[r].label}</h2>
              {roleCard(r, true)}
              {sel === r && (
                <ul className="flex flex-col gap-3 px-4 py-3 rule-t">
                  {own.map((p) => <li key={p.label} className="flex items-center gap-3 text-body text-fg"><PermMark state="own" />{p.label}</li>)}
                  {inherited > 0 && below && <li className="flex items-center gap-3 text-body text-fg-muted"><PermMark state="inherit" />Plus {inherited} izin dari {ROLE[below].label}</li>}
                </ul>
              )}
            </section>
          )
        })}
        {lockNote}
      </div>
    )
  }

  // Kolom Bagian hanya ditulis di baris pertama tiap kelompok izin
  const rows = PERMS.map((p, i) => ({ p, group: permGroup(p.label), first: i === 0 || permGroup(PERMS[i - 1]!.label) !== permGroup(p.label) }))
  return (
    <div className="flex flex-col gap-4 @4xl:flex-row @4xl:items-start">
      <div className="flex flex-col gap-0 rounded-card border border-line bg-surface p-2 @4xl:w-94 @4xl:shrink-0">
        {ladder.map((r, i) => {
          const below = ladder[i + 1]
          return (
            <section key={r} aria-labelledby={`peran-${r}`} className="flex flex-col">
              <h2 id={`peran-${r}`} className="sr-only">{ROLE[r].label}</h2>
              {roleCard(r, false)}
              {below && (
                <p className="ml-8 flex h-8 items-center gap-1 pl-5 text-caption text-fg-muted rule-l">
                  <span className="font-emphasis text-fg tabular-nums">+ {ownPerms(r).length} izin</span> dari {ROLE[below].label}
                </p>
              )}
            </section>
          )
        })}
        <div className="p-2 pt-4">{lockNote}</div>
      </div>

      <section aria-labelledby="matriks-judul" className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-card border border-line bg-surface">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-6 pt-5 pb-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="matriks-judul" className="text-body font-emphasis text-fg">Izin per peran</h2>
            <p className="text-caption text-fg-muted">Tiap peran mencakup semua izin peran di bawahnya.</p>
          </div>
          <div aria-hidden="true" className="flex flex-wrap items-center gap-4 text-caption text-fg-muted">
            <span className="flex items-center gap-2"><PermMark state="own" />Mulai di peran ini</span>
            <span className="flex items-center gap-2"><PermMark state="inherit" />Ikut dari bawah</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-caption">
            <thead>
              <tr className="h-10 text-left text-caption text-fg-muted rule-t rule-b">
                <th scope="col" className="w-30 pl-6 font-emphasis">Bagian</th>
                <th scope="col" className="px-2 font-emphasis">Izin</th>
                {ROLES.map((r) => (
                  <th key={r} scope="col" className={cn('w-28 px-2 text-center font-emphasis', sel === r && 'bg-surface-selected text-fg')}>
                    <button type="button" aria-pressed={sel === r} onClick={() => setSel(r)} className="cursor-pointer rounded-badge px-2 py-1 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive">{ROLE[r].label}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ p, group, first }, i) => (
                <tr key={p.label} className={cn('h-10', i < rows.length - 1 && 'rule-b')}>
                  <td className="pl-6 text-fg-muted">{first ? group : ''}</td>
                  <th scope="row" className="px-2 text-left font-body text-fg">{p.label}</th>
                  {ROLES.map((r) => (
                    <td key={r} className={cn('px-2 text-center', sel === r && 'bg-surface-selected')}><PermMark state={permState(p, r)} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

// Chip filter kapsul 32 (hi-fi log-d): terpilih = latar aksen tipis, jumlah tersier di dalam chip
function FilterChip({ selected, label, count, pending, onClick }: { selected: boolean; label: string; count?: number; pending?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 coarse:h-11 shrink-0 cursor-pointer items-center gap-1 rounded-pill border px-3 text-caption font-emphasis whitespace-nowrap outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive',
        selected ? 'border-surface-selected bg-surface-selected text-interactive' : 'border-line-strong bg-surface text-fg hover:bg-surface-subtle',
      )}
    >
      {label}
      {count !== undefined && <span className={cn('font-body tabular-nums', pending ? 'invisible' : selected ? 'text-interactive' : 'text-fg-muted')}>{count}</span>}
    </button>
  )
}

const dayLabel = (t: number, ref: number) => {
  const d = new Date(t)
  const r = new Date(ref)
  const y = new Date(ref - DAY_MS)
  const date = `${dateTime(t, { weekday: 'long' })} ${dateTime(t, { day: 'numeric', month: 'short' })}`
  if (d.toDateString() === r.toDateString()) return `Hari ini, ${date}`
  if (d.toDateString() === y.toDateString()) return `Kemarin, ${date}`
  return d.getFullYear() === r.getFullYear() ? date : `${date} ${d.getFullYear()}`
}

function SiteSettingsPanel() {
  const [loading, setLoading] = useState(kept.site === null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState<SiteSettings>(() => kept.site ?? {
    campusName: '',
    shortName: '',
    slaTarget: 99.5,
    librenmsUrlTemplate: '',
    backupUrlTemplate: '',
  })
  const [slaText, setSlaText] = useState(() => String(kept.site?.slaTarget ?? 99.5))

  const load = useCallback(() => {
    const base = kept.site
    setLoading(base === null)
    setError(null)
    void fetch('/api/site')
      .then(authed)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        const j = (await r.json()) as Partial<SiteSettings>
        const next: SiteSettings = {
          campusName: j.campusName ?? '',
          shortName: j.shortName ?? '',
          slaTarget: typeof j.slaTarget === 'number' ? j.slaTarget : 99.5,
          librenmsUrlTemplate: j.librenmsUrlTemplate ?? '',
          backupUrlTemplate: j.backupUrlTemplate ?? '',
        }
        // Penyegaran di belakang tidak menimpa isian yang sedang diubah, dan tidak mengembalikan nilai sebelum disimpan
        if (kept.site === base) kept.site = next
        setForm((f) => (base && f !== base ? f : next))
        setSlaText((s) => (base && s !== String(base.slaTarget) ? s : String(next.slaTarget)))
        setLoading(false)
      })
      .catch((e: Error) => {
        setError(`Gagal memuat pengaturan situs (${e.message}).`)
        setLoading(false)
      })
  }, [])

  useEffect(() => { load() }, [load])

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const sla = Number(slaText.replace(',', '.'))
    if (!Number.isFinite(sla) || sla <= 0 || sla > 100) {
      toast.error('Target SLA harus berada di antara 0 dan 100.')
      return
    }
    setSaving(true)
    try {
      const payload: SiteSettings = {
        campusName: form.campusName.trim(),
        shortName: form.shortName.trim(),
        slaTarget: sla,
        librenmsUrlTemplate: form.librenmsUrlTemplate?.trim() || '',
        backupUrlTemplate: form.backupUrlTemplate?.trim() || '',
      }
      const r = authed(await fetch('/api/site', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }))
      const j = (await r.json().catch(() => null)) as { error?: string } | null
      if (!r.ok) {
        toast.error(j?.error ?? `Gagal menyimpan pengaturan situs (HTTP ${r.status}).`)
        return
      }
      setForm(payload)
      kept.site = payload
      toast.success('Pengaturan situs disimpan.')
    } catch {
      toast.error('Server tidak merespons saat menyimpan pengaturan situs.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-label="Pengaturan Situs & Kampus" className="max-w-180 rounded-card border border-line bg-surface p-6">
      <div className="mb-5 flex flex-col gap-1">
        <h2 className="text-body font-emphasis text-fg">Pengaturan Situs & Kampus</h2>
        <p className="text-caption text-fg-muted">Identitas kampus, target SLA, dan template tautan eksternal pada halaman detail perangkat.</p>
      </div>
      {loading ? (
        <div role="status" aria-label="Memuat pengaturan situs" className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldSkeleton labelWidth={88} index={0} />
            <FieldSkeleton labelWidth={88} index={0} />
          </div>
          <FieldSkeleton labelWidth={100} hasHint index={1} />
          <FieldSkeleton labelWidth={148} hasHint index={2} />
          <FieldSkeleton labelWidth={196} index={3} />
          <div className="flex justify-end pt-2">
            <div className="inline-flex h-ctl overflow-hidden rounded-pill"><Skeleton width={160} height="100%" radius={0} index={4} /></div>
          </div>
          <span className="sr-only">Memuat pengaturan situs</span>
        </div>
      ) : error ? (
        <Notice
          status="warning"
          title="Pengaturan situs belum tersedia"
          description={error}
          action={<Button size="sm" variant="secondary" label="Coba lagi" onClick={load} />}
        />
      ) : (
        <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              size="md"
              label="Nama kampus"
              value={form.campusName}
              onChange={(v) => setForm((f) => ({ ...f, campusName: v }))}
              placeholder="mis. Kampus Utama"
            />
            <TextInput
              size="md"
              label="Nama pendek"
              value={form.shortName}
              onChange={(v) => setForm((f) => ({ ...f, shortName: v }))}
              placeholder="mis. Kampus"
            />
          </div>
          <TextInput
            size="md"
            label="Target SLA (%)"
            inputMode="decimal"
            value={slaText}
            onChange={setSlaText}
            description="Contoh: 99.5"
          />
          <TextInput
            size="md"
            label="Template URL LibreNMS"
            value={form.librenmsUrlTemplate ?? ''}
            onChange={(v) => setForm((f) => ({ ...f, librenmsUrlTemplate: v }))}
            placeholder="https://librenms.contoh.id/device/{librenms}"
            description="Placeholder yang didukung: {ip}, {host}, {id}, {name}, {librenms}."
          />
          <TextInput
            size="md"
            label="Template URL backup konfigurasi"
            value={form.backupUrlTemplate ?? ''}
            onChange={(v) => setForm((f) => ({ ...f, backupUrlTemplate: v }))}
            placeholder="https://oxidized.contoh.id/node/show/{name}"
          />
          <div className="flex justify-end pt-2">
            <Button type="submit" size="md" variant="primary" label="Simpan pengaturan" isLoading={saving} isDisabled={saving} />
          </div>
        </form>
      )}
    </section>
  )
}

export default function Access({ user }: { user?: string }) {
  const myUsername = useMe((s) => s.username)
  const [tab, setTab] = useQueryState<AccessTab>('tab', 'pengguna', TABS)
  const [adding, setAdding] = useState(false)
  const [usersState, setUsersState] = useState<UsersState>(() => kept.users ?? { status: 'loading' })
  const [logState, setLogState] = useState<LogState>(() => kept.log ?? { status: 'loading' })
  const [usersTick, setUsersTick] = useState(0)
  const [logTick, setLogTick] = useState(0)

  // Filter daftar pengguna lokal
  const [userSearch, setUserSearch] = useKept('akses.cari', '')
  const [userRole, setUserRole] = useKept<'semua' | Role>('akses.peran', 'semua')
  const phone = usePhone()

  // Filter log audit tersinkron ke URL via useQueryState
  const [aksi, setAksi] = useQueryState<string>('aksi', 'semua')
  const [aktor, setAktor] = useQueryState<string>('aktor', '')
  const [cari, setCari] = useQueryState<string>('cari', '')
  const [hari, setHari] = useQueryState<Range>('hari', '30', RANGES)
  const [exporting, setExporting] = useState(false)
  const [openSeq, setOpenSeq] = useState<number | null>(null)

  // Fetch terpisah 1: Daftar pengguna (/api/audit/users)
  useEffect(() => {
    let live = true
    setUsersState((s) => (s.status === 'ready' ? s : { status: 'loading' })) // muat ulang setelah aksi: tanpa kedip skeleton
    void fetchJson<{ users: AuditUser[]; failed: number }>('/api/audit/users').then((res) => {
      if (!live) return
      if (res.ok) {
        observe(res.data, 'users') // op yang sudah termuat di daftar server dilepas dari overlay
        setUsersState({ status: 'ready', users: res.data.users, failed: res.data.failed, at: Date.now() })
      } else {
        setUsersState({ status: res.denied ? 'denied' : 'error' })
      }
    })
    return () => {
      live = false
    }
  }, [usersTick])

  // Fetch terpisah 2: Log audit (/api/audit) dengan rentang from/to dari server
  useEffect(() => {
    let live = true
    // Data lama tetap tampil selama penyegaran; ganti rentang yang lambat (> 300 ms) baru menampilkan kerangka
    setLogState((s) => (s.status === 'ready' ? s : { status: 'loading' }))
    const slow = setTimeout(() => setLogState((s) => (s.status === 'ready' && s.hari !== hari ? { status: 'loading' } : s)), 300)
    const to = Date.now()
    const from = to - Number(hari) * DAY_MS
    void fetchJson<AuditEntry[]>(`/api/audit?limit=${PAGE_LIMIT}&from=${from}&to=${to}`).then((res) => {
      if (!live) return
      clearTimeout(slow)
      if (res.ok) {
        setLogState((s) => mergeLog(s.status === 'ready' ? s : null, res.data, to, hari))
      } else {
        setLogState({ status: res.denied ? 'denied' : 'error' })
      }
    })
    return () => {
      live = false
      clearTimeout(slow)
    }
  }, [logTick, hari])

  // Simpan yang terakhir tampil. 403 di salah satu mengosongkan keduanya
  useEffect(() => {
    kept.users = usersState.status === 'ready' ? usersState : null
    if (usersState.status === 'denied') kept.log = null
  }, [usersState])
  useEffect(() => {
    kept.log = logState.status === 'ready' ? { ...logState, loadingMore: false } : null
    if (logState.status === 'denied') kept.users = null
  }, [logState])

  const retryUsers = useCallback(() => setUsersTick((n) => n + 1), [])
  const retryLog = useCallback(() => setLogTick((n) => n + 1), [])
  const refreshAll = useCallback(() => { kept.users = null; kept.log = null; retryUsers(); retryLog() }, [retryUsers, retryLog])

  const loadMoreLog = async () => {
    if (logState.status !== 'ready' || logState.loadingMore || !logState.hasMore || !logState.items.length) return
    const oldestSeq = logState.items[logState.items.length - 1].seq
    const to = logState.at
    const range = logState.hari
    const from = to - Number(range) * DAY_MS
    setLogState((s) => (s.status === 'ready' ? { ...s, loadingMore: true } : s))
    const res = await fetchJson<AuditEntry[]>(`/api/audit?limit=${PAGE_LIMIT}&from=${from}&to=${to}&before=${oldestSeq}`)
    if (!res.ok) {
      toast.error('Gagal memuat log audit lebih lama')
      setLogState((s) => (s.status === 'ready' ? { ...s, loadingMore: false } : s))
      return
    }
    setLogState((s) => {
      // Ekor daftar sudah berganti (rentang lain, log dimuat ulang): halaman ini tidak lagi bersambung
      if (s.status !== 'ready' || s.hari !== range || s.items.at(-1)?.seq !== oldestSeq) return s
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
  const names = useMemo(() => new Map(users.map((u) => [u.username, u.name])), [users])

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

  const logItems = useMemo(() => (logState.status === 'ready' ? logState.items : []), [logState])
  const logAt = logState.status === 'ready' ? logState.at : 0
  const shownHari = logState.status === 'ready' ? logState.hari : hari // rentang data yang tampil, bukan yang sedang dimuat
  const since = logAt - Number(shownHari) * DAY_MS

  const actorOptions = useMemo(() => {
    const set = new Set<string>()
    for (const item of logItems) set.add(item.user ?? 'sistem')
    if (aktor) set.add(aktor)
    return [...set].sort((a, b) => a.localeCompare(b, 'id'))
  }, [logItems, aktor])

  // Dasar hitungan chip: rentang + aktor + kata kunci (tanpa filter aksi), supaya angka chip = hasil bila chip dipilih
  const baseLog = useMemo(() => {
    const q = cari.trim().toLowerCase()
    return logItems.filter((x) => {
      if (x.t < since) return false
      const actorName = x.user ?? 'sistem'
      if (aktor && actorName !== aktor) return false
      if (!q) return true
      const label = auditAction(x.action).toLowerCase()
      return (
        actorName.toLowerCase().includes(q) ||
        (names.get(actorName) ?? '').toLowerCase().includes(q) ||
        x.action.toLowerCase().includes(q) ||
        label.includes(q) ||
        (x.target ?? '').toLowerCase().includes(q) ||
        (x.detail ?? '').toLowerCase().includes(q)
      )
    })
  }, [logItems, since, aktor, cari, names])
  const filteredLog = useMemo(() => baseLog.filter((x) => matchesActionFilter(x.action, aksi)), [baseLog, aksi])
  const groupCount = (g: string) => baseLog.filter((x) => matchesActionFilter(x.action, g)).length

  const days = useMemo(() => {
    const out: { key: string; label: string; items: AuditEntry[] }[] = []
    for (const x of filteredLog) {
      const key = new Date(x.t).toDateString()
      const last = out.at(-1)
      if (last && last.key === key) last.items.push(x)
      else out.push({ key, label: dayLabel(x.t, logAt), items: [x] })
    }
    return out
  }, [filteredLog, logAt])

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

  // Pengguna: seleksi di URL (/akses/:username); pencarian dan filter peran lokal. Tombol Tambah membuka dialog.
  // Layar lebar tanpa :username: pengguna pertama tampil di detail (hanya tampilan; URL tetap /akses).
  const search = useRoute((s) => s.search)
  const onUsers = tab === 'pengguna'
  const selUser = user ? users.find((u) => u.username === user) : undefined
  const shownName = user ?? (phone ? undefined : filteredUsers[0]?.username)
  const shownUser = selUser ?? (user ? undefined : filteredUsers[0])
  const showDetail = onUsers && !!user
  const closeDetail = () => {
    if (user) navigate(`/akses${search}`)
  }
  const hrefOf = (name: string) => `${userPath(name)}${search}`
  const detailRef = useRef<HTMLElement | null>(null)
  const detailBody = useRef<HTMLDivElement>(null)
  useDetailFade(detailBody, shownUser?.username ?? null)
  const listRef = useRef<HTMLDivElement>(null)
  const ids = useMemo(() => filteredUsers.map((u) => u.username), [filteredUsers])
  const nav = useSplitNav({
    ids,
    selectedId: onUsers ? (shownName ?? null) : null,
    onSelect: (name) => navigate(hrefOf(name), { replace: true }),
    onOpen: (name) => navigate(hrefOf(name)),
    onClear: closeDetail,
    listRef,
    detailRef,
  })

  const resetUserFilters = () => { setUserSearch(''); setUserRole('semua') }

  // Pilihan filter peran: jumlah per peran ikut di label setelah daftar termuat (bukan saat memuat)
  const roleLabel = (r: Role) => (usersState.status === 'ready' ? `${ROLE[r].label} (${users.filter((u) => u.role === r).length})` : ROLE[r].label)
  const usersHeader = (
    <div className="flex items-center gap-2 pb-2 lg:p-4 lg:rule-b">
      <div className="min-w-0 flex-1">
        <TextInput
          type="search"
          size={phone ? 'lg' : 'sm'}
          label="Cari nama atau username"
          isLabelHidden
          placeholder="Cari nama atau username"
          value={userSearch}
          onChange={setUserSearch}
          hasClear
          startIcon={<Search aria-hidden="true" size={16} className="text-fg-muted" />}
          onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); nav.focusList() } }}
        />
      </div>
      {!phone && (
        <Selector
          label="Filter peran pengguna"
          isLabelHidden
          size="sm"
          value={userRole}
          onChange={(v) => setUserRole((v || 'semua') as 'semua' | Role)}
          options={[{ value: 'semua', label: 'Semua peran' }, ...[...ROLES].reverse().map((r) => ({ value: r, label: roleLabel(r) }))]}
        />
      )}
    </div>
  )

  const usersList =
    usersState.status === 'loading' || usersState.status === 'error' ? (
      <DataState
        label="daftar pengguna"
        loading={usersState.status === 'loading'}
        error={usersState.status === 'error' ? 'Server tidak merespons /api/audit/users. Log aktivitas tetap dapat dibuka' : null}
        onRetry={retryUsers}
        className="py-3 lg:px-5"
        skeleton={<UsersListSkeleton label="Memuat daftar pengguna…" />}
      />
    ) : usersState.status === 'denied' ? (
      <div className="py-3 lg:px-5">
        <EmptyState isCompact icon={<EmptyFigure name="Padlock" label="Padlock: khusus admin" />} title="Daftar pengguna khusus admin" description="Akun Anda tidak memiliki izin untuk membaca daftar pengguna." />
      </div>
    ) : filteredUsers.length === 0 ? (
      <div className="py-3 lg:px-5">
        <EmptyState icon={users.length ? <EmptyFigure name="Sieve" label="Sieve: filter tanpa hasil" /> : <EmptyFigure name="Lockers" label="Lockers: belum ada pengguna" />}
          isCompact
          title={users.length ? 'Pengguna tidak ditemukan' : 'Belum ada pengguna'}
          description={users.length ? 'Ubah kata kunci pencarian atau filter peran.' : 'Tambahkan akun lewat tombol Tambah pengguna.'}
          actions={users.length ? <Button size="sm" variant="secondary" label="Reset filter" onClick={resetUserFilters} /> : undefined}
        />
      </div>
    ) : (
      // Baris = tautan sungguhan berperan option (bisa dibuka di tab baru); tabindex bergulir dari useSplitNav.
      // Terpilih (layar lebar) = isi nav + batang tinta 3 px di kiri; akun nonaktif = teks dan avatar redup.
      <div ref={listRef} role="listbox" aria-label="Daftar pengguna" onKeyDown={nav.onKeyDown} className="fade-in flex flex-col">
        {filteredUsers.map((u, i) => {
          const op = userOp(u.username)
          const off = !!u.disabled
          const on = u.username === shownName
          return (
            <a
              key={u.username}
              data-id={u.username}
              data-pending={op?.status}
              href={hrefOf(u.username)}
              role="option"
              aria-selected={on}
              tabIndex={u.username === nav.tabbableId ? 0 : -1}
              onClick={(e) => onLinkClick(e)}
              className={cn(
                'relative flex min-h-16 items-center gap-3 py-3 text-fg no-underline transition-colors duration-fast ease-out outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive lg:pr-4 lg:pl-5',
                i < filteredUsers.length - 1 && 'rule-b',
                on ? 'lg:bg-surface-active' : 'hover:bg-surface-subtle',
              )}
            >
              <span aria-hidden="true" className={cn('absolute top-3 bottom-3 left-0 hidden w-0.75 rounded-full bg-action transition-opacity duration-fast ease-out lg:block', !on && 'opacity-0')} />
              <Avatar name={u.name} seed={u.username} size="md" className={cn(off && 'opacity-40')} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex min-w-0 items-baseline gap-2 text-body">
                  <span className={cn('truncate font-emphasis', off ? 'text-fg-muted' : 'text-fg')}>{u.name}</span>
                  {u.username === myUsername && <span className="shrink-0 text-fg-muted">Anda</span>}
                </span>
                <span className="truncate text-caption tabular-nums text-fg-muted">@{u.username}</span>
                {op?.status === 'failed' && <span role="alert" className="text-caption text-status-danger">{op.error}</span>}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <RoleTag role={u.role} muted={off} />
                <span className="text-caption tabular-nums text-fg-muted">{off ? 'Nonaktif' : u.last ? relTime(u.last, usersAt) : 'Belum masuk'}</span>
              </span>
              <ChevronRight aria-hidden="true" size={20} className="shrink-0 text-fg-muted lg:hidden" />
            </a>
          )
        })}
      </div>
    )

  const ready = usersState.status === 'ready'
  const active = users.filter((u) => !u.disabled)
  const neverIn = active.filter((u) => !u.last).length
  // Selama memuat, kaki daftar dan hitungan tab memesan tempatnya (tak terlihat) supaya tidak menggeser saat data tiba
  const usersLoading = usersState.status === 'loading'
  const usersFoot = (usersLoading || (ready && users.length > 0)) && (
    <p className={cn('hidden px-5 py-3 text-caption text-fg-muted tabular-nums rule-t lg:block', usersLoading && 'invisible')}>
      Aktif <span className="font-emphasis text-fg">{active.length - neverIn}</span>, belum masuk <span className="font-emphasis text-fg">{neverIn}</span>, nonaktif <span className="font-emphasis text-fg">{users.length - active.length}</span>
    </p>
  )

  const usersDetail = shownUser ? (
    <UserDetail key={shownUser.username} u={shownUser} self={shownUser.username === myUsername} now={usersAt} log={logState} names={names} onDone={refreshAll} onDeleted={() => { refreshAll(); closeDetail() }} />
  ) : usersState.status === 'loading' ? (
    <UserDetailSkeleton phone={phone} />
  ) : user ? (
    <div className="lg:p-6">
      {usersState.status === 'ready' ? (
        <EmptyState icon={<EmptyFigure name="Query" label="Query: pengguna tidak ditemukan" page />}
          title="Pengguna tidak ditemukan"
          description={`Tidak ada akun dengan username ${user}. Mungkin sudah dihapus.`}
          actions={<Button size="md" variant="secondary" label="Kembali ke daftar pengguna" onClick={closeDetail} />}
        />
      ) : (
        <EmptyState icon={<EmptyFigure name="Query" label="Query: detail tidak tersedia" />} isCompact title="Detail tidak tersedia" description="Daftar pengguna belum bisa dimuat. Kembali ke daftar untuk mencoba lagi." />
      )}
    </div>
  ) : (
    <SplitEmpty figure="Lockers" label="Loker akun" title="Pilih pengguna" description="Pilih akun di daftar untuk melihat peran, aktivitas, dan mengelolanya." />
  )

  const meta = phone
    ? tab === 'log'
      ? (logState.status === 'ready' ? `${filteredLog.length} kejadian dalam ${RANGE_LABEL[shownHari]}` : 'Log aktivitas pengguna')
      : tab === 'peran'
        ? `${ROLES.length} peran, tiap peran mencakup yang di bawahnya`
        : ready ? `${users.length} pengguna, ${ROLES.length} peran` : `${ROLES.length} peran`
    : [CAMPUS.short, ready && `${users.length} pengguna`, `${ROLES.length} peran`, 'hanya Admin yang bisa mengubah akses'].filter(Boolean).join(', ')

  // Tombol utama selalu tampil, juga di ponsel (sebaris dengan judul) dan saat daftar dimuat (M8); hanya hilang bila akun tidak berhak
  const addButton = usersState.status !== 'denied' && (
    <Button
      size="md"
      variant="primary"
      className="shrink-0"
      label={phone ? 'Tambah' : 'Tambah pengguna'}
      icon={<UserPlus aria-hidden="true" size={16} className="shrink-0" />}
      isDisabled={usersState.status !== 'ready'}
      aria-haspopup="dialog"
      aria-expanded={adding}
      onClick={() => setAdding(true)}
    />
  )

  const exportButton = (
    <Button
      size="md"
      variant="secondary"
      label="Ekspor CSV"
      icon={<Download aria-hidden="true" size={16} className="shrink-0" />}
      isLoading={exporting}
      isDisabled={logState.status !== 'ready' || !filteredLog.length}
      onClick={() => void handleExportCsv()}
    />
  )

  // Bilah log (hi-fi log-d): cari 320, chip jenis, rentang; di ponsel dua pilihan (jenis, rentang) tanpa cari dan ekspor.
  const logToolbar = phone ? (
    <div className="flex flex-col gap-2 pb-2">
      <div className="grid grid-cols-2 gap-2">
        <Selector label="Jenis aksi" isLabelHidden size="md" value={aksi} onChange={(v) => setAksi(v ?? 'semua')} options={ACTION_OPTIONS} hasSearch searchPlaceholder="Cari aksi…" width="100%" />
        <Selector label="Rentang waktu" isLabelHidden size="md" value={hari} onChange={(v) => setHari((v || '30') as Range)} options={RANGES.map((r) => ({ value: r, label: RANGE_LABEL[r] }))} width="100%" />
      </div>
      {(aktor || cari) && (
        <div className="flex items-center justify-between gap-2 text-caption text-fg-muted">
          <span className="min-w-0 truncate">{[aktor && `Aktor ${names.get(aktor) ?? aktor}`, cari && `Cari "${cari}"`].filter(Boolean).join(', ')}</span>
          <Button size="sm" variant="ghost" label="Reset" icon={<RotateCcw aria-hidden="true" size={16} className="shrink-0" />} onClick={resetAuditFilters} />
        </div>
      )}
    </div>
  ) : (
    <div className="flex flex-wrap items-center gap-2 py-4 pr-4 pl-6 rule-b">
      <div className="w-80 max-w-full min-w-0">
        <TextInput
          type="search"
          label="Cari log audit"
          isLabelHidden
          size="sm"
          placeholder="Cari pengguna, aksi, atau objek"
          value={cari}
          onChange={setCari}
          hasClear
          startIcon={<Search aria-hidden="true" size={16} className="text-fg-muted" />}
        />
      </div>
      <div role="radiogroup" aria-label="Jenis aksi" className="flex flex-wrap items-center gap-2">
        {ACTION_GROUPS.filter((g) => CHIP_GROUPS.includes(g.value)).map((g) => (
          <FilterChip key={g.value} selected={aksi === g.value} label={g.chip} count={g.value === 'semua' ? undefined : groupCount(g.value)} pending={logState.status !== 'ready'} onClick={() => setAksi(g.value)} />
        ))}
        {!CHIP_GROUPS.includes(aksi) && (
          <FilterChip selected label={ACTION_GROUPS.find((g) => g.value === aksi)?.chip ?? auditAction(aksi)} count={filteredLog.length} pending={logState.status !== 'ready'} onClick={() => setAksi('semua')} />
        )}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Selector
          label="Aktor"
          isLabelHidden
          size="sm"
          value={aktor}
          onChange={(v) => setAktor(v ?? '')}
          options={[{ value: '', label: 'Semua aktor' }, ...actorOptions.map((a) => ({ value: a, label: names.get(a) ? `${names.get(a)} (@${a})` : a }))]}
          hasSearch
          searchPlaceholder="Cari aktor…"
        />
        <SegmentedControl size="sm" label="Rentang waktu" value={hari} onChange={(v) => setHari(v as Range)}>
          {RANGES.map((r) => <SegmentedControlItem key={r} value={r} label={RANGE_LABEL[r]} />)}
        </SegmentedControl>
        {hasAuditFilter && (
          <Button size="sm" variant="ghost" label="Reset" icon={<RotateCcw aria-hidden="true" size={16} className="shrink-0" />} onClick={resetAuditFilters} />
        )}
      </div>
    </div>
  )

  const oldest = logItems.at(-1)
  const canLoadMore = logState.status === 'ready' && logState.hasMore && !!oldest && oldest.t >= since

  const logBody =
    logState.status === 'denied' ? (
      <div className="p-4">
        <EmptyState
          isCompact
          icon={<EmptyFigure name="Padlock" label="Padlock: log audit khusus admin" />}
          title="Log audit khusus admin"
          description="Akun Anda tidak memiliki izin untuk membaca log audit."
        />
      </div>
    ) : (
      <>
        {logToolbar}
        {logState.status === 'loading' || logState.status === 'error' ? (
          <DataState
            label="log audit"
            loading={logState.status === 'loading'}
            error={logState.status === 'error' ? 'Server tidak merespons /api/audit. Data pengguna tetap tersedia' : null}
            onRetry={retryLog}
            className="p-4"
            skeleton={<TableSkeleton rows={6} cols={4} label="Memuat tabel log audit…" />}
          />
        ) : (
          <>
            {filteredLog.length === 0 ? (
              <div className="p-4">
                <EmptyState icon={<EmptyFigure name="Terminal" label="Terminal: belum ada aktivitas" />}
                  isCompact
                  title={hasAuditFilter ? 'Tidak ada log yang cocok' : `Tidak ada aktivitas dalam ${RANGE_LABEL[shownHari]}`}
                  description={
                    hasAuditFilter
                      ? 'Ubah filter aksi, aktor, atau kata kunci pencarian untuk melihat entri lain.'
                      : 'Aktivitas login, perubahan akun, alarm, dan edit peta akan muncul di sini. Pilih rentang yang lebih panjang untuk melihat entri lama.'
                  }
                  actions={hasAuditFilter
                    ? <Button size="sm" variant="secondary" label="Reset filter" onClick={resetAuditFilters} />
                    : hari !== '180' ? <Button size="sm" variant="secondary" label="Lihat 180 hari" onClick={() => setHari('180')} /> : undefined}
                />
              </div>
            ) : (
              <div className="fade-in">
                {!phone && (
                  <div aria-hidden="true" className="flex h-10 items-center gap-4 pr-4 pl-6 text-caption font-emphasis text-fg-muted rule-b">
                    <span className="w-14 shrink-0">Waktu</span>
                    <span className="flex-1">Kejadian</span>
                    <span className="w-24 shrink-0">Jenis</span>
                    <span className="w-4 shrink-0" />
                  </div>
                )}
                {days.map((d) => (
                  <section key={d.key} aria-label={d.label}>
                    <h3 className={cn('flex items-center text-caption font-emphasis text-fg-muted', phone ? 'pt-4 pb-1' : 'h-8 bg-surface-subtle px-6 rule-b')}>{d.label}</h3>
                    <ul aria-label={`Log audit ${d.label}`} className="flex flex-col">
                      {d.items.map((x) => {
                        const open = openSeq === x.seq
                        const iso = new Date(x.t).toISOString()
                        const kind = auditKind(x.action)
                        const actorName = x.user ?? 'sistem'
                        return (
                          <li key={x.seq} className={cn('rule-b', open && 'bg-surface-active')}>
                            <button
                              type="button"
                              aria-expanded={open}
                              aria-controls={`log-${x.seq}`}
                              onClick={() => setOpenSeq(open ? null : x.seq)}
                              className={cn('flex w-full cursor-pointer gap-4 text-left outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive', phone ? 'items-start gap-3 py-3' : 'min-h-12 items-center py-2 pr-4 pl-6', !open && 'hover:bg-surface-subtle')}
                            >
                              {!phone && <time dateTime={iso} title={iso} className="w-14 shrink-0 text-caption text-fg-muted tabular-nums">{time(x.t)}</time>}
                              {x.user ? <Avatar name={names.get(actorName) ?? actorName} size={phone ? 'md' : 'sm'} /> : <span className={cn('flex shrink-0 items-center justify-center rounded-full bg-surface-subtle text-fg-muted', phone ? 'size-8' : 'size-6')}><History aria-hidden="true" size={14} className="shrink-0" /></span>}
                              <span className={cn('flex min-w-0 flex-1 flex-col gap-1', phone ? 'text-body' : 'text-caption')}>
                                <Sentence x={x} names={names} />
                                {phone && <span className="text-caption text-fg-muted tabular-nums">{time(x.t)}, {kind}</span>}
                              </span>
                              {!phone && <span className="w-24 shrink-0"><KindTag kind={kind} /></span>}
                              {!phone && <ChevronDown aria-hidden="true" size={16} className={cn('shrink-0 text-fg-muted transition-transform motion-reduce:transition-none', open && 'rotate-180')} />}
                            </button>
                            {open && (
                              <div id={`log-${x.seq}`} className={cn('pb-3', !phone && 'ml-24 pr-6')}>
                                <dl className="grid max-w-180 grid-cols-1 gap-x-4 gap-y-1 rounded-panel border border-line bg-surface px-4 py-3 text-caption sm:grid-cols-4">
                                  <dt className="text-fg-muted">Aksi</dt>
                                  <dd className="text-fg sm:col-span-3">{auditAction(x.action)} <span className="text-fg-muted">({x.action})</span></dd>
                                  <dt className="text-fg-muted">Aktor</dt>
                                  <dd className="text-fg tabular-nums sm:col-span-3">{x.user ? `@${x.user}` : 'sistem'}</dd>
                                  {x.target && <><dt className="text-fg-muted">Target</dt><dd className="wrap-break-word text-fg sm:col-span-3">{x.target}</dd></>}
                                  {x.detail && <><dt className="text-fg-muted">Detail</dt><dd className="wrap-break-word text-fg tabular-nums slashed-zero sm:col-span-3">{x.detail}</dd></>}
                                  <dt className="text-fg-muted">Waktu</dt>
                                  <dd className="text-fg tabular-nums sm:col-span-3"><time dateTime={iso}>{dateTime(x.t, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</time></dd>
                                </dl>
                              </div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            )}
            <div className={cn('flex flex-wrap items-center justify-between gap-3 text-caption text-fg-muted', phone ? 'py-4' : 'px-6 py-3')}>
              <span className="tabular-nums">{filteredLog.length} kejadian dalam {RANGE_LABEL[shownHari]}, log aktivitas disimpan 180 hari</span>
              {canLoadMore && <Button size="sm" variant="secondary" label="Muat log lebih lama" isLoading={logState.status === 'ready' && logState.loadingMore} onClick={() => void loadMoreLog()} />}
            </div>
          </>
        )}
      </>
    )

  // Kartu panel (layar lebar): sudut kartu, garis rambut, isi permukaan. Di bawah lg isi menempel ke halaman tanpa bingkai.
  const PANEL = 'lg:rounded-card lg:border lg:border-line lg:bg-surface'

  return (
    <Shell crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Akses', href: user ? `/akses${search}` : undefined }, ...(user && onUsers ? [{ label: selUser?.name ?? user }] : [])]} bleed="split">
      <div className="mx-auto flex w-full max-w-380 min-h-0 flex-col px-split pt-1 pb-12 lg:h-full lg:px-10 lg:pb-6">
        {/* Kop, peringatan, dan baris tab. Layar sempit dengan detail terbuka: kop disembunyikan supaya detail (dengan tombol kembali) memenuhi layar */}
        <div className={cn('flex shrink-0 flex-col gap-4 lg:gap-6', showDetail && 'max-lg:hidden')}>
          <div className="flex items-end justify-between gap-4">
            <PageHeader title="Akses" subtitle={<span className="tabular-nums">{meta}</span>} className="min-w-0 flex-1" />
            {addButton}
          </div>

          {!bothDenied && failed24h > 0 && (
            <Notice
              status="warning"
              title={`${failed24h} percobaan masuk gagal dalam 24 jam terakhir.`}
              action={<Button size="sm" variant="secondary" label="Lihat di log" onClick={() => withViewTransition(() => { setAksi('gagal'); setTab('log') })} />}
            />
          )}

          {!bothDenied && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div data-chiprow className="max-w-full overflow-x-auto overscroll-x-contain rounded-pill bg-surface-subtle p-1 no-scrollbar phone:w-full">
                <TabList value={tab} onChange={(v) => withViewTransition(() => setTab(v as AccessTab))} role="tablist" className="w-max min-w-full">
                  <Tab
                    value="pengguna"
                    label="Pengguna"
                    endContent={usersState.status !== 'denied' && !phone ? (
                      <span className="relative inline-flex items-center justify-center">
                        <span className={cn('tabular-nums text-fg-muted', !ready && 'invisible')}>{ready ? users.length : '0'}</span>
                        {usersLoading && <span aria-hidden="true" className="absolute h-3 w-2 rounded-badge bg-skeleton animate-skeleton motion-reduce:animate-none motion-reduce:opacity-25" />}
                      </span>
                    ) : undefined}
                  />
                  <Tab value="peran" label="Peran" endContent={phone ? undefined : <span className="tabular-nums text-fg-muted">{ROLES.length}</span>} />
                  <Tab value="log" label="Log aktivitas" />
                  <Tab value="pengaturan" label="Pengaturan" />
                </TabList>
              </div>
              {tab === 'log' && !phone && exportButton}
            </div>
          )}
        </div>

        <Modal
          label="Tambah pengguna"
          title="Tambah pengguna"
          subtitle="Pengguna masuk pakai username dan kata sandi sementara. Berikan keduanya lewat jalur yang aman."
          isOpen={adding}
          onOpenChange={setAdding}
        >
          <AddUser onDone={() => setAdding(false)} onCancel={() => setAdding(false)} refresh={refreshAll} />
        </Modal>

        {bothDenied ? (
          <div className="min-h-0 flex-1 overflow-y-auto pt-6">
            <EmptyState
              icon={<EmptyFigure name="Padlock" label="Padlock: akses terbatas untuk admin" page />}
              title="Akses terbatas untuk admin"
              description="Daftar pengguna dan log audit keamanan hanya dapat dibuka oleh akun dengan peran Admin. Hubungi administrator jaringan bila memerlukan akses."
              actions={<Button size="md" href="/" variant="secondary" label="Kembali ke Dashboard" onClick={(e) => onLinkClick(e)} />}
            />
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Tetap terpasang saat tab lain dibuka, supaya posisi gulir daftar terjaga. Kolom daftar mulai tepat di bawah baris tab (e2e regresiGeser) */}
            <div className={cn('flex min-h-0 flex-1 flex-col lg:flex-row lg:gap-4', !onUsers && 'hidden')}>
              <section aria-label="Daftar pengguna" className={cn('flex min-h-0 flex-col pt-4 lg:w-100 lg:shrink-0 lg:pt-6', showDetail && 'max-lg:hidden')}>
                <div className={cn('flex min-h-0 flex-1 flex-col lg:overflow-hidden', PANEL)}>
                  {usersHeader}
                  <div className="lg:min-h-0 lg:flex-1 nm-toast-pad lg:overflow-y-auto lg:overscroll-contain">{usersList}</div>
                  {usersFoot}
                </div>
              </section>
              <section
                ref={detailRef}
                tabIndex={-1}
                aria-label="Detail pengguna"
                className={cn('flex min-h-0 min-w-0 flex-1 flex-col focus:outline-none lg:pt-6', !showDetail && 'max-lg:hidden')}
              >
                {/* HP: bilah kembali menggantikan header aplikasi (mockup pengguna-detail-m-light-390) */}
                {showDetail && <PhoneBack label="Pengguna" href={`/akses${search}`} onBack={closeDetail} />}
                <div className={cn('flex min-h-0 flex-1 flex-col nm-toast-pad lg:overflow-y-auto lg:overscroll-contain', PANEL)}>
                  <div ref={detailBody} className="flex flex-1 flex-col lg:min-h-full">{usersDetail}</div>
                </div>
              </section>
            </div>
            {tab !== 'pengguna' && (
              <div
                role="region"
                aria-label={tab === 'peran' ? 'Peran dan izin' : tab === 'log' ? 'Log aktivitas' : 'Pengaturan situs'}
                tabIndex={0}
                className="min-h-0 flex-1 pt-4 nm-toast-pad lg:overflow-y-auto lg:pt-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive"
              >
                <div className="@container">
                  {tab === 'peran' && <RolesView users={users} ready={ready} loading={usersLoading} phone={phone} />}

                  {tab === 'log' && (
                    <section aria-label="Log audit" className={cn(!phone && 'overflow-hidden rounded-card border border-line bg-surface')}>
                      {logBody}
                    </section>
                  )}

                  {tab === 'pengaturan' && <SiteSettingsPanel />}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Shell>
  )
}
