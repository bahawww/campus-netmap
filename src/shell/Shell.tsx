// Frame NetTwin di atas Astryx: AppShell + TopNav + SideNav, MobileNav otomatis di bawah lg. Revisi nav: logo (tombol ciut), judul, cari, tema, avatar di topbar; sidebar hanya menu.
import { createContext, lazy, Suspense, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { AppShell } from '@astryxdesign/core/AppShell'
import { Badge } from '@astryxdesign/core/Badge'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Breadcrumbs, BreadcrumbItem } from '@astryxdesign/core/Breadcrumbs'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Popover } from '@astryxdesign/core/Popover'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { colorVars, radiusVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { Kbd } from '@astryxdesign/core/Kbd'
import { SideNav, SideNavItem, SideNavSection, useSideNavCollapse } from '@astryxdesign/core/SideNav'
import { TopNav } from '@astryxdesign/core/TopNav'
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
  ScrollText,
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
import { CONNECTION, useConnection } from '../connection'
import { isSectionChange, onLinkClick, useRoute } from '../router'
import { CAMPUS, PRODUCT_NAME } from '../labels'
import { useDataStore } from '../dataStore'
import { createPortal } from 'react-dom'
import { cx, floating } from '../ui'
import { Avatar } from '../account/Avatar'
import { ROLE } from '../account/roles'
import { useTheme, type ThemeMode } from '../theme'
import { useEditRail } from './editRail'
import { usePhone } from './phone'
import { NotificationBell } from './NotificationBell'
import { BottomNav, isActive, subGroupFor, SubSwitch } from './BottomNav'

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
      { href: '/log', label: 'Log', icon: ScrollText },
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
                      <span aria-hidden="true" className="absolute -top-1.5 left-3 min-w-4 rounded-full bg-(--color-error-fill) px-1 text-center text-micro leading-4 text-(--color-on-fill) tabular-nums">{badge}</span>
                    )}
                  </span>
                )}
                isSelected={isActive(path, item.href)}
                aria-label={n > 0 ? `${item.label}, ${n} terbuka` : count > 0 ? `${item.label}, ${count}` : undefined}
                endContent={n > 0
                  ? <Badge variant="error" label={badge} />
                  : count > 0 ? <span className="text-caption text-(--color-muted) tabular-nums">{count}</span> : undefined}
                onClick={spa}
              />
            )
          })}
          {gi === NAV_GROUPS.length - 1 && role === 'admin' && (
            <SideNavItem href="/akses" label="Akses" icon={<Users aria-hidden="true" className="size-5" />} isSelected={isActive(path, '/akses')} onClick={spa} />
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
    <div className="box-border flex h-13 shrink-0 items-center rule-r px-2" style={{ width: railed ? SIDE_RAIL : SIDE_OPEN }}>
      <Tooltip content={`${act} (${TOGGLE_KEY})`}>
        <button
          type="button"
          aria-label={`${PRODUCT_NAME} ${CAMPUS.short}, ${act.toLowerCase()}`}
          aria-keyshortcuts={IS_APPLE ? 'Meta+B' : 'Control+B'}
          aria-expanded={!railed}
          disabled={disabled}
          onClick={onToggle}
          className={cx(
            'group inline-flex min-w-0 cursor-pointer items-center gap-2 rounded-ctl text-left transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface-accent) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 disabled:cursor-default disabled:hover:bg-transparent',
            railed ? 'size-10 justify-center' : 'p-1 pr-2',
          )}
        >
          <span className="relative inline-flex size-8 shrink-0 items-center justify-center text-(--color-accent)">
            <LogoMark className={cx('size-8 transition-opacity duration-(--motion-dur-fast)', !disabled && 'group-hover:opacity-0 group-focus-visible:opacity-0')} />
            {!disabled && <Panel aria-hidden="true" className="absolute size-5 opacity-0 transition-opacity duration-(--motion-dur-fast) group-hover:opacity-100 group-focus-visible:opacity-100" />}
          </span>
          {!railed && (
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-title text-body text-(--color-fg)">{PRODUCT_NAME}</span>
              <span className="truncate text-caption text-(--color-muted)">{CAMPUS.short}</span>
            </span>
          )}
        </button>
      </Tooltip>
    </div>
  )
}

