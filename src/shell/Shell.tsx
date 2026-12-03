// DashboardShell NetTwin: rail kiri 240px (ciut 56px) dengan 2 grup halus + header 52px + Command Palette + satu pill status terpadu.
import { Fragment, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Activity,
  ChevronRight,
  FileText,
  Gauge,
  LayoutGrid,
  Map as MapIcon,
  Menu,
  MonitorPlay,
  PanelLeft,
  RefreshCw,
  Search,
  Server,
  TriangleAlert,
  Users,
  X,
} from '../icons'
import ThemeToggle from '../components/ThemeToggle'
import { isOpen, refreshAlarms, useAlarms } from '../alarms'
import { useMe, useSync } from '../collab'
import '../rejectNotice'
import { fmtAgo, refreshLive, SOURCE_NAME, useLive } from '../live'
import { fmtAge, refreshMetrics, useMetrics, useSyncAge } from '../metrics/client'
import { onLinkClick, useRoute } from '../router'
import { cx, floating } from '../ui'
import { Button, IconButton } from '../components/ui/Button'
import { iconButtonCls } from '../components/ui/buttonStyles'
import { Avatar } from '../account/Avatar'
import { ROLE } from '../account/roles'
import { Drawer } from '../components/ui/Dialog'
import { BadgeDot, Dot } from '../formwork/ui'
import type { Tone } from '../formwork/styles'

// CommandPalette menarik yjs/editorStore: dimuat malas, di-prefetch saat idle dan saat Ctrl/Cmd+K pertama
const loadPalette = () => import('../components/CommandPalette')
const CommandPalette = lazy(loadPalette)
// Selama chunk palette dimuat: kolom isian ringan berfokus, supaya ketikan tidak bocor ke pintasan peta/editor
function PaletteFallback({ onText, onClose }: { onText: (t: string) => void; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-(--color-ink)/40 px-4 pt-[15vh]">
      <div className={cx(floating, 'w-full max-w-lg p-4')}>
        <input
          autoFocus
          type="search"
          aria-label="Cari perangkat, gedung, ruangan, alarm, halaman, atau aksi"
          placeholder="Cari perangkat, IP, gedung, ruang, alarm, halaman..."
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}
          className="h-10 w-full rounded-ctl border border-(--color-border-strong) bg-(--color-bg) px-3 text-body text-(--color-fg) placeholder:text-(--color-subtle) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11"
        />
      </div>
    </div>
  )
}

interface NavItem {
  href: string
  label: string
  icon: typeof LayoutGrid
}

const NAV_GROUPS: readonly { label: string; items: readonly NavItem[] }[] = [
  {
    label: 'Operasi',
    items: [
      { href: '/', label: 'Ringkasan', icon: LayoutGrid },
      { href: '/digital-twin', label: 'Digital twin', icon: MapIcon },
      { href: '/alarm', label: 'Alarm', icon: TriangleAlert },
      { href: '/anomali', label: 'Anomali AI', icon: Activity },
    ],
  },
  {
    label: 'Data',
    items: [
      { href: '/perangkat', label: 'Perangkat', icon: Server },
      { href: '/pemantauan', label: 'Pemantauan', icon: Gauge },
      { href: '/laporan', label: 'Laporan', icon: FileText },
    ],
  },
]

const lsGet = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* abaikan */ } }
const refitMap = () => window.dispatchEvent(new Event('resize')) // MapLibre perlu tahu kontainernya berubah lebar

