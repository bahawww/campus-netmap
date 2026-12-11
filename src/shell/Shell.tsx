// Frame NetTwin di atas Astryx: AppShell + TopNav + SideNav, MobileNav otomatis di bawah lg. Props halaman (crumbs, actions, bleed) tetap sama.
import { createContext, lazy, Suspense, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { AppShell } from '@astryxdesign/core/AppShell'
import { Badge } from '@astryxdesign/core/Badge'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Breadcrumbs, BreadcrumbItem } from '@astryxdesign/core/Breadcrumbs'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { Kbd } from '@astryxdesign/core/Kbd'
import { SideNav, SideNavHeading, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav'
import { TopNav } from '@astryxdesign/core/TopNav'
import {
  Activity,
  ChevronRight,
  FileText,
  Gauge,
  LayoutGrid,
  Map as MapIcon,
  Monitor,
  Moon,
  Search,
  Server,
  Sun,
  TriangleAlert,
  Check,
  ChevronLeft,
  Bell,
  ChevronDown,
  LogOut,
  UserRound,
  Users,
} from '../icons'
import { isOpen, refreshAlarms, useAlarms } from '../alarms'
import { cachedRole, useMe, useSync } from '../collab'
import '../rejectNotice'
import { fmtAgo, refreshLive, SOURCE_NAME, useLive } from '../live'
import { fmtAge, refreshMetrics, useMetrics, useSyncAge } from '../metrics/client'
import { CONNECTION, useConnection } from '../connection'
import { isSectionChange, navigate, onLinkClick, useRoute } from '../router'
import { PRODUCT_NAME } from '../labels'
import { createPortal } from 'react-dom'
import { cx, floating } from '../ui'
import { Avatar } from '../account/Avatar'
import { ROLE } from '../account/roles'
import { useTheme, type ThemeMode } from '../theme'
import { useEditRail } from './editRail'
import { usePhone } from './phone'
import { BottomNav, isActive } from './BottomNav'
import { HealthCard } from './HealthCard'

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
    label: 'Inventaris',
    items: [
      { href: '/perangkat', label: 'Perangkat', icon: Server },
      { href: '/pemantauan', label: 'Pemantauan', icon: Gauge },
    ],
  },
  {
    label: 'Pelaporan',
    items: [{ href: '/laporan', label: 'Laporan SLA', icon: FileText }],
  },
]

const lsGet = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* abaikan */ } }
const ssGet = (k: string) => { try { return sessionStorage.getItem(k) } catch { return null } }
const ssSet = (k: string, v: string) => { try { sessionStorage.setItem(k, v) } catch { /* abaikan */ } }

// D8: di 1024-1279 sidebar otomatis jadi rail. Membuka rail di lebar ini hanya berlaku untuk sesi (fw.rail.narrow),
// dan tidak menimpa pilihan tetap fw.rail untuk layar lebar. Di bawah lg sidebar berupa laci (AppShell mobileNav).
const NARROW_MQ = '(min-width: 1024px) and (max-width: 1279.98px)'
const isNarrow = () => typeof matchMedia === 'function' && matchMedia(NARROW_MQ).matches
const railCollapsed = (narrow: boolean) => (narrow ? (ssGet('fw.rail.narrow') ?? '1') === '1' : lsGet('fw.rail') === '1')
// Di bawah lg AppShell memakai bilah ponsel yang hanya menampilkan `heading`, bukan startContent: judul halaman lewat heading (usePhone)
const refitMap = () => window.dispatchEvent(new Event('resize')) // MapLibre perlu tahu kontainernya berubah lebar

// Pintasan lewat router SPA; SideNavItem/Breadcrumb meneruskan MouseEvent dari tautan yang sama
const spa = (e: ReactMouseEvent) => onLinkClick(e as ReactMouseEvent<HTMLAnchorElement>)

