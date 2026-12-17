// Frame Campus NetMap: AppShell + TopNav + SideNav (./frame), bilah ponsel otomatis di bawah lg. Revisi nav: logo (tombol ciut), judul, cari, tema, avatar di topbar; sidebar hanya menu.
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { Badge, BreadcrumbItem, Breadcrumbs, Button, IconButton, Kbd, Popover, SegmentedControl, SegmentedControlItem, StatusDot, Tooltip } from '../ui'
import { cn } from '../ui/cn'
import { AppShell, SideNav, SideNavItem, SideNavSection, TopNav, useSideNavCollapse } from './frame'
import {
  ChevronRight,
  FileText,
  Gauge,
  LayoutGrid,
  Map as MapIcon,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Server,
  Sun,
  TriangleAlert,
  LogOut,
  UserRound,
  Users,
} from '../icons'
import { isOpen, refreshAlarms, useAlarms } from '../alarms'
import { cachedRole, useMe, useSync } from '../collab'
import '../rejectNotice'
import { fmtAgo, refreshLive, SOURCE_NAME, useLive } from '../live'
import { fmtAge, refreshMetrics, useMetrics, useSyncAge } from '../metrics/client'
import { useConnection } from '../connection'
import { isSectionChange, onLinkClick, useRoute } from '../router'
import { CAMPUS, PRODUCT_NAME } from '../labels'
import { useDataStore } from '../dataStore'
import { createPortal } from 'react-dom'
import { Avatar } from '../account/Avatar'
import { ROLE } from '../account/roles'
import { useTheme, type ThemeMode } from '../theme'
import { useEditRail } from './editRail'
import { useMedia, usePhone } from './phone'
import { NotificationBell } from './NotificationBell'
import { BottomNav, isActive, subGroupFor } from './BottomNav'
import { CriticalAlarm } from './CriticalAlarm'
import CommandPalette from '../components/CommandPalette'

interface NavItem {
  href: string
  label: string
  icon: typeof LayoutGrid
}

// Opsi A, revisi: menu dikelompokkan menurut tugas. Akses (admin) tepat di bawah Laporan, Akun di menu avatar topbar.
const NAV_GROUPS: readonly { label: string; items: readonly NavItem[] }[] = [
  {
    label: 'Pantau',
    items: [
      { href: '/', label: 'Ringkasan', icon: LayoutGrid },
      { href: '/digital-twin', label: 'Digital twin', icon: MapIcon },
      { href: '/pemantauan', label: 'Pemantauan', icon: Gauge },
    ],
  },
  {
    label: 'Insiden',
    items: [
      { href: '/alarm', label: 'Alarm', icon: TriangleAlert },
    ],
  },
  {
    label: 'Aset dan laporan',
    items: [
      { href: '/perangkat', label: 'Perangkat', icon: Server },
      { href: '/laporan', label: 'Laporan', icon: FileText },
    ],
  },
]

// Lebar sidebar opsi A: 240 terbuka, rail ikon 56
const SIDE_OPEN = 240, SIDE_RAIL = 56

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
// Item sidebar: klik pointer melepas fokus link, supaya tombol pintas halaman berikutnya (j/k, /) tidak menyalakan cincin fokus di item aktif; Enter papan ketik (detail 0) tetap fokus
const navClick = (e: ReactMouseEvent) => { spa(e); if (e.detail > 0) (e.currentTarget as HTMLElement).blur() }