const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`))

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  badge,
  collapsed,
  onPicked,
}: {
  href: string
  label: string
  icon: typeof LayoutGrid
  active: boolean
  badge?: number
  collapsed: boolean
  onPicked?: () => void
}) {
  const n = badge ?? 0
  const full = n > 0 ? `${label}, ${n} terbuka` : label
  return (
    <a
      href={href}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed || n > 0 ? full : undefined}
      title={collapsed ? full : undefined}
      onClick={(e) => { onLinkClick(e); onPicked?.() }}
      className={cx(
        'flex min-h-9 items-center gap-3 rounded-ctl px-3 py-2 text-body transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11',
        collapsed && 'justify-center px-0',
        active
          ? 'bg-(--color-surface-accent) font-title text-(--color-accent)'
          : 'text-(--color-muted) hover:bg-(--color-surface) hover:text-(--color-fg)',
      )}
    >
      <span className="relative flex shrink-0">
        <Icon aria-hidden="true" className="size-5 shrink-0" />
        {n > 0 && collapsed && (
          <span aria-hidden="true" className="absolute -top-1 -right-1 size-2 rounded-full bg-(--color-error-fill)" />
        )}
      </span>
      {!collapsed && <span className="truncate">{label}</span>}
      {n > 0 && !collapsed && (
        <span aria-hidden="true" className="ml-auto rounded-full bg-(--color-error-fill) px-2 py-0.5 text-micro font-figure tabular-nums text-(--color-on-fill)">
          {n > 99 ? '99+' : n}
        </span>
      )}
    </a>
  )
}

function Nav({ collapsed, onPicked }: { collapsed: boolean; onPicked?: () => void }) {
  const path = useRoute((s) => s.path)
  const openAlarms = useAlarms((s) => s.active.filter(isOpen).length)
  return (
    <nav aria-label="Menu utama" className="flex flex-col gap-4">
      {NAV_GROUPS.map((group, idx) => (
        <div key={group.label} className={cx('flex flex-col gap-1', collapsed && idx > 0 && 'border-t border-(--color-border) pt-3')}>
          {!collapsed && <span className="px-3 pb-2 text-micro font-title tracking-[0.06em] text-(--color-subtle) uppercase">{group.label}</span>}
          {group.items.map((item) => (
            <NavLink
              key={item.href}
              href={item.href}
              label={item.label}
              icon={item.icon}
              active={isActive(path, item.href)}
              badge={item.href === '/alarm' ? openAlarms : 0}
              collapsed={collapsed}
              onPicked={onPicked}
            />
          ))}
        </div>
      ))}
    </nav>
  )
}

function RailFooter({ collapsed, onPicked }: { collapsed: boolean; onPicked?: () => void }) {
  const path = useRoute((s) => s.path)
  const role = useMe((s) => s.role)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        {role === 'admin' && (
          <NavLink
            href="/akses"
            label="Akses"
            icon={Users}
            active={isActive(path, '/akses')}
            collapsed={collapsed}
            onPicked={onPicked}
          />
        )}
        <NavLink
          href="/dinding"
          label="Layar dinding"
          icon={MonitorPlay}
          active={isActive(path, '/dinding')}
          collapsed={collapsed}
          onPicked={onPicked}
        />
      </div>
      <div className="border-t border-(--color-border) pt-2">
        <UserBlock collapsed={collapsed} onPicked={onPicked} />
      </div>
    </div>
  )
}

// Logo NetTwin: kubus yang satu sisinya larut jadi titik (fisik -> data). Potongan kecil (2x2 titik) sama dengan public/favicon.svg.
function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" aria-hidden="true" className={className} fill="currentColor">
      <path d="M131.7 19.5L221.8 71.5L131.7 123.5L41.6 71.5ZM36.4 80.5L126.5 132.5L126.5 236.5L36.4 184.5Z" />
      <circle cx="159.4" cy="145.5" r="22" />
      <circle cx="159.4" cy="197.5" r="22" />
      <circle cx="201.7" cy="121.1" r="14" />
      <circle cx="201.7" cy="173.1" r="14" />
    </svg>
  )
}

function Brand({ sub }: { sub?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <LogoMark className="size-8 shrink-0 text-(--color-accent)" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-body font-title text-(--color-fg)">NetTwin Kampus</span>
        <span className="truncate text-caption text-(--color-subtle)">{sub ?? 'Pemantauan jaringan'}</span>
      </span>
    </div>
  )
}

// Akun ringkas di kaki rail: tautan ke halaman Akun saya (profil, kata sandi, keluar) di dalam app.
function UserBlock({ collapsed, onPicked }: { collapsed: boolean; onPicked?: () => void }) {
  const { name, username, role } = useMe()
  const active = useRoute((s) => isActive(s.path, '/akun'))
  return (
    <a
      href="/akun"
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? `Akun saya: ${name}` : undefined}
      title={collapsed ? `Akun saya: ${name}` : undefined}
      onClick={(e) => { onLinkClick(e); onPicked?.() }}
      className={cx(
        'group flex min-h-11 min-w-0 items-center gap-3 rounded-ctl p-1 pr-3 transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2',
        collapsed && 'justify-center pr-1',
        active ? 'bg-(--color-surface-accent)' : 'hover:bg-(--color-surface-2)/60',
      )}
    >
      <Avatar name={name} seed={username || name} size="sm" />
      {!collapsed && (
        <>
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className={cx('truncate text-body font-title', active ? 'text-(--color-accent)' : 'text-(--color-fg)')}>{name}</span>
            <span className="truncate text-caption text-(--color-muted)">{role ? ROLE[role].label : 'Akun saya'}</span>
          </span>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-(--color-subtle) transition-transform duration-(--motion-dur-fast) ease-(--motion-ease-out) group-hover:translate-x-0.5 motion-reduce:transition-none" />
        </>
      )}
    </a>
  )
}

// Satu pill status terpadu (menggantikan Data contoh + BadgeDot + SyncNote): klik membuka popover rincian + muat ulang.
function StatusPill() {
  const [open, setOpen] = useState(false)
  const [reloading, setReloading] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const dummy = useMetrics((s) => s.summary?.source === 'dummy')
  const metricsErr = useMetrics((s) => s.error)
  const pollSec = useMetrics((s) => s.summary?.pollSec ?? 30)
  const syncAge = useSyncAge()

  const liveOk = useLive((s) => s.ok)
  const liveEnabled = useLive((s) => s.enabled)
  const liveStale = useLive((s) => s.stale)
  const liveSource = useLive((s) => s.source)
  const liveSeen = useLive((s) => s.seen)

  const collabStatus = useSync((s) => s.status)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const offline = !!metricsErr || (liveEnabled && !liveOk) || collabStatus === 'offline'
  const stale = !offline && liveEnabled && liveStale

  let label: string
  let tone: Tone
  if (offline) {
    label = 'Offline'
    tone = 'error'
  } else if (stale) {
    label = 'Data basi'
    tone = 'warning'
  } else if (dummy) {
    label = 'Data contoh'
    tone = 'neutral'
  } else {
    label = 'Live'
    tone = 'success'
  }

  const liveDetail = dummy
    ? 'Data contoh (dummy)'
    : !liveEnabled
      ? `${SOURCE_NAME[liveSource]} (dimatikan)`
      : !liveOk
        ? `${SOURCE_NAME[liveSource]} (terputus)`
        : liveStale
          ? `${SOURCE_NAME[liveSource]} (basi)`
          : `${SOURCE_NAME[liveSource]} (${liveSeen ? `${fmtAgo(liveSeen)} lalu` : 'aktif'})`

  const metricsDetail = metricsErr
    ? 'Gagal sinkron, mencoba lagi'
    : syncAge === null
      ? 'Menyinkronkan…'
      : `${fmtAge(syncAge)} lalu (tiap ${pollSec} dtk)`

  const collabDetail = collabStatus === 'online'
    ? 'Tersambung'
    : collabStatus === 'connecting'
      ? 'Menyambung…'
      : 'Terputus'

  const handleReload = async () => {
    setReloading(true)
    try {
      await Promise.all([refreshMetrics(), refreshAlarms(), refreshLive(true)])
    } finally {
      setReloading(false)
    }
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Status koneksi: ${label}. Klik untuk rincian`}
        title={`Status: ${label}`}
        onClick={() => setOpen((v) => !v)}
        className={cx(
          'inline-flex h-8 pointer-coarse:h-11 cursor-pointer items-center gap-2 rounded-ctl border border-(--color-border) bg-(--color-bg) px-3 text-caption font-title whitespace-nowrap transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 max-sm:justify-center',
          tone === 'error' ? 'text-(--color-error)' : 'text-(--color-fg)',
        )}
      >
        <Dot tone={tone} />
        <span className="max-sm:sr-only">{label}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Rincian status koneksi"
          className="enter absolute top-full right-0 z-40 mt-2 w-72 max-w-[calc(100vw-24px)] rounded-card border border-(--color-border) bg-(--color-bg) p-4 text-body text-(--color-fg) shadow-float"
        >
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-(--color-border) pb-2">
            <span className="font-title text-(--color-fg)">Status koneksi</span>
            <BadgeDot tone={tone}>{label}</BadgeDot>
          </div>
          <dl className="flex flex-col gap-2 text-caption">
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-(--color-muted)">Ping live</dt>
              <dd className="min-w-0 text-right text-(--color-fg)">{liveDetail}</dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-(--color-muted)">Metrik</dt>
              <dd className={cx('min-w-0 text-right tabular-nums', metricsErr ? 'text-(--color-error)' : 'text-(--color-fg)')}>{metricsDetail}</dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-(--color-muted)">Kolaborasi Yjs</dt>
              <dd className={cx('min-w-0 text-right', collabStatus === 'offline' ? 'text-(--color-error)' : 'text-(--color-fg)')}>{collabDetail}</dd>
            </div>
          </dl>
          <div className="mt-3 border-t border-(--color-border) pt-3">
            <Button
              variant="secondary"
              size="sm"
              loading={reloading}
              icon={<RefreshCw aria-hidden="true" className="size-4 shrink-0" />}
              className="w-full"
              onClick={() => void handleReload()}
            >
              Muat ulang sekarang
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export interface Crumb { label: string; href?: string }