// Item navigasi berkelompok (redesign 2026-12): Operasi, Inventaris, Pelaporan, lalu Admin (Akses, hanya peran admin).
// Badge Alarm = alarm terbuka (merah), badge Anomali AI = anomali aktif (abu-abu), dari store yang sama dengan halamannya.
function NavSections() {
  const path = useRoute((s) => s.path)
  const openAlarms = useAlarms((s) => s.active.filter(isOpen).length)
  const anomalies = useMetrics((s) => s.anomalies?.length ?? 0)
  // Sebelum /api/me menjawab: peran tersimpan peramban ini, atau slot kosong setinggi item supaya sidebar tidak bergeser saat Akses muncul
  const role = useMe((s) => s.role) ?? cachedRole()
  const aksesItem = (inert?: boolean) => (
    <SideNavSection title="Admin">
      <SideNavItem href="/akses" label="Akses" icon={<Users aria-hidden="true" className="size-5" />} isSelected={!inert && isActive(path, '/akses')} onClick={inert ? undefined : spa} />
    </SideNavSection>
  )
  return (
    <>
      {NAV_GROUPS.map((group) => (
        <SideNavSection key={group.label} title={group.label}>
          {group.items.map((item) => {
            const Icon = item.icon
            const alarm = item.href === '/alarm' ? openAlarms : 0
            const anom = item.href === '/anomali' ? anomalies : 0
            return (
              <SideNavItem
                key={item.href}
                href={item.href}
                label={item.label}
                icon={<Icon aria-hidden="true" className="size-5" />}
                isSelected={isActive(path, item.href)}
                aria-label={alarm > 0 ? `${item.label}, ${alarm} terbuka` : anom > 0 ? `${item.label}, ${anom} aktif` : undefined}
                endContent={alarm > 0 ? <Badge variant="error" label={alarm > 99 ? '99+' : String(alarm)} /> : anom > 0 ? <Badge variant="neutral" label={anom > 99 ? '99+' : String(anom)} /> : undefined}
                onClick={spa}
              />
            )
          })}
        </SideNavSection>
      ))}
      {role === 'admin' && aksesItem()}
      {role === null && <div aria-hidden="true" inert className="invisible">{aksesItem(true)}</div>}
    </>
  )
}