// Item navigasi: ikon satu kolom. Alarm: jumlah alarm terbuka (merah), juga di atas ikon saat rail. Perangkat: jumlah perangkat (abu).
function NavSections() {
  const path = useRoute((s) => s.path)
  const openAlarms = useAlarms((s) => s.active.filter(isOpen).length)
  const devices = useDataStore((s) => s.data?.devices.features.length ?? 0)
  const { isCollapsed } = useSideNavCollapse()
  // Sebelum /api/me menjawab: peran tersimpan peramban ini, atau slot kosong setinggi item supaya menu tidak bergeser saat Akses muncul
  const role = useMe((s) => s.role) ?? cachedRole()
  return (
    <>
      {NAV_GROUPS.map((group, gi) => (
        <SideNavSection key={group.label} title={group.label}>
          {group.items.map((item) => {
            const Icon = item.icon
            const n = item.href === '/alarm' ? openAlarms : 0
            const count = item.href === '/perangkat' ? devices : 0
            const badge = n > 99 ? '99+' : String(n)
            return (
              <SideNavItem
                key={item.href}
                href={item.href}
                label={item.label}
                icon={(
                  <span className="relative inline-flex">
                    <Icon aria-hidden="true" className="size-5" />
                    {isCollapsed && n > 0 && (
                      <span aria-hidden="true" className="absolute -top-1.5 left-3 min-w-4 rounded-pill bg-error-fill px-1 text-center text-micro leading-4 text-on-fill tabular-nums ring-2 ring-bg">{badge}</span>
                    )}
                  </span>
                )}
                selectedIcon={(
                  <span className="relative inline-flex text-cta">
                    <Icon aria-hidden="true" className="size-5" />
                    {isCollapsed && n > 0 && (
                      <span aria-hidden="true" className="absolute -top-1.5 left-3 min-w-4 rounded-pill bg-error-fill px-1 text-center text-micro leading-4 text-on-fill tabular-nums ring-2 ring-bg">{badge}</span>
                    )}
                  </span>
                )}
                isSelected={isActive(path, item.href)}
                aria-label={n > 0 ? `${item.label}, ${n} terbuka` : count > 0 ? `${item.label}, ${count}` : undefined}
                endContent={n > 0
                  ? <span className="box-border inline-grid h-4.5 min-w-4.5 place-items-center rounded-pill bg-error-fill px-list text-micro leading-4.5 font-title text-on-fill tabular-nums">{badge}</span>
                  : count > 0 ? <span className="text-caption text-muted tabular-nums">{count}</span> : undefined}
                onClick={navClick}
              />
            )
          })}
          {gi === NAV_GROUPS.length - 1 && role === 'admin' && (
            <SideNavItem href="/akses" label="Akses" icon={<Users aria-hidden="true" className="size-5" />} selectedIcon={<Users aria-hidden="true" className="size-5 text-cta" />} isSelected={isActive(path, '/akses')} onClick={navClick} />
          )}
          {gi === NAV_GROUPS.length - 1 && role === null && (
            <div aria-hidden="true" inert className="invisible">
              <SideNavItem href="/akses" label="Akses" icon={<Users aria-hidden="true" className="size-5" />} />
            </div>
          )}
        </SideNavSection>
      ))}
    </>
  )
}

// Revisi: logo di kiri topbar juga tombol ciutkan sidebar. Lebarnya sama dengan sidebar (240 terbuka, 56 rail), jadi garis kanannya
// segaris dengan sidebar. Saat kursor atau fokus di atasnya, logo berganti ikon panel. Satu kampus saja: Polines teks kecil, tanpa pemilih.
function BrandToggle({ railed, disabled, onToggle }: { railed: boolean; disabled: boolean; onToggle: () => void }) {
  const act = railed ? 'Lebarkan sidebar' : 'Ciutkan sidebar'
  const Panel = railed ? PanelLeftOpen : PanelLeftClose
  return (
    <div className="box-border flex h-13 shrink-0 items-center px-2" style={{ width: railed ? SIDE_RAIL : SIDE_OPEN }}>
      <Tooltip content={`${act} (${TOGGLE_KEY})`}>
        <button
          // native: tombol logo berpindah ikon saat hover (marker grup), bukan tombol aksi biasa
          type="button"
          aria-label={`${PRODUCT_NAME} ${CAMPUS.short}, ${act.toLowerCase()}`}
          aria-keyshortcuts={IS_APPLE ? 'Meta+B' : 'Control+B'}
          aria-expanded={!railed}
          disabled={disabled}
          onClick={onToggle}
          className={cn('group inline-flex min-w-0 cursor-pointer items-center gap-2 rounded-ctl border-0 bg-transparent text-left disabled:cursor-default', COLORS, RING, !disabled && 'hover:bg-fill-tertiary', railed ? 'size-10 justify-center' : 'p-1 pr-2')}
        >
          <span className="relative inline-flex size-7 shrink-0 items-center justify-center text-cta">
            <LogoMark className={cn('size-7 transition-opacity duration-fast', !disabled && 'group-hover:opacity-0 group-focus-visible:opacity-0')} />
            {!disabled && <Panel aria-hidden="true" className="absolute size-5 opacity-0 transition-opacity duration-fast group-hover:opacity-100 group-focus-visible:opacity-100" />}
          </span>
          {!railed && (
            <span className="flex min-w-0 flex-col">
              <span className="text-body-lg leading-4.5 font-title whitespace-nowrap text-fg" style={{ letterSpacing: '-0.01em' }}>{PRODUCT_NAME}</span>
              <span className="text-caption leading-4 whitespace-nowrap text-muted">{CAMPUS.short}</span>
            </span>
          )}
        </button>
      </Tooltip>
    </div>
  )
}

