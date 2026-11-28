// Akses: daftar pengguna (/api/audit/users) dan log audit (/api/audit) dengan penanganan loading/error terpisah, filter URL, dan ekspor CSV.
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  Download,
  ExternalLink,
  History,
  KeyRound,
  LogIn,
  Minus,
  RotateCcw,
  ShieldAlert,
  Users,
  Wrench,
} from 'lucide-react'
import { useMe } from '../collab'
import { authed } from '../live'
import { csvCell } from '../report'
import { onLinkClick, useQueryState } from '../router'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { buttonCls } from '../components/ui/buttonStyles'
import { DataTable, type DataColumn } from '../components/ui/DataTable'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { SearchInput, Select } from '../components/ui/Field'
import { Skeleton, TableSkeleton } from '../components/ui/Skeleton'
import { toast } from '../components/ui/Toast'
import { Card } from '../formwork/ui'
import type { Tone } from '../formwork/styles'

type Role = 'admin' | 'editor' | 'viewer'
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

const ROLE: Record<Role, { tone: Tone; label: string }> = {
  admin: { tone: 'accent', label: 'Admin' },
  editor: { tone: 'success', label: 'Editor' },
  viewer: { tone: 'neutral', label: 'Viewer' },
}

const PERM_MATRIX: readonly { label: string; admin: boolean; editor: boolean; viewer: boolean }[] = [
  { label: 'Lihat peta, dashboard, laporan', admin: true, editor: true, viewer: true },
  { label: 'Ack alarm & atur pemeliharaan', admin: true, editor: true, viewer: false },
  { label: 'Edit peta & simpan versi', admin: true, editor: true, viewer: false },
  { label: 'Pulihkan versi & kelola akun', admin: true, editor: false, viewer: false },
  { label: 'Baca log audit keamanan', admin: true, editor: false, viewer: false },
]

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

const FMT_TIME = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false })
const FMT_DATE_TIME = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })

function fmtAuditTime(t: number, refDateStr: string) {
  return new Date(t).toDateString() === refDateStr ? FMT_TIME.format(t) : FMT_DATE_TIME.format(t)
}