// Kaki sidebar: kartu Kesehatan jaringan lalu tombol Cari (Ctrl K). Saat rail tertutup hanya tombol ikon.
function RailFooter({ railed, onSearch }: { railed: boolean; onSearch: () => void }) {
  if (railed) {
    return (
      <Tooltip content={`Cari (${SHORTCUT})`}>
        <IconButton label={`Cari cepat (${SHORTCUT})`} variant="ghost" size="md" icon={<Search aria-hidden="true" className="size-5" />} onClick={onSearch} />
      </Tooltip>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <HealthCard />
      <button
        type="button"
        onClick={onSearch}
        aria-label={`Cari cepat (${SHORTCUT})`}
        className="inline-flex h-9 w-full cursor-pointer items-center gap-2 rounded-ctl border border-(--color-border) bg-(--color-card) px-3 text-caption text-(--color-muted) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:border-(--color-border-strong) hover:text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
      >
        <Search aria-hidden="true" className="size-4 shrink-0" />
        <span>Cari</span>
        <span className="ml-auto"><Kbd keys="mod+k" /></span>
      </button>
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

// Akun di topbar kanan: avatar saja, tautan ke halaman Akun saya (profil, kata sandi, keluar) di dalam app.
// H26: avatar membuka menu akun (Akun saya, Akses untuk admin, Tema, Keluar), juga jalan ke Akses dan Akun di ponsel (M1)
const THEME_ORDER: ThemeMode[] = ['light', 'dark', 'system']
function UserBlock() {
  const { name, username, role } = useMe()
  const active = useRoute((s) => isActive(s.path, '/akun') || isActive(s.path, '/akses'))
  const mode = useTheme((s) => s.mode)
  const setMode = useTheme((s) => s.setMode)
  const roleLabel = role ? ROLE[role].label : ''
  const label = `Menu akun: ${name}${roleLabel ? ` (${roleLabel})` : ''}`
  return (
    <DropdownMenu
      placement="below"
      alignment="end"
      menuWidth={240}
      header={
        <div className="px-3 pt-2 pb-1">
          <p className="truncate font-title text-body text-(--color-fg)">{name}</p>
          {roleLabel && <p className="text-caption text-(--color-muted)">{roleLabel}</p>}
        </div>
      }
      items={[
        { id: 'akun', label: 'Akun saya', icon: <UserRound aria-hidden="true" className="size-4" />, href: '/akun', onClick: (e: ReactMouseEvent) => { e.preventDefault(); navigate('/akun') } },
        ...(role === 'admin' ? [{ id: 'akses', label: 'Akses', icon: <Users aria-hidden="true" className="size-4" />, href: '/akses', onClick: (e: ReactMouseEvent) => { e.preventDefault(); navigate('/akses') } }] : []),
        { type: 'divider' as const },
        {
          type: 'section' as const,
          id: 'tema',
          title: 'Tema',
          items: THEME_ORDER.map((m) => ({
            id: `tema-${m}`,
            label: THEME_NAME[m],
            icon: (() => { const I = THEME_ICON[m]; return <I aria-hidden="true" className="size-4" /> })(),
            endContent: mode === m ? <Check aria-label="dipakai" className="size-4" /> : undefined,
            onClick: () => setMode(m),
          })),
        },
        { type: 'divider' as const },
        { id: 'keluar', label: 'Keluar', icon: <LogOut aria-hidden="true" className="size-4" />, href: '/logout' },
      ]}
      renderTrigger={(p) => (
        <button
          {...p}
          type="button"
          aria-label={label}
          title={label}
          className={cx(
            'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-ctl pr-1 pl-0.5 transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:h-11 pointer-coarse:min-w-11 hover:bg-(--color-surface)',
            active && 'bg-(--color-surface-accent)',
          )}
        >
          <Avatar name={name} seed={username || name} size="sm" />
          <ChevronDown aria-hidden="true" className="size-3.5 text-(--color-muted) max-sm:hidden" />
        </button>
      )}
    />
  )
}

function StatusPill() {
  const [open, setOpen] = useState(false)
  const [reloading, setReloading] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const conn = useConnection()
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

  // Label, nada, dan teks pembaca layar dari satu store (F5); selama memeriksa titik disembunyikan tapi lebarnya dicadangkan
  const { label, tone } = conn
  const pending = conn.key === 'checking'

  // Label terakhir yang stabil (Live / Data contoh) diingat per peramban untuk cadangan lebar saat muat berikutnya
  const [lastLabel] = useState(() => { try { return localStorage.getItem('fw.status.label') ?? 'Data contoh' } catch { return 'Data contoh' } })
  useEffect(() => { if (label === 'Live' || label === 'Data contoh') try { localStorage.setItem('fw.status.label', label) } catch { /* penyimpanan diblokir */ } }, [label])

  const liveDetail = conn.key === 'demo'
    ? CONNECTION.demo.description
    : !liveEnabled
      ? `${SOURCE_NAME[liveSource]} (dimatikan)`
      : !liveOk
        ? `${SOURCE_NAME[liveSource]} (terputus)`
        : liveStale
          ? `${SOURCE_NAME[liveSource]} (tertunda)`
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
          'inline-flex h-8 pointer-coarse:h-11 cursor-pointer items-center gap-2 rounded-ctl px-2 text-caption whitespace-nowrap text-(--color-muted) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 max-sm:justify-center',
          tone === 'error' && 'text-(--color-error)',
        )}
      >
        <span className={cx('inline-flex', pending && 'invisible')}><StatusDot variant={tone} label={label} /></span>
        {/* Selama sumber belum diketahui, lebar dicadangkan untuk label kunjungan terakhir (::after tanpa teks DOM), jadi topbar tidak bergeser dan tidak ada celah sesudahnya */}
        <span className="grid after:invisible after:col-start-1 after:row-start-1 after:content-(--status-rsv) max-sm:after:hidden" style={{ '--status-rsv': JSON.stringify(pending ? lastLabel : label) } as CSSProperties}>
          <span className={cx('col-start-1 row-start-1 max-sm:hidden', pending && 'invisible')}>{label}</span>
          {/* M6: di ponsel titik tetap diberi teks pendek (Live, Contoh), bukan titik saja */}
          <span aria-hidden="true" className={cx('col-start-1 row-start-1 sm:hidden', pending && 'invisible')}>{conn.short}</span>
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Rincian status koneksi"
          className="pop absolute top-full right-0 z-40 mt-2 w-72 max-w-[calc(100vw-24px)] rounded-card border border-(--color-border) bg-(--color-bg) p-4 text-body text-(--color-fg) shadow-float"
        >
          <div className="mb-3 flex items-center justify-between gap-2 rule-b pb-2">
            <span className="font-title text-(--color-fg)">Status koneksi</span>
            <Badge variant={tone} label={label} />
          </div>
          <p className="mb-3 text-caption text-(--color-muted)">{conn.description}</p>
          <dl className="flex flex-col gap-2 text-caption">
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-(--color-muted)">Status perangkat</dt>
              <dd className="min-w-0 text-right text-(--color-fg)">{liveDetail}</dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-(--color-muted)">Metrik</dt>
              <dd className={cx('min-w-0 text-right tabular-nums', metricsErr ? 'text-(--color-error)' : 'text-(--color-fg)')}>{metricsDetail}</dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-(--color-muted)">Sinkronisasi tim</dt>
              <dd className={cx('min-w-0 text-right', collabStatus === 'offline' ? 'text-(--color-error)' : 'text-(--color-fg)')}>{collabDetail}</dd>
            </div>
          </dl>
          <div className="mt-3 rule-t pt-3">
            <Button
              label="Muat ulang sekarang"
              variant="secondary"
              size="sm"
              isLoading={reloading}
              width="100%"
              onClick={() => void handleReload()}
            />
          </div>
        </div>
      )}
    </div>
  )
}