// Ponsel: logo dan nama aplikasi di kiri bilah atas (bukan nama halaman, yang sudah jadi judul h1 di halaman); ketuk = Ringkasan.
// Nama hanya tampil bila ruang sisa di kiri cukup utuh (container query); bila bilah penuh (aksi halaman, kapsul alarm, layar 320 px)
// tinggal logo, tidak pernah terpotong atau menimpa tombol. Nama tetap ada di aria-label.
function PhoneBrand() {
  return (
    <div className="@container me-2 w-screen min-w-0 shrink grow-0">
      <a href="/" onClick={spa} aria-label={`${PRODUCT_NAME}, ke Ringkasan`} className={cn('box-border inline-flex min-h-11 min-w-11 max-w-full items-center gap-2 rounded-ctl pr-1 pl-0 text-fg no-underline', COLORS, RING)}>
        <LogoMark className="size-7 shrink-0 text-cta" />
        <span className="nm-brand-name text-title font-title whitespace-nowrap">{PRODUCT_NAME}</span>
      </a>
    </div>
  )
}

// Cari di tengah topbar: satu tombol ke palette Ctrl K
function TopSearch({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      // native: pemicu berbentuk kolom cari, bukan tombol aksi biasa
      type="button"
      aria-label={`Cari atau lompat (${SHORTCUT})`}
      title={`Cari halaman, perangkat, atau alarm (${SHORTCUT})`}
      onClick={onOpen}
      className={cn('flex h-9 coarse:min-h-11 w-104 max-w-full cursor-pointer items-center gap-2 rounded-pill border-0 bg-fill-tertiary pr-1 pl-3 text-body text-muted hover:text-fg', COLORS, RING)}
    >
      <Search aria-hidden="true" className="size-4 shrink-0" />
      <span className="flex-1 text-left whitespace-nowrap">Cari halaman, perangkat, atau alarm</span>
      <Kbd keys="mod+k" />
    </button>
  )
}

// Logo Campus NetMap "Cermin Kembar": segi enam dibelah dua, kiri padat (gedung nyata), kanan garis (kembaran digital). Bentuknya sama dengan public/favicon.svg.
function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={className} fill="currentColor">
      <path d="M29.6 5.4L29.6 58.6L7.75 46L7.75 18Z" />
      <path fillRule="evenodd" d="M34.4 5.4L56.25 18L56.25 46L34.4 58.6ZM39.86 45.3L50.79 39L50.79 25L39.86 18.7Z" />
    </svg>
  )
}

// Akun di topbar kanan: avatar saja, tautan ke halaman Akun saya (profil, kata sandi, keluar) di dalam app.
// H26: avatar membuka menu akun (Akun saya, Akses untuk admin, Tema, Keluar), juga jalan ke Akses dan Akun di ponsel (M1)
const THEME_ORDER: ThemeMode[] = ['light', 'dark', 'system']
const RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta'
const COLORS = 'transition-colors duration-fast ease-out'
const MENU_ITEM = 'flex min-h-8 items-center gap-2 rounded-ctl px-2 text-fg no-underline outline-cta nm-hover-muted coarse:min-h-11 max-lg:min-h-12 max-lg:text-body-lg'
const MENU_ICO = 'size-4 shrink-0 max-lg:size-6'
const MENU_RULE = 'm-0 my-1 border-0 border-t border-hairline'