// Cari di tengah topbar: satu tombol ke palette Ctrl K
function TopSearch({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Cari atau lompat (${SHORTCUT})`}
      title={`Cari halaman, perangkat, atau alarm (${SHORTCUT})`}
      onClick={onOpen}
      className="flex h-9 w-96 max-w-full cursor-pointer items-center gap-2 rounded-ctl border border-(--color-border) bg-(--color-surface) pr-2 pl-2.5 text-caption text-(--color-muted) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:border-(--color-border-strong) hover:text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
    >
      <Search aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-left">Cari halaman, perangkat, atau alarm</span>
      <Kbd keys="mod+k" />
    </button>
  )
}

// Logo NetTwin "Cermin Kembar": segi enam dibelah dua, kiri padat (gedung nyata), kanan garis (kembaran digital). Bentuknya sama dengan public/favicon.svg.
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
const menu = stylex.create({
  panel: { display: 'flex', flexDirection: 'column', gap: 2, padding: spacingVars['--spacing-1'] },
  head: { display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-2'], padding: spacingVars['--spacing-2'] },
  who: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 },
  name: { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: colorVars['--color-text-primary'] },
  user: { fontSize: 12, color: colorVars['--color-text-secondary'] },
  item: {
    display: 'flex',
    alignItems: 'center',
    gap: spacingVars['--spacing-2'],
    minHeight: { default: 32, '@media (pointer: coarse)': 44 },
    paddingInline: spacingVars['--spacing-2'],
    borderRadius: radiusVars['--radius-inner'],
    color: colorVars['--color-text-primary'],
    textDecoration: 'none',
    backgroundColor: { default: null, ':hover': colorVars['--color-background-muted'] },
    outlineColor: colorVars['--color-accent'],
  },
  theme: { justifyContent: 'space-between', backgroundColor: 'transparent' },
  rule: { borderWidth: 0, borderTopWidth: 1, borderTopStyle: 'solid', borderColor: colorVars['--color-border'], marginBlock: spacingVars['--spacing-1'], marginInline: 0 },
})

// Menu akun (Dropdown R): popover, bukan menu, supaya baris tema bisa berupa tiga tombol ikon. Ponsel: bottom sheet.
function UserBlock() {
  const { name, username, role } = useMe()
  const active = useRoute((s) => isActive(s.path, '/akun') || isActive(s.path, '/akses'))
  const mode = useTheme((s) => s.mode)
  const setMode = useTheme((s) => s.setMode)
  const [open, setOpen] = useState(false)
  const roleLabel = role ? ROLE[role].label : ''
  const label = `Menu akun: ${name}${roleLabel ? ` (${roleLabel})` : ''}`
  const link = (href: string, text: string, icon: ReactNode) => (
    <a href={href} {...stylex.props(menu.item)} onClick={(e) => { setOpen(false); onLinkClick(e) }}>{icon}{text}</a>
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
        <div {...stylex.props(menu.panel)}>
          <div {...stylex.props(menu.head)}>
            <Avatar name={name} seed={username || name} size="sm" />
            <span {...stylex.props(menu.who)}>
              <span {...stylex.props(menu.name)}>{name}</span>
              {username && <span {...stylex.props(menu.user)}>@{username}</span>}
            </span>
            {roleLabel && <Badge label={roleLabel} />}
          </div>
          <hr {...stylex.props(menu.rule)} />
          {link('/akun', 'Akun saya', <UserRound aria-hidden="true" className="size-4" />)}
          {role === 'admin' && link('/akses', 'Akses', <Users aria-hidden="true" className="size-4" />)}
          <div {...stylex.props(menu.item, menu.theme)}>
            <span>Tema</span>
            <SegmentedControl label="Tema" value={mode} onChange={(m) => setMode(m as ThemeMode)} size="sm">
              {THEME_ORDER.map((m) => {
                const I = THEME_ICON[m]
                return <SegmentedControlItem key={m} value={m} label={THEME_NAME[m]} isLabelHidden icon={<I aria-hidden="true" className="size-4" />} />
              })}
            </SegmentedControl>
          </div>
          <hr {...stylex.props(menu.rule)} />
          <a href="/logout" {...stylex.props(menu.item)}><LogOut aria-hidden="true" className="size-4" />Keluar</a>
        </div>
      )}
    >
      <button
        type="button"
        aria-label={label}
        title={label}
        className={cx(
          'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:size-11',
          active ? 'ring-2 ring-(--color-accent)' : 'hover:bg-(--color-surface)',
        )}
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
          className="pop absolute top-full right-0 z-40 mt-2 w-72 lg:right-auto lg:left-0 max-w-[calc(100vw-24px)] rounded-card border border-(--color-border) bg-(--color-bg) p-4 text-body text-(--color-fg) shadow-float"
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

// Revisi desktop: satu tombol ikon di kiri avatar. Ikonnya mode tujuan: bulan di mode terang, matahari di mode gelap. Sistem tetap ada di menu avatar.
function ThemeToggle() {
  const dark = useTheme((s) => s.dark)
  const setMode = useTheme((s) => s.setMode)
  const label = dark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'
  const I = dark ? Sun : Moon
  return (
    <Tooltip content={label}>
      <IconButton label={label} variant="secondary" size="md" icon={<I aria-hidden="true" className="size-4" />} onClick={() => setMode(dark ? 'light' : 'dark')} />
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

// Frame NetTwin, dipasang sekali di App untuk semua halaman ber-Shell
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

  // Revisi: Ctrl B / Cmd B membuka dan menciutkan sidebar (desktop). Tidak di kolom isian (tebal di editor teks) dan tidak saat mengedit.
  const phone = usePhone()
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
  const openPalette = () => { setPaletteMounted(true); setPaletteOpen(true) }
  const fillTop = !!bleed && !phone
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
                style={phone ? undefined : { padding: 0, paddingInlineEnd: 16 }}
                heading={phone
                  ? <span className="min-w-0 truncate font-title text-body text-(--color-fg)">{page ?? PRODUCT_NAME}</span>
                  : <BrandToggle railed={railed} disabled={editing} onToggle={toggleRail} />}
                centerContent={phone ? undefined : <TopSearch onOpen={openPalette} />}
                startContent={(
                  <div className="flex min-w-0 items-center gap-2">
                    {/* Revisi: judul halaman (breadcrumb) di samping logo mulai lg; di bawahnya judul lewat heading */}
                    <div className="hidden min-w-0 font-title lg:block">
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
                    {/* Desktop: cari di tengah topbar. Ponsel: tetap seperti sebelumnya */}
                    {phone && (
                      <button
                        type="button"
                        aria-label={`Cari cepat (${SHORTCUT})`}
                        title={`Cari perangkat, gedung, halaman (${SHORTCUT})`}
                        onClick={openPalette}
                        className="inline-flex h-8 pointer-coarse:h-11 cursor-pointer items-center gap-2 rounded-ctl border border-(--color-border) bg-(--color-surface) pr-2 pl-2.5 text-caption text-(--color-muted) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:border-(--color-border-strong) hover:text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 max-md:size-8 max-md:justify-center max-md:p-0"
                      >
                        <Search aria-hidden="true" className="size-4 shrink-0" />
                        <span className="max-md:hidden">Cari atau tekan</span>
                        <span className="max-md:hidden"><Kbd keys="mod+k" /></span>
                      </button>
                    )}
                    {phone && <StatusPill />}
                    {/* Ponsel: slot actions halaman tetap terpasang tapi tersembunyi; di desktop slot ada di baris atas konten */}
                    {phone && <span ref={setActionsEl} className="hidden" />}
                    <span ref={setMobileActionsEl} className="flex items-center gap-2 empty:hidden lg:hidden" />
                    {/* Desktop: kanan atas hanya tombol tema lalu avatar; ruang di kirinya sengaja kosong */}
                    <NotificationBell />
                    {phone ? <ThemeCycle /> : <ThemeToggle />}
                    <UserBlock />
                  </div>
                )}
              />
            )}
            sideNav={(
              <SideNav
                style={{ width: railed ? SIDE_RAIL : SIDE_OPEN }}
                collapsible={{ isCollapsed: railed, onCollapsedChange: (v) => { if (!editing) setCollapsed(v) }, hasButton: false }}
              >
                <NavSections />
              </SideNav>
            )}
          >
            {/* Peta penuh: isi mengisi area main tanpa padding; halaman lain memakai padding standar */}
            {/* data-vt-page: area yang bersilang-pudar saat pindah halaman (M1, tokens.css) */}
            <div ref={slot} data-vt-page className={cx('min-h-0 min-w-0', sub && 'max-lg:flex max-lg:flex-col', fillTop && 'flex flex-col', bleed ? 'h-full' : 'px-5 pt-4 pb-12 sm:px-8 sm:pt-6 lg:pb-8', 'print:h-auto print:p-0')}>
              {sub && <SubSwitch inset={!!bleed} />}
              {/* Revisi desktop: baris atas konten memegang status Live dan aksi halaman (dulu di topbar) */}
              {!phone && (
                <div className={cx('flex min-h-10 flex-wrap items-center gap-2 print:hidden', bleed ? 'shrink-0 rule-b bg-(--color-bg) px-3 py-1' : 'mb-4')}>
                  <StatusPill />
                  <span className="flex-1" />
                  <span ref={setActionsEl} className="flex flex-wrap items-center gap-2 empty:hidden" />
                </div>
              )}
              {/* Pembungkus flex: di ponsel saat ada sub-menu; di desktop untuk halaman penuh supaya peta mengisi sisa tinggi di bawah baris atas */}
              <FrameCtx.Provider value={frame}>{fillTop ? <div className="relative min-h-0 flex-1">{children}</div> : sub ? <div className="min-h-0 flex-1 lg:contents">{children}</div> : children}</FrameCtx.Provider>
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