// Lonceng: pintasan ke Alarm. Titik merah selama ada alarm terbuka (belum ditangani); label menyebut jumlahnya.
function AlarmBell() {
  const open = useAlarms((s) => s.active.filter(isOpen).length)
  const active = useRoute((s) => isActive(s.path, '/alarm'))
  const label = open > 0 ? `Notifikasi: ${open} alarm belum ditangani` : 'Notifikasi: tidak ada alarm baru'
  return (
    <a
      href="/alarm"
      onClick={(e) => onLinkClick(e)}
      aria-label={label}
      title={label}
      className={cx(
        'relative inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-ctl text-(--color-muted) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface) hover:text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:size-11',
        active && 'text-(--color-fg)',
      )}
    >
      <Bell aria-hidden="true" className="size-4" />
      {open > 0 && <span aria-hidden="true" data-dot="" className="absolute top-1.5 right-1.5 size-2 rounded-full bg-(--color-error-fill) ring-2 ring-(--color-bg) pointer-coarse:top-2.5 pointer-coarse:right-2.5" />}
    </a>
  )
}

// Tema: Sistem, Terang, Gelap; klik memutar. Lewat src/theme.ts, sama dengan pengaturan lama.
const THEME_ICON = { system: Monitor, light: Sun, dark: Moon } as const
const THEME_NAME: Record<ThemeMode, string> = { system: 'Sistem', light: 'Terang', dark: 'Gelap' }
function ThemeCycle() {
  const mode = useTheme((s) => s.mode)
  const cycle = useTheme((s) => s.cycle)
  const I = THEME_ICON[mode]
  // H5: tooltip terlihat untuk ikon tema; di ponsel tema ada di menu avatar
  return (
    <span className="max-sm:hidden">
      <Tooltip content={`Tema: ${THEME_NAME[mode]}. Klik untuk ganti`}>
        <IconButton
          label={`Tema: ${THEME_NAME[mode]}. Klik untuk ganti`}
          variant="ghost"
          size="md"
          icon={<I aria-hidden="true" className="size-4" />}
          onClick={cycle}
        />
      </Tooltip>
    </span>
  )
}