function EdgeBlur() {
  return (
    <div className="p-blur p-blur--top" aria-hidden="true">
      <div className="l1" />
      <div className="l2" />
      <div className="l3" />
      <div className="l4" />
      <div className="scrim" />
    </div>
  )
}

// Kunci pintasan sesuai OS: ⌘K di Mac/iOS, Ctrl K di lainnya
const IS_APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
const SHORTCUT = IS_APPLE ? '⌘K' : 'Ctrl K'

export default function Shell({ crumbs, actions, mobileActions, children, bleed }: {
  crumbs: Crumb[]; actions?: ReactNode; mobileActions?: ReactNode; children: ReactNode
  bleed?: boolean | 'split' // isi memenuhi area tanpa padding dan tanpa gulir halaman: true = peta penuh (rail ciut), 'split' = panel terbelah (rail mengikuti pilihan halaman lain)
}) {
  // Halaman peta penuh punya pilihan sendiri, bawaan ikon saja: lebar layar untuk peta dan panelnya
  const railKey = bleed === true ? 'fw.rail.map' : 'fw.rail'
  const [collapsed, setCollapsed] = useState(() => (lsGet(railKey) ?? (bleed === true ? '1' : '0')) === '1')
  const [drawer, setDrawer] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const preQuery = useRef('') // ketikan sebelum chunk palette siap; diteruskan ke palette
  const [paletteMounted, setPaletteMounted] = useState(false) // chunk palette baru dipasang saat pertama dibuka

  useEffect(() => {
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(() => void loadPalette())
      return () => window.cancelIdleCallback(id)
    }
    const t = window.setTimeout(() => void loadPalette(), 1500)
    return () => window.clearTimeout(t)
  }, [])

  useEffect(() => {
    lsSet(railKey, collapsed ? '1' : '0')
    const id = requestAnimationFrame(refitMap)
    return () => cancelAnimationFrame(id)
  }, [collapsed, railKey])

  // Pintasan global Command Palette: Ctrl+K / Cmd+K
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        void loadPalette()
        setPaletteMounted(true)
        setPaletteOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const normalizedCrumbs = crumbs.map((c, i) =>
    i === 0 && c.label === 'Jaringan kampus' ? { ...c, label: 'NetTwin Kampus' } : c,
  )
  const page = normalizedCrumbs[normalizedCrumbs.length - 1]?.label
  // Judul tab mengikuti halaman aktif; Shell dirender di setiap halaman, jadi cukup di sini
  useEffect(() => {
    document.title = page ? `${page} · Campus Netmap` : 'Campus Netmap'
  }, [page])

  return (
    <div className="flex h-full w-full min-w-0 bg-(--color-bg) font-body text-(--color-fg) print:h-auto">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-ctl focus:border focus:border-(--color-border-strong) focus:bg-(--color-bg) focus:px-3 focus:py-2 focus:text-body focus:font-title focus:text-(--color-fg) focus:shadow-float"
      >
        Langsung ke konten
      </a>

      <aside
        aria-label="Navigasi"
        className={cx(
          'hidden shrink-0 flex-col justify-between gap-4 overflow-y-auto border-r border-(--color-border) bg-(--color-bg) p-3 lg:flex print:hidden', // gulir bila panel akun terbuka di layar pendek (proyektor 720p)
          collapsed ? 'w-14' : 'w-60',
        )}
      >
        <div className="flex flex-col gap-4">
          <div className={cx('flex items-center px-1', collapsed ? 'justify-center' : 'justify-between gap-2')}>
            {!collapsed && <Brand />}
            <IconButton
              label={collapsed ? 'Lebarkan menu' : 'Ciutkan menu'}
              variant="ghost"
              size="md"
              aria-expanded={!collapsed}
              icon={<PanelLeft aria-hidden="true" className="size-4 shrink-0" />}
              onClick={() => setCollapsed((c) => !c)}
            />
          </div>
          <Nav collapsed={collapsed} />
        </div>
        <RailFooter collapsed={collapsed} />
      </aside>

      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Halaman gulir: konten lewat di bawah header -> progressive blur tepi atas (spec zona 1). Peta (bleed): header padat. */}
        {!bleed && <EdgeBlur />}
        <header
          className={cx(
            'z-50 flex h-13 shrink-0 items-center justify-between gap-2 px-4 sm:px-6 print:hidden',
            // Halaman gulir dipisah oleh pita blur (EdgeBlur), bukan garis; peta (bleed) tetap bergaris karena tanpa blur.
            bleed ? 'sticky top-0 border-b border-(--color-border) bg-(--color-bg)' : 'absolute inset-x-0 top-0',
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <IconButton
              label="Buka menu"
              variant="ghost"
              size="md"
              className="lg:hidden"
              icon={<Menu aria-hidden="true" className="size-4 shrink-0" />}
              onClick={() => setDrawer(true)}
            />
            <span className="min-w-0 truncate text-body font-title text-(--color-fg) lg:hidden">{page ?? 'NetTwin Kampus'}</span>
            <nav aria-label="Breadcrumb" className="hidden min-w-0 lg:block">
              <ol className="flex items-center gap-2 text-body">
                {normalizedCrumbs.map((c, i) => (
                  <Fragment key={i}>
                    {i > 0 && <li aria-hidden="true" className="text-(--color-subtle)"><ChevronRight className="size-4 shrink-0" /></li>}
                    <li className="min-w-0 truncate">
                      {c.href && i < normalizedCrumbs.length - 1
                        ? <a href={c.href} onClick={(e) => onLinkClick(e)} className="text-(--color-muted) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:text-(--color-fg)">{c.label}</a>
                        : <span aria-current={i === normalizedCrumbs.length - 1 ? 'page' : undefined} className={i === normalizedCrumbs.length - 1 ? 'font-title text-(--color-fg)' : 'text-(--color-muted)'}>{c.label}</span>}
                    </li>
                  </Fragment>
                ))}
              </ol>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              aria-label={`Cari cepat (${SHORTCUT})`}
              title={`Cari perangkat, gedung, halaman (${SHORTCUT})`}
              onClick={() => { setPaletteMounted(true); setPaletteOpen(true) }}
              className="inline-flex h-8 pointer-coarse:h-11 cursor-pointer items-center gap-2 rounded-ctl border border-(--color-border) bg-(--color-surface) pr-2 pl-3 text-caption text-(--color-muted) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:border-(--color-border-strong) hover:text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 max-md:size-8 max-md:justify-center max-md:px-0"
            >
              <Search aria-hidden="true" className="size-4 shrink-0" />
              <span className="max-md:hidden">Cari…</span>
              <kbd className="rounded-chip border border-(--color-border) bg-(--color-bg) px-2 py-0.5 font-mono text-micro text-(--color-subtle) max-md:hidden">{SHORTCUT}</kbd>
            </button>
            <StatusPill />
            {actions && <span className="hidden items-center gap-2 lg:flex">{actions}</span>}
            {mobileActions && <span className="flex items-center gap-2 lg:hidden">{mobileActions}</span>}
            <ThemeToggle className={iconButtonCls({ variant: 'secondary', size: 'md' })} />
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className={cx(
            'relative min-h-0 min-w-0 flex-1 focus:outline-none',
            bleed
              ? 'overflow-hidden print:overflow-visible'
              : 'scroll-pt-20 overflow-y-auto px-5 pt-20 pb-6 sm:px-8 sm:pt-22 sm:pb-8 print:overflow-visible print:p-0',
          )}
        >
          {children}
        </main>
      </div>

      <Drawer open={drawer} onClose={() => setDrawer(false)} side="left" label="Menu">
        <div className="flex min-h-full flex-col justify-between gap-4 p-4">
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 px-1">
              <Brand />
              <IconButton
                label="Tutup menu"
                variant="ghost"
                size="md"
                icon={<X aria-hidden="true" className="size-4 shrink-0" />}
                onClick={() => setDrawer(false)}
              />
            </div>
            <Nav collapsed={false} onPicked={() => setDrawer(false)} />
          </div>
          <RailFooter collapsed={false} onPicked={() => setDrawer(false)} />
        </div>
      </Drawer>

      {paletteMounted && (
        <Suspense fallback={paletteOpen ? <PaletteFallback onText={(t) => { preQuery.current = t }} onClose={() => setPaletteOpen(false)} /> : null}>
          <CommandPalette open={paletteOpen} onClose={() => { preQuery.current = ''; setPaletteOpen(false) }} initialQuery={() => preQuery.current} />
        </Suspense>
      )}
    </div>
  )
}