function fmtRelative(t: number, now: number) {
  const m = Math.max(1, Math.round((now - t) / 60_000))
  return m < 60 ? `${m} mnt lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu`
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return parts.map((p) => p[0]).slice(0, 2).join('').toUpperCase() || '?'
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

export default function Access() {
  const myRole = useMe((s) => s.role)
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
    setUsersState({ status: 'loading' })
    void fetchJson<{ users: AuditUser[]; failed: number }>('/api/audit/users').then((res) => {
      if (!live) return
      if (res.ok) {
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
  const isAdminUi = !bothDenied && (myRole === 'admin' || usersState.status === 'ready' || logState.status === 'ready')

  const users = usersState.status === 'ready' ? usersState.users : []
  const usersAt = usersState.status === 'ready' ? usersState.at : 0
  const failed24h = usersState.status === 'ready' ? usersState.failed : 0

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

  const userColumns = useMemo<readonly DataColumn<AuditUser>[]>(
    () => [
      {
        key: 'name',
        header: 'Pengguna',
        cell: (u) => (
          <span className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-caption font-title text-(--color-fg)"
            >
              {initials(u.name)}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className={cx('truncate font-title', u.disabled ? 'text-(--color-muted)' : 'text-(--color-fg)')}>
                {u.name}
              </span>
              <span className="font-mono text-caption text-(--color-muted)">{u.username}</span>
            </span>
          </span>
        ),
      },
      {
        key: 'role',
        header: 'Peran',
        cell: (u) => <Badge tone={ROLE[u.role].tone} dot>{ROLE[u.role].label}</Badge>,
      },
      {
        key: 'status',
        header: 'Status',
        cell: (u) =>
          u.disabled ? (
            <Badge tone="neutral" dot>Nonaktif</Badge>
          ) : (
            <Badge tone="success" dot>Aktif</Badge>
          ),
      },
      {
        key: 'last',
        header: 'Terakhir aktif',
        numeric: true,
        muted: true,
        cell: (u) => (u.last ? fmtRelative(u.last, usersAt) : 'Belum tercatat'),
      },
    ],
    [usersAt],
  )

  const auditColumns = useMemo<readonly DataColumn<AuditEntry>[]>(
    () => [
      {
        key: 'time',
        header: 'Waktu',
        mono: true,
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
            <Badge tone={meta.tone} variant={meta.isFail ? 'solid' : 'soft'}>
              <Icon aria-hidden="true" className="size-3 shrink-0" />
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

  return (
    <Shell crumbs={[{ label: 'NetTwin Kampus', href: '/' }, { label: 'Akses' }]}>
      <div className="mx-auto flex max-w-[1440px] flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-title text-(--color-fg)">Akses</h1>
          {isAdminUi && (
            <a href="/admin" className={buttonCls({ variant: 'primary', size: 'md' })}>
              <span>Kelola akun di Admin</span>
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
          )}
        </div>

        {bothDenied ? (
          <EmptyState
            icon={<ShieldAlert className="size-6" />}
            title="Akses terbatas untuk admin"
            description="Daftar pengguna dan log audit keamanan hanya dapat dibuka oleh akun dengan peran Admin. Hubungi administrator jaringan bila memerlukan akses."
            action={
              <a
                href="/"
                onClick={(e) => onLinkClick(e)}
                className={buttonCls({ variant: 'secondary', size: 'sm' })}
              >
                Kembali ke Ringkasan
              </a>
            }
          />
        ) : (
          <>
            {/* Ringkasan pengguna & keamanan */}
            {usersState.status === 'loading' ? (
              <section aria-label="Memuat ringkasan akses" className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-(--color-border) bg-(--color-border) sm:grid-cols-4">
                {Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="flex flex-col gap-2 bg-(--color-bg) p-4">
                    <Skeleton className="h-3.5 w-24" />
                    <Skeleton className="h-7 w-14" />
                    <Skeleton className="h-3 w-28" />
                  </div>
                ))}
              </section>
            ) : usersState.status === 'ready' ? (
              <section aria-label="Ringkasan akses" className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-(--color-border) bg-(--color-border) sm:grid-cols-4">
                <div className="flex min-w-0 flex-col gap-1 bg-(--color-bg) p-4">
                  <span className="truncate text-caption text-(--color-muted)">Pengguna</span>
                  <span className="text-value font-figure text-(--color-fg) tabular-nums">{users.length}</span>
                  <span className="truncate text-caption text-(--color-subtle)">
                    {users.filter((u) => u.disabled).length} dinonaktifkan
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-1 bg-(--color-bg) p-4">
                  <span className="truncate text-caption text-(--color-muted)">Admin aktif</span>
                  <span className="text-value font-figure text-(--color-fg) tabular-nums">
                    {users.filter((u) => u.role === 'admin' && !u.disabled).length}
                  </span>
                  <span className="truncate text-caption text-(--color-subtle)">Dapat kelola akun</span>
                </div>
                <div className="flex min-w-0 flex-col gap-1 bg-(--color-bg) p-4">
                  <span className="truncate text-caption text-(--color-muted)">Aktif 24 jam</span>
                  <span className="text-value font-figure text-(--color-fg) tabular-nums">
                    {users.filter((u) => u.last && usersAt - u.last < 86_400_000).length}
                  </span>
                  <span className="truncate text-caption text-(--color-subtle)">Tercatat di log audit</span>
                </div>
                <div className="flex min-w-0 flex-col gap-1 bg-(--color-bg) p-4">
                  <span className="truncate text-caption text-(--color-muted)">Login gagal 24 jam</span>
                  <span className={cx('text-value font-figure tabular-nums', failed24h > 0 ? 'text-(--color-error)' : 'text-(--color-fg)')}>
                    {failed24h}
                  </span>
                  {failed24h > 0 ? (
                    <button
                      type="button"
                      onClick={() => setAksi('gagal')}
                      className="w-fit cursor-pointer rounded-chip text-left text-caption font-title text-(--color-accent) hover:underline focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                    >
                      Saring di log audit
                    </button>
                  ) : (
                    <span className="truncate text-caption text-(--color-subtle)">Tidak ada percobaan gagal</span>
                  )}
                </div>
              </section>
            ) : null}

            {/* Baris atas: Pengguna (8) + Matriks peran & izin (4) */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <Card
                className="lg:col-span-8"
                title="Pengguna"
                subtitle="Daftar akun terdaftar beserta peran dan aktivitas terakhir."
                meta={
                  usersState.status === 'ready' ? (
                    <span className="tabular-nums">{filteredUsers.length} dari {users.length} akun</span>
                  ) : undefined
                }
              >
                {usersState.status === 'loading' ? (
                  <TableSkeleton rows={5} cols={4} label="Memuat daftar pengguna…" />
                ) : usersState.status === 'denied' ? (
                  <EmptyState
                    compact
                    icon={<ShieldAlert className="size-5" />}
                    title="Daftar pengguna khusus admin"
                    description="Akun Anda tidak memiliki izin untuk membaca daftar pengguna."
                  />
                ) : usersState.status === 'error' ? (
                  <ErrorState
                    title="Gagal memuat daftar pengguna"
                    description="Server tidak merespons /api/audit/users. Log audit di bawah tetap dapat digunakan."
                    onRetry={retryUsers}
                  />
                ) : (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <SearchInput
                        size="sm"
                        aria-label="Cari pengguna"
                        placeholder="Cari nama atau username…"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        onClear={() => setUserSearch('')}
                        className="min-w-44 flex-1"
                      />
                      <Select
                        size="sm"
                        aria-label="Filter peran pengguna"
                        value={userRole}
                        onChange={(e) => setUserRole(e.target.value as 'semua' | Role)}
                        className="w-full sm:w-36"
                      >
                        <option value="semua">Semua peran</option>
                        <option value="admin">Admin</option>
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                      </Select>
                    </div>

                    <DataTable
                      caption="Tabel daftar pengguna"
                      columns={userColumns}
                      rows={filteredUsers}
                      rowKey={(u) => String(u.id)}
                      minWidth="min-w-[520px]"
                      empty={
                        <EmptyState
                          compact
                          title={users.length ? 'Pengguna tidak ditemukan' : 'Belum ada pengguna'}
                          description={users.length ? 'Ubah kata kunci pencarian atau filter peran.' : 'Tambahkan akun melalui halaman Admin.'}
                          actionLabel={users.length ? 'Reset filter' : undefined}
                          onAction={users.length ? () => { setUserSearch(''); setUserRole('semua') } : undefined}
                        />
                      }
                      mobileCard={(u) => (
                        <div className="flex flex-col gap-2">
                          <div className="flex items-start justify-between gap-2">
                            <span className="flex min-w-0 items-center gap-2.5">
                              <span
                                aria-hidden="true"
                                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-caption font-title text-(--color-fg)"
                              >
                                {initials(u.name)}
                              </span>
                              <span className="flex min-w-0 flex-col">
                                <span className={cx('truncate font-title text-body', u.disabled ? 'text-(--color-muted)' : 'text-(--color-fg)')}>
                                  {u.name}
                                </span>
                                <span className="font-mono text-caption text-(--color-muted)">{u.username}</span>
                              </span>
                            </span>
                            <Badge tone={ROLE[u.role].tone} dot>{ROLE[u.role].label}</Badge>
                          </div>
                          <div className="flex items-center justify-between gap-2 border-t border-(--color-border) pt-2 text-caption">
                            {u.disabled ? (
                              <Badge tone="neutral" dot size="sm">Nonaktif</Badge>
                            ) : (
                              <Badge tone="success" dot size="sm">Aktif</Badge>
                            )}
                            <span className="tabular-nums text-(--color-muted)">
                              {u.last ? `Aktif ${fmtRelative(u.last, usersAt)}` : 'Belum tercatat'}
                            </span>
                          </div>
                        </div>
                      )}
                    />
                  </div>
                )}
              </Card>

              <Card
                className="lg:col-span-4"
                title="Peran dan izin"
                subtitle="Ringkasan hak akses tiap peran."
              >
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-caption">
                    <thead>
                      <tr className="border-b border-(--color-border)">
                        <th scope="col" className="py-2 pr-2 text-left font-body text-(--color-muted)">Izin</th>
                        <th scope="col" className="px-1.5 py-2 text-center font-title text-(--color-accent)">Admin</th>
                        <th scope="col" className="px-1.5 py-2 text-center font-title text-(--color-success)">Editor</th>
                        <th scope="col" className="py-2 pl-1.5 text-center font-title text-(--color-muted)">Viewer</th>
                      </tr>
                    </thead>
                    <tbody>
                      {PERM_MATRIX.map((row) => (
                        <tr key={row.label} className="border-b border-(--color-border) last:border-b-0">
                          <th scope="row" className="py-2 pr-2 text-left font-body text-(--color-fg)">{row.label}</th>
                          {([row.admin, row.editor, row.viewer] as const).map((allowed, idx) => (
                            <td key={idx} className="px-1.5 py-2 text-center">
                              {allowed ? (
                                <>
                                  <Check aria-hidden="true" className="mx-auto size-3.5 text-(--color-success)" />
                                  <span className="sr-only">Diizinkan</span>
                                </>
                              ) : (
                                <>
                                  <Minus aria-hidden="true" className="mx-auto size-3.5 text-(--color-subtle)" />
                                  <span className="sr-only">Tidak diizinkan</span>
                                </>
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {usersState.status === 'ready' && (
                  <div className="mt-auto flex flex-wrap gap-2 border-t border-(--color-border) pt-3">
                    {(['admin', 'editor', 'viewer'] as const).map((r) => (
                      <Badge key={r} tone={ROLE[r].tone} dot size="sm">
                        {ROLE[r].label}: {users.filter((u) => u.role === r).length}
                      </Badge>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            {/* Baris bawah penuh (12 kolom): Log audit */}
            <Card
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
                    icon={<Download aria-hidden="true" className="size-3.5" />}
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
                          icon={<RotateCcw aria-hidden="true" className="size-3.5" />}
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
                    columns={auditColumns}
                    rows={filteredLog}
                    rowKey={(x) => String(x.seq)}
                    minWidth="min-w-[680px]"
                    rowTone={(x) => (x.action === 'login.gagal' || x.action === 'backup.gagal' ? 'error' : undefined)}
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
                            <Badge tone={meta.tone} variant={meta.isFail ? 'solid' : 'soft'} size="sm">
                              <Icon aria-hidden="true" className="size-3 shrink-0" />
                              <span>{meta.label}</span>
                            </Badge>
                            <time dateTime={iso} title={iso} className="font-mono text-caption text-(--color-muted) tabular-nums">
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
          </>
        )}
      </div>
    </Shell>
  )
}