export interface Crumb { label: string; href?: string }

// Kunci pintasan sesuai OS: ⌘K di Mac/iOS, Ctrl K di lainnya
const IS_APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
const SHORTCUT = IS_APPLE ? '⌘K' : 'Ctrl K'
// Pil ALPHA di merek hanya di alpha.louvre.my.id (cabang uji), bukan di produksi
const IS_ALPHA = typeof location !== 'undefined' && String(location.hostname ?? '').startsWith('alpha.')

type Bleed = boolean | 'split' // isi memenuhi area tanpa padding dan tanpa gulir halaman: true = peta penuh, 'split' = panel terbelah
type PageChrome = { crumbs: Crumb[]; bleed?: Bleed }
type Frame = { setPage: (p: PageChrome) => void; actions: HTMLElement | null; mobileActions: HTMLElement | null }
const FrameCtx = createContext<Frame | null>(null)

// Props chrome per halaman. Di dalam ShellFrame (App) hanya menyetel crumbs/bleed dan memasang actions lewat portal, sehingga sidebar,
// topbar, dan palette tetap terpasang saat pindah halaman (dulu dibongkar dan dibangun ulang tiap rute: ~60 ms removeChild + render).
// Tanpa ShellFrame (halaman dirender sendiri, mis. di tes) Shell membungkus dirinya dengan frame.
export default function Shell({ crumbs, actions, mobileActions, children, bleed }: {
  crumbs: Crumb[]; actions?: ReactNode; mobileActions?: ReactNode; children: ReactNode; bleed?: Bleed
}) {
  const frame = useContext(FrameCtx)
  const key = JSON.stringify(crumbs)
  // Layout effect: frame sudah berganti crumbs/padding sebelum lukisan pertama halaman baru (juga di dalam flushSync view transition)
  useLayoutEffect(() => { frame?.setPage({ crumbs, bleed }) }, [frame, key, bleed]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!frame) return <ShellFrame><Shell crumbs={crumbs} actions={actions} mobileActions={mobileActions} bleed={bleed}>{children}</Shell></ShellFrame>
  return (
    <>
      {children}
      {actions && frame.actions && createPortal(actions, frame.actions)}
      {mobileActions && frame.mobileActions && createPortal(mobileActions, frame.mobileActions)}
    </>
  )
}