// Menu akun (Dropdown R): popover tertambat (juga di ponsel), bukan menu, supaya baris tema bisa berupa tiga tombol ikon.
function UserBlock() {
  const { name, username, role } = useMe()
  const mode = useTheme((s) => s.mode)
  const setMode = useTheme((s) => s.setMode)
  const [open, setOpen] = useState(false)
  const roleLabel = role ? ROLE[role].label : ''
  const label = `Menu akun: ${name}${roleLabel ? ` (${roleLabel})` : ''}`
  const link = (href: string, text: string, icon: ReactNode) => (
    <a href={href} className={MENU_ITEM} onClick={(e) => { setOpen(false); onLinkClick(e) }}>{icon}{text}</a>
  )
  return (
    <Popover
      label="Menu akun"
      placement="below"
      alignment="end"
      width={260}
      isOpen={open}
      onOpenChange={setOpen}
      hasCloseButton={false}
      // Isi hanya dirender saat terbuka: tautan di menu tertutup tidak boleh ikut ada di DOM
      content={open && (
        <div className="flex flex-col gap-0.5 p-1">
          <div className="flex items-center gap-2 p-2">
            <Avatar name={name} seed={username || name} size="sm" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-title text-fg">{name}</span>
              {username && <span className="text-caption text-muted">@{username}</span>}
            </span>
            {roleLabel && <Badge label={roleLabel} />}
          </div>
          <hr className={MENU_RULE} />
          {link('/akun', 'Akun saya', <UserRound aria-hidden="true" className={MENU_ICO} />)}
          {role === 'admin' && link('/akses', 'Akses', <Users aria-hidden="true" className={MENU_ICO} />)}
          <div className={cn(MENU_ITEM, 'justify-between bg-transparent')}>
            <span>Tema</span>
            <SegmentedControl label="Tema" value={mode} onChange={(m) => setMode(m as ThemeMode)} size="sm">
              {THEME_ORDER.map((m) => {
                const I = THEME_ICON[m]
                return <SegmentedControlItem key={m} value={m} label={THEME_NAME[m]} isLabelHidden icon={<I aria-hidden="true" className="size-4" />} />
              })}
            </SegmentedControl>
          </div>
          <hr className={MENU_RULE} />
          <a href="/logout" className={MENU_ITEM}><LogOut aria-hidden="true" className={MENU_ICO} />Keluar</a>
        </div>
      )}
    >
      <button
        // native: pemicu popover berbentuk avatar bulat dengan cincin aktif
        type="button"
        aria-label={label}
        title={label}
        className={cn('nm-hit inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-pill border-0 bg-transparent p-0 hover:bg-surface coarse:mx-1 max-lg:mx-0 max-lg:size-11', COLORS, RING)}
      >
        <Avatar name={name} seed={username || name} size="sm" />
      </button>
    </Popover>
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

  // Label Live terakhir diingat per peramban untuk cadangan lebar saat muat berikutnya
  const [lastLabel] = useState(() => { try { return localStorage.getItem('fw.status.label') === 'Live' ? 'Live' : '' } catch { return '' } })
  useEffect(() => {
    try {
      if (label === 'Live') localStorage.setItem('fw.status.label', label)
      else if (conn.key === 'demo') localStorage.removeItem('fw.status.label')
    } catch { /* penyimpanan diblokir */ }
  }, [label, conn.key])

  const liveDetail = !liveEnabled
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

  // Pemilik: tidak ada keterangan "Data contoh" di UI. Mode data contoh tanpa pil; saat memeriksa tanpa riwayat Live juga tanpa pil
  if (conn.key === 'demo' || (pending && !lastLabel)) return null

  return (
    <div ref={wrapRef} data-pill className="relative">
      <button
        // native: pemicu popover status, jangkarnya triggerRef untuk fokus
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Status koneksi: ${label}. Klik untuk rincian`}
        title={`Status: ${label}`}
        onClick={() => setOpen((v) => !v)}
        className={cn('inline-flex h-8 coarse:min-h-11 cursor-pointer items-center gap-2 rounded-ctl border-0 bg-transparent px-2 text-caption whitespace-nowrap max-lg:h-11 max-lg:min-h-11 max-lg:min-w-11 max-sm:justify-center', tone === 'error' ? 'text-error-fill hover:text-fg' : 'text-muted hover:text-fg', COLORS, RING)}
      >
        <span className={cn('inline-flex', pending && 'invisible')}><StatusDot variant={tone} label={label} /></span>
        {/* Selama sumber belum diketahui, lebar dicadangkan untuk label kunjungan terakhir (::after tanpa teks DOM), jadi topbar tidak bergeser dan tidak ada celah sesudahnya */}
        <span className="nm-rsv" style={{ '--rsv-label': JSON.stringify(pending ? lastLabel : label) } as CSSProperties}>
          <span className={cn('col-start-1 row-start-1 max-sm:hidden', pending && 'invisible')}>{label}</span>
          {/* M6: di ponsel titik tetap diberi teks pendek (Live, Offline), bukan titik saja */}
          <span aria-hidden="true" className={cn('col-start-1 row-start-1 sm:hidden', pending && 'invisible')}>{conn.short}</span>
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Rincian status koneksi"
          className="pop absolute top-full right-0 z-popover mt-2 w-72 rounded-tile border border-hairline bg-bg p-4 text-body text-fg shadow-float"
          style={{ maxWidth: 'calc(100vw - 24px)' }}
        >
          <div className="rule-b mb-3 flex items-center justify-between gap-2 pb-2">
            <span className="font-title text-fg">Status koneksi</span>
            <Badge variant={tone} label={label} />
          </div>
          <p className="mb-3 text-caption text-muted">{conn.description}</p>
          <dl className="flex flex-col gap-2 text-caption">
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-muted">Status perangkat</dt>
              <dd className="min-w-0 text-right text-fg">{liveDetail}</dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-muted">Metrik</dt>
              <dd className={cn('min-w-0 text-right tabular-nums', metricsErr ? 'text-error-fill' : 'text-fg')}>{metricsDetail}</dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-muted">Sinkronisasi tim</dt>
              <dd className={cn('min-w-0 text-right', collabStatus === 'offline' ? 'text-error-fill' : 'text-fg')}>{collabDetail}</dd>
            </div>
          </dl>
          <div className="rule-t mt-3 pt-3">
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

// Tema: Sistem, Terang, Gelap. Ikon tema dan nama mode dipakai menu avatar; di ponsel tema hanya ada di menu avatar.
const THEME_ICON = { system: Monitor, light: Sun, dark: Moon } as const
const THEME_NAME: Record<ThemeMode, string> = { system: 'Sistem', light: 'Terang', dark: 'Gelap' }

// Revisi desktop: satu tombol ikon di kiri avatar. Ikonnya mode tujuan: bulan di mode terang, matahari di mode gelap. Sistem tetap ada di menu avatar.
function ThemeToggle() {
  const dark = useTheme((s) => s.dark)
  const setMode = useTheme((s) => s.setMode)
  const label = dark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'
  const I = dark ? Sun : Moon
  return (
    <Tooltip content={label}>
      <span className="inline-flex overflow-hidden rounded-pill">
        <IconButton label={label} variant="ghost" size="md" icon={<I aria-hidden="true" className="size-5" />} onClick={() => setMode(dark ? 'light' : 'dark')} />
      </span>
    </Tooltip>
  )
}

export interface Crumb { label: string; href?: string }

// Kunci pintasan sesuai OS: ⌘K di Mac/iOS, Ctrl K di lainnya
const IS_APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
const SHORTCUT = IS_APPLE ? '⌘K' : 'Ctrl K'
const TOGGLE_KEY = IS_APPLE ? '⌘B' : 'Ctrl B'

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

// Frame Campus NetMap, dipasang sekali di App untuk semua halaman ber-Shell
export function ShellFrame({ children }: { children: ReactNode }) {
  const [{ crumbs, bleed }, setPage] = useState<PageChrome>({ crumbs: [{ label: 'Jaringan kampus' }] })
  const [actionsEl, setActionsEl] = useState<HTMLElement | null>(null)
  const [mobileActionsEl, setMobileActionsEl] = useState<HTMLElement | null>(null)
  const frame = useMemo(() => ({ setPage, actions: actionsEl, mobileActions: mobileActionsEl }), [actionsEl, mobileActionsEl])
  // Wadah gulir kini bertahan antarhalaman: pindah seksi mulai dari atas seperti saat frame masih dipasang ulang; item dalam seksi yang sama tidak
  const path = useRoute((r) => r.path)
  const sub = !!subGroupFor(path) // rute gabungan: sub-menu ponsel di atas isi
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
  // Digital twin: sidebar mulai sebagai rail supaya peta dan panel gedung tetap lebar; pilihan sendiri (fw.rail.twin), tidak mengubah halaman lain
  const onTwin = isActive(path, '/digital-twin')
  const [twinCollapsed, setTwinCollapsed] = useState(() => lsGet('fw.rail.twin') !== '0')
  const setCollapsed = (v: boolean) => {
    if (onTwin) { setTwinCollapsed(v); lsSet('fw.rail.twin', v ? '1' : '0'); return }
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
  const railed = (onTwin ? twinCollapsed : collapsed) || editing
  const [paletteOpen, setPaletteOpen] = useState(false)

  // Lebar konten berubah seketika (Astryx tidak men-tween lebar rail): MapLibre cukup diberi tahu sekali
  useEffect(() => {
    const id = requestAnimationFrame(refitMap)
    return () => cancelAnimationFrame(id)
  }, [railed])

  // Revisi: Ctrl B / Cmd B membuka dan menciutkan sidebar (desktop). Tidak di kolom isian (tebal di editor teks) dan tidak saat mengedit.
  const phone = usePhone()
  const tiny = useMedia('(max-width: 359.98px)')
  const toggleRail = () => { if (!editing) setCollapsed(!railed) }
  useEffect(() => {
    if (phone || editing) return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'b' || e.defaultPrevented) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (document.querySelector('dialog[open]')) return
      e.preventDefault()
      toggleRail()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Pintasan global Command Palette: Ctrl+K / Cmd+K
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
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
  const openPalette = () => setPaletteOpen(true)
  const fillTop = !!bleed && !phone
  return (
    <>
      {/* Navbar bawah dalam alur normal: AppShell mengisi sisa tinggi, bukan 100dvh penuh */}
      <div className="flex h-dvh flex-col">
        <div className="min-h-0 flex-1">
          <AppShell
            mobile={phone}
            topNav={(
              <TopNav
                label="Navigasi utama"
                mobile={phone}
                // Vibrancy hanya di ponsel (isi bergulir di bawah bilah); desktop pekat supaya bilah atas = sidebar (satu warna chrome)
                className={phone ? 'nm-material' : 'bg-bar'}
                style={phone ? { height: 'calc(56px + env(safe-area-inset-top))', minHeight: 'calc(56px + env(safe-area-inset-top))', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 0, paddingInline: tiny ? 12 : 16 } : { padding: 0, paddingInlineEnd: 16 }}
                heading={phone
                  ? <PhoneBrand />
                  : <BrandToggle railed={railed} disabled={editing} onToggle={toggleRail} />}
                centerContent={phone ? undefined : <TopSearch onOpen={openPalette} />}
                startContent={(
                  <div className="flex min-w-0 items-center gap-2" style={phone ? undefined : { paddingInlineStart: 'calc(var(--split-x) - 1rem)' }}>
                    {/* Revisi: judul halaman (breadcrumb) di samping logo mulai lg; di bawahnya judul lewat heading */}
                    <div className="hidden min-w-0 font-title lg:block">
                      <Breadcrumbs label="Breadcrumb" separator={<ChevronRight aria-hidden="true" className="size-4 shrink-0 text-subtle" />}>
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
                  <div className="flex shrink-0 items-center gap-2">
                    {/* Desktop: cari di tengah topbar. Ponsel: tetap seperti sebelumnya */}
                    {phone && (
                      <button
                        // native: pemicu palette berbentuk kolom cari mini di topbar ponsel
                        type="button"
                        aria-label={`Cari cepat (${SHORTCUT})`}
                        title={`Cari perangkat, gedung, halaman (${SHORTCUT})`}
                        onClick={openPalette}
                        className={cn('inline-flex h-8 coarse:min-h-11 cursor-pointer items-center gap-2 rounded-pill border-0 bg-fill-tertiary px-2 text-body text-muted hover:text-fg max-lg:h-11 max-lg:min-h-11 max-lg:min-w-11 max-md:w-11 max-md:justify-center max-md:bg-transparent max-md:px-0 max-md:active:bg-fill-tertiary', COLORS, RING)}
                      >
                        <Search aria-hidden="true" className="size-5" />
                        <span className="coarse:hidden">Cari atau tekan</span>
                        <span className="coarse:hidden"><Kbd keys="mod+k" /></span>
                      </button>
                    )}
                    {/* Status koneksi di bilah atas (desktop dan ponsel): tidak pernah menggeser judul halaman saat muncul */}
                    <StatusPill />
                    {/* Ponsel: slot actions halaman tetap terpasang tapi tersembunyi; di desktop slot ada di baris atas konten */}
                    {phone && <span ref={setActionsEl} className="hidden" />}
                    <span ref={setMobileActionsEl} className="flex items-center gap-2 empty:hidden lg:hidden" />
                    {/* Desktop: kanan atas hanya tombol tema lalu avatar; ruang di kirinya sengaja kosong */}
                    {/* Alarm kritis: kapsul status di bilah atas, popover non-modal; tidak menggeser atau menutupi isi */}
                    <CriticalAlarm />
                    <NotificationBell />
                    {!phone && <ThemeToggle />}
                    <UserBlock />
                  </div>
                )}
              />
            )}
            sideNav={(
              <SideNav
                width={railed ? SIDE_RAIL : SIDE_OPEN}
                className="bg-bar"
                collapsible={{ isCollapsed: railed }}
              >
                <NavSections />
              </SideNav>
            )}
          >
            {/* Peta penuh: isi mengisi area main tanpa padding; halaman lain memakai padding standar */}
            {/* data-vt-page: area yang bersilang-pudar saat pindah halaman (M1, tokens.css) */}
            <div ref={slot} data-vt-page className={cn('min-h-0 min-w-0', sub && 'max-lg:flex max-lg:flex-col', fillTop && 'flex flex-col', bleed ? 'h-full print:h-auto print:p-0' : 'px-split pt-4 pb-12 sm:pt-6 lg:pb-8 print:h-auto print:p-0')}>
              {/* Revisi desktop: baris atas konten memegang status Live dan aksi halaman (dulu di topbar) */}
              {!phone && (
                <div data-toprow className={cn('flex min-h-10 flex-wrap items-center gap-2 print:hidden', bleed ? 'shrink-0 border-b border-hairline bg-bar px-split py-1' : 'mb-4')}>
                  <span className="grow" />
                  <span ref={setActionsEl} data-actions className="flex flex-wrap items-center gap-2 empty:hidden" />
                </div>
              )}
              {/* Pembungkus flex: di ponsel saat ada sub-menu; di desktop untuk halaman penuh supaya peta mengisi sisa tinggi di bawah baris atas */}
              <FrameCtx.Provider value={frame}>{fillTop ? <div className="relative min-h-0 flex-1">{children}</div> : sub ? <div className="min-h-0 flex-1 lg:contents">{children}</div> : children}</FrameCtx.Provider>
            </div>
          </AppShell>
        </div>
        {!phoneEditing && <BottomNav />}
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </>
  )
}