// Frame NetTwin, dipasang sekali di App untuk semua halaman ber-Shell
export function ShellFrame({ children }: { children: ReactNode }) {
  const [{ crumbs, bleed }, setPage] = useState<PageChrome>({ crumbs: [{ label: 'Jaringan kampus' }] })
  const [actionsEl, setActionsEl] = useState<HTMLElement | null>(null)
  const [mobileActionsEl, setMobileActionsEl] = useState<HTMLElement | null>(null)
  const frame = useMemo(() => ({ setPage, actions: actionsEl, mobileActions: mobileActionsEl }), [actionsEl, mobileActionsEl])
  // Wadah gulir kini bertahan antarhalaman: pindah seksi mulai dari atas seperti saat frame masih dipasang ulang; item dalam seksi yang sama tidak
  const path = useRoute((r) => r.path)
  const slot = useRef<HTMLDivElement>(null)
  const prevPath = useRef(path)
  useLayoutEffect(() => {
    if (!isSectionChange(prevPath.current, path)) { prevPath.current = path; return }
    prevPath.current = path
    for (let el = slot.current?.parentElement; el && el !== document.body; el = el.parentElement) if (el.scrollTop) el.scrollTop = 0
  }, [path])
  // Satu pilihan rail untuk semua halaman: buka/ciut tetap sama saat pindah menu
  const [narrow, setNarrow] = useState(isNarrow)
  const [collapsed, setCollapsedState] = useState(() => railCollapsed(isNarrow()))
  const setCollapsed = (v: boolean) => {
    setCollapsedState(v)
    if (narrow) ssSet('fw.rail.narrow', v ? '1' : '0')
    else lsSet('fw.rail', v ? '1' : '0')
  }
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const mq = matchMedia(NARROW_MQ)
    const onChange = () => { setNarrow(mq.matches); setCollapsedState(railCollapsed(mq.matches)) }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  // Saat mengedit rail ikon dipaksa tanpa menyentuh pilihan tersimpan pengguna
  const editing = useEditRail((s) => s.on)
  const phoneEditing = useEditRail((s) => s.phone) // editor ponsel punya navbar sendiri
  const railed = collapsed || editing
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

  // Lebar konten berubah seketika (Astryx tidak men-tween lebar rail): MapLibre cukup diberi tahu sekali
  useEffect(() => {
    const id = requestAnimationFrame(refitMap)
    return () => cancelAnimationFrame(id)
  }, [railed])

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

  // H5: breadcrumb mulai dari halaman; akar produk (nama lama Jaringan kampus) dibuang bila ada halaman sesudahnya
  const isRoot = (c: Crumb) => c.label === 'Jaringan kampus' || c.label === PRODUCT_NAME
  const normalizedCrumbs = crumbs.length > 1 && isRoot(crumbs[0]) ? crumbs.slice(1) : crumbs.map((c) => (isRoot(c) ? { ...c, label: PRODUCT_NAME } : c))
  const page = normalizedCrumbs[normalizedCrumbs.length - 1]?.label
  // L4: judul tab memakai satu nama produk
  useEffect(() => {
    document.title = page && page !== PRODUCT_NAME ? `${page} · ${PRODUCT_NAME}` : PRODUCT_NAME
  }, [page])

  const last = normalizedCrumbs.length - 1
  const phone = usePhone()
  // Ponsel: tombol kembali hanya di halaman detail, ke crumb bertautan terakhir sebelum halaman ini
  const backCrumb = [...normalizedCrumbs.slice(0, last)].reverse().find((c) => c.href)
  const backHref = backCrumb?.href
  const backLabel = backCrumb?.label ?? ''
  return (
    <>
      {/* Navbar bawah dalam alur normal: AppShell mengisi sisa tinggi, bukan 100dvh penuh */}
      <div className="flex h-dvh flex-col">
        <div className="min-h-0 flex-1">
          <AppShell
            height="fill"
            style={{ height: '100%' }}
            contentPadding={0}
            mobileNav={{ breakpoint: 'lg', hasToggle: false }}
            topNav={(
              <TopNav
                label="Navigasi utama"
                heading={phone ? (
                  <span className="flex min-w-0 items-center gap-1">
                    {backHref && (
                      <a href={backHref} onClick={spa} aria-label={`Kembali ke ${backLabel}`} className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-ctl text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2">
                        <ChevronLeft aria-hidden="true" className="size-5" />
                      </a>
                    )}
                    <span className="min-w-0 truncate font-figure text-title text-(--color-fg)">{page ?? PRODUCT_NAME}</span>
                  </span>
                ) : undefined}
                startContent={(
                  <div className="flex min-w-0 items-center gap-2">
                    {/* Breadcrumb penuh mulai lg; di bawahnya judul halaman lewat heading */}
                    <div className="hidden min-w-0 lg:block">
                      <Breadcrumbs label="Breadcrumb" separator={<ChevronRight aria-hidden="true" className="size-4 shrink-0 text-(--color-subtle)" />}>
                        {normalizedCrumbs.map((c, i) => (
                          <BreadcrumbItem
                            key={i}
                            href={c.href && i < last ? c.href : undefined}
                            isCurrent={i === last}
                            onClick={c.href && i < last ? spa : undefined}
                          >
                            {c.label}
                          </BreadcrumbItem>
                        ))}
                      </Breadcrumbs>
                    </div>
                  </div>
                )}
                endContent={(
                  <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                    <button
                      type="button"
                      aria-label={`Cari cepat (${SHORTCUT})`}
                      title={`Cari perangkat, gedung, halaman (${SHORTCUT})`}
                      onClick={() => { setPaletteMounted(true); setPaletteOpen(true) }}
                      className="inline-flex h-8 pointer-coarse:h-11 cursor-pointer items-center gap-2 rounded-ctl border border-(--color-border) bg-(--color-surface) pr-2 pl-2.5 text-caption text-(--color-muted) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:border-(--color-border-strong) hover:text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 max-md:size-8 max-md:justify-center max-md:p-0 xl:w-75"
                    >
                      <Search aria-hidden="true" className="size-4 shrink-0" />
                      <span className="truncate max-md:hidden">Cari perangkat, gedung, halaman</span>
                      <span className="ml-auto max-md:hidden"><Kbd keys="mod+k" /></span>
                    </button>
                    <StatusPill />
                    <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-(--color-border) max-sm:hidden" />
                    <AlarmBell />
                    {/* Slot portal actions halaman (Shell); kosong = tidak memakan celah */}
                    <span ref={setActionsEl} className="hidden items-center gap-2 lg:flex lg:empty:hidden" />
                    <span ref={setMobileActionsEl} className="flex items-center gap-2 empty:hidden lg:hidden" />
                    <ThemeCycle />
                    <UserBlock />
                  </div>
                )}
              />
            )}
            sideNav={(
              <SideNav
                collapsible={{ isCollapsed: railed, onCollapsedChange: (v) => { if (!editing) setCollapsed(v) } }}
                header={(
                  <SideNavHeading
                    heading={PRODUCT_NAME}
                    subheading="Jaringan kampus"
                    icon={<span className="grid size-7.5 shrink-0 place-items-center rounded-ctl bg-(--color-accent-fill) text-(--color-on-fill)"><LogoMark className="size-5" /></span>}
                    headerEndContent={IS_ALPHA ? <span className="rounded-full bg-(--color-surface-accent) px-1.5 text-micro font-figure text-(--color-accent-text)">ALPHA</span> : undefined}
                  />
                )}
                footer={<RailFooter railed={railed} onSearch={() => { setPaletteMounted(true); setPaletteOpen(true) }} />}
              >
                <NavSections />
              </SideNav>
            )}
          >
            {/* Peta penuh: isi mengisi area main tanpa padding; halaman lain memakai padding standar */}
            {/* data-vt-page: area yang bersilang-pudar saat pindah halaman (M1, tokens.css) */}
            <div ref={slot} data-vt-page className={cx('min-h-0 min-w-0', bleed ? 'h-full' : 'px-4 pt-4 pb-12 sm:px-7 sm:pt-6 lg:pb-8', 'print:h-auto print:p-0')}>
              <FrameCtx.Provider value={frame}>{children}</FrameCtx.Provider>
            </div>
          </AppShell>
        </div>
        {!phoneEditing && <BottomNav />}
      </div>

      {paletteMounted && (
        <Suspense fallback={paletteOpen ? <PaletteFallback onText={(t) => { preQuery.current = t }} onClose={() => setPaletteOpen(false)} /> : null}>
          <CommandPalette open={paletteOpen} onClose={() => { preQuery.current = ''; setPaletteOpen(false) }} initialQuery={() => preQuery.current} />
        </Suspense>
      )}
    </>
  )
}
