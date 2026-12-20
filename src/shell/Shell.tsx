// Kerangka Campus NetMap (sistem desain 18 Des): sidebar 240 setinggi layar (merek, menu berkelompok, kaki status sinkron), rail 56
// dengan tooltip, topbar 56 (judul peta penuh, cari kapsul Ctrl K, aksi halaman, lonceng, tema, avatar). Di bawah lg: bilah atas 52
// (logo atau judul halaman di kiri; cari, lonceng, avatar di kanan; di detail bilah kembali + aksi menggantikannya), navbar bawah 4 tab, dan lembar "Menu lain" dari avatar.
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type MutableRefObject, type ReactNode } from 'react'
import { BottomSheet, BreadcrumbItem, Breadcrumbs, Button, IconButton, Kbd, Popover, SegmentedControl, SegmentedControlItem, Tooltip, initials } from '../ui'
import { cn } from '../ui/cn'
import { AppShell, SideNav, SideNavItem, SideNavSection, TopNav, useSideNavCollapse } from './frame'
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Gauge,
  LayoutGrid,
  Map as MapIcon,
  Monitor,
  Moon,
  Network,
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
import { ROLE } from '../account/roles'
import { useTheme, type ThemeMode } from '../theme'
import { useEditRail } from './editRail'
import { useEditorBarHost } from '../components/editor/editorHost'
import { useMedia, usePhone } from './phone'
import { NotificationBell } from './NotificationBell'
import { BottomNav, isActive, subGroupFor } from './BottomNav'
import { CriticalAlarm, useCriticalFloat, useCriticalSlot } from './CriticalAlarm'
import CommandPalette from '../components/CommandPalette'

interface NavItem {
  href: string
  label: string
  icon: typeof LayoutGrid
}

// Menu dikelompokkan menurut tugas. Akses (admin) di akhir grup terakhir. Log/Syslog sengaja tidak ada (dihapus 8b6c585).
const NAV_GROUPS: readonly { label: string; items: readonly NavItem[] }[] = [
  {
    label: 'Pantau',
    items: [
      { href: '/', label: 'Ringkasan', icon: LayoutGrid },
      { href: '/pemantauan', label: 'Pemantauan', icon: Gauge },
      { href: '/alarm', label: 'Alarm', icon: TriangleAlert },
    ],
  },
  {
    label: 'Peta',
    items: [
      { href: '/digital-twin', label: 'Digital twin', icon: MapIcon },
      { href: '/digital-twin?view=topologi', label: 'Topologi', icon: Network },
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

// Lebar sidebar: 240 terbuka, rail ikon 56
const SIDE_OPEN = 240, SIDE_RAIL = 56

const lsGet = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* abaikan */ } }
const ssGet = (k: string) => { try { return sessionStorage.getItem(k) } catch { return null } }
const ssSet = (k: string, v: string) => { try { sessionStorage.setItem(k, v) } catch { /* abaikan */ } }

// D8: di 1024-1279 sidebar otomatis jadi rail. Membuka rail di lebar ini hanya berlaku untuk sesi (fw.rail.narrow),
// dan tidak menimpa pilihan tetap fw.rail untuk layar lebar. Di bawah lg sidebar tidak dirender (navbar bawah ponsel).
const NARROW_MQ = '(min-width: 1024px) and (max-width: 1279.98px)'
const isNarrow = () => typeof matchMedia === 'function' && matchMedia(NARROW_MQ).matches
const railCollapsed = (narrow: boolean) => (narrow ? (ssGet('fw.rail.narrow') ?? '1') === '1' : lsGet('fw.rail') === '1')
const refitMap = () => window.dispatchEvent(new Event('resize')) // MapLibre perlu tahu kontainernya berubah lebar

// Pintasan lewat router SPA; SideNavItem/Breadcrumb meneruskan MouseEvent dari tautan yang sama
const spa = (e: ReactMouseEvent) => onLinkClick(e as ReactMouseEvent<HTMLAnchorElement>)
// Item sidebar: klik pointer melepas fokus link, supaya tombol pintas halaman berikutnya (j/k, /) tidak menyalakan cincin fokus di item aktif; Enter papan ketik (detail 0) tetap fokus
const navClick = (e: ReactMouseEvent) => { spa(e); if (e.detail > 0) (e.currentTarget as HTMLElement).blur() }

// Fokus papan ketik: cincin aksen 2 px berjarak 2 px (sistem desain: tombol, chip, tautan)
const RING = 'outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive'
const COLORS = 'transition-colors duration-fast ease-out'
const fmtCount = (n: number) => (n > 99 ? '99+' : String(n))

// Hitungan alarm: kapsul merah tint di sidebar dan di pojok ikon rail (.rb .badge b-crit, bercincin latar)
function AlarmCount({ n }: { n: number }) {
  return <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-pill bg-status-danger-surface px-1 text-caption font-emphasis text-status-danger tabular-nums slashed-zero">{fmtCount(n)}</span>
}
function RailBadge({ n }: { n: number }) {
  return <span aria-hidden="true" className="absolute -top-1 -right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-pill bg-status-danger-surface px-1 text-caption font-emphasis text-status-danger tabular-nums slashed-zero ring-2 ring-canvas">{fmtCount(n)}</span>
}

// Item navigasi. Alarm: jumlah alarm terbuka (merah), juga di pojok ikon saat rail. Perangkat: jumlah perangkat (abu).
function NavSections() {
  const path = useRoute((s) => s.path)
  const search = useRoute((s) => s.search)
  const onTopo = path === '/digital-twin' && new URLSearchParams(search).get('view') === 'topologi'
  const openAlarms = useAlarms((s) => s.active.filter(isOpen).length)
  const devices = useDataStore((s) => s.data?.devices.features.length ?? 0)
  const { isCollapsed } = useSideNavCollapse()
  // Sebelum /api/me menjawab: peran tersimpan peramban ini, atau slot kosong setinggi item supaya menu tidak bergeser saat Akses muncul
  const role = useMe((s) => s.role) ?? cachedRole()
  return (
    <>
      {NAV_GROUPS.map((group, gi) => (
        <SideNavSection key={group.label} title={group.label} separator={gi > 0}>
          {group.items.map((item) => {
            const Icon = item.icon
            const n = item.href === '/alarm' ? openAlarms : 0
            const count = item.href === '/perangkat' ? devices : 0
            const selected = item.href === '/digital-twin?view=topologi'
              ? onTopo
              : item.href === '/digital-twin'
                ? isActive(path, item.href) && !onTopo
                : isActive(path, item.href)
            return (
              <SideNavItem
                key={item.href}
                href={item.href}
                label={item.label}
                icon={<Icon aria-hidden="true" className="size-5" />}
                isSelected={selected}
                aria-label={n > 0 ? `${item.label}, ${n} terbuka` : count > 0 ? `${item.label}, ${count}` : undefined}
                endContent={n > 0
                  ? <AlarmCount n={n} />
                  : count > 0 ? <span className="text-caption text-fg-subtle tabular-nums slashed-zero">{count}</span> : undefined}
                railBadge={isCollapsed && n > 0 ? <RailBadge n={n} /> : undefined}
                onClick={navClick}
              />
            )
          })}
          {gi === NAV_GROUPS.length - 1 && role === 'admin' && (
            <SideNavItem href="/akses" label="Akses" icon={<Users aria-hidden="true" className="size-5" />} isSelected={isActive(path, '/akses')} onClick={navClick} />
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

// Logo Campus NetMap "Cermin Kembar": segi enam dibelah dua, kiri padat (gedung nyata), kanan garis (kembaran digital). Bentuknya sama dengan public/favicon.svg.
function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={className} fill="currentColor">
      <path d="M29.6 5.4L29.6 58.6L7.75 46L7.75 18Z" />
      <path fillRule="evenodd" d="M34.4 5.4L56.25 18L56.25 46L34.4 58.6ZM39.86 45.3L50.79 39L50.79 25L39.86 18.7Z" />
    </svg>
  )
}

// Tombol ciut/lebarkan sidebar (Ctrl B). Terpasang di balik logo (SidebarHead) pada posisi yang sama saat terbuka maupun rail.
function BrandToggle({ railed, disabled, onToggle }: { railed: boolean; disabled: boolean; onToggle: () => void }) {
  const act = railed ? 'Lebarkan sidebar' : 'Ciutkan sidebar'
  const Panel = railed ? PanelLeftOpen : PanelLeftClose
  return (
    <IconButton
      label={act}
      tooltip={`${act} (${TOGGLE_KEY})`}
      variant="ghost"
      size="sm"
      icon={<Panel aria-hidden="true" className="size-4 text-fg-subtle" />}
      aria-keyshortcuts={IS_APPLE ? 'Meta+B' : 'Control+B'}
      aria-expanded={!railed}
      isDisabled={disabled}
      onClick={onToggle}
    />
  )
}

// Kepala sidebar (.brand): baris 32, slot logo 32x32 di x 12..44 (pusat 28, sama persis dengan rail 56).
// Hover/fokus pada logo menampilkan tombol ciutkan/lebarkan di posisi yang sama persis di balik logo.
function SidebarHead({ railed, disabled, onToggle }: { railed: boolean; disabled: boolean; onToggle: () => void }) {
  const canHover = !disabled
  return (
    <div className={cn('box-border flex h-8 shrink-0 items-center', railed ? 'justify-center' : 'pr-4 pl-3')}>
      <div className={cn('group/logo relative flex h-8 items-center', !railed && 'min-w-0 flex-1')}>
        <a
          href="/"
          onClick={spa}
          aria-label={`${PRODUCT_NAME}, ke Ringkasan`}
          className={cn('flex h-8 items-center rounded-inset text-fg no-underline coarse:h-11', RING, railed ? 'w-8 shrink-0 justify-center' : 'min-w-0 flex-1 gap-1')}
        >
          <span className="flex size-8 shrink-0 items-center justify-center">
            <LogoMark className={cn('size-6 shrink-0 text-brand transition-opacity duration-150', canHover && 'group-hover/logo:opacity-0 group-focus-within/logo:opacity-0')} />
          </span>
          {!railed && <span className="truncate text-body font-emphasis">{PRODUCT_NAME}</span>}
        </a>
        <div className={cn('absolute top-0 left-0 flex size-8 items-center justify-center opacity-0 transition-opacity duration-150', canHover ? 'group-hover/logo:opacity-100 group-focus-within/logo:opacity-100' : 'pointer-events-none')}>
          <BrandToggle railed={railed} disabled={disabled} onToggle={onToggle} />
        </div>
      </div>
    </div>
  )
}

// Ponsel: logo 24 di kiri bilah atas (x 16, mockup ringkasan-light-390); ketuk = Ringkasan. Target sentuh 44 lewat nm-hit.
// Nama produk untuk pembaca layar (mockup: logo saja).
function PhoneBrand() {
  return (
    <a href="/" onClick={spa} aria-label={`${PRODUCT_NAME}, ke Ringkasan`} className={cn('nm-hit -ml-2 box-border inline-flex size-10 items-center justify-center rounded-pill text-brand no-underline', RING)}>
      <LogoMark className="size-6 shrink-0" />
      <span className="sr-only">{PRODUCT_NAME}</span>
    </a>
  )
}

// Ponsel: judul halaman 16/24 medium di kiri bilah atas (mockup twin-light-390: "Digital twin"), dipilih halaman lewat Shell phoneHeader
function PhoneTitle({ text }: { text: string }) {
  return <span className="min-w-0 truncate text-body font-emphasis text-fg">{text}</span>
}

// Ponsel, halaman detail: bilah kembali menggantikan logo (mockup perangkat detail-light-390, alarm-detail-light-390,
// pengguna-detail-m-light-390, konsol-ro-light-390). Chevron 20 + label 16/24, target sentuh 44. Tautan sungguhan (klik tengah,
// tahan); bila halaman memberi onBack (mis. tutup detail dengan riwayat), klik biasa memanggilnya.
function PhoneBackLink({ label, href, fn }: { label: string; href: string; fn: MutableRefObject<(() => void) | undefined> }) {
  const onClick = (e: ReactMouseEvent<HTMLAnchorElement>) => {
    const f = fn.current
    if (!f) { spa(e); return }
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    f()
  }
  return (
    <a href={href} onClick={onClick} aria-label={`Kembali ke ${label}`} data-phone-back className={cn('-ml-2 box-border inline-flex h-11 min-w-0 items-center gap-1 rounded-pill pr-3 pl-1 text-body font-emphasis text-fg no-underline hover:bg-surface-active', COLORS, RING)}>
      <ChevronLeft aria-hidden="true" className="size-5 shrink-0" />
      <span className="min-w-0 truncate">{label}</span>
    </a>
  )
}

// Cari di topbar: kapsul pemicu palette Ctrl K (pil kompak 208 px, selalu di kanan sebelum lonceng & utilitas)
function TopSearch({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      // native: pemicu berbentuk kolom cari, bukan tombol aksi biasa
      type="button"
      aria-label={`Cari halaman, perangkat, atau alarm (${SHORTCUT})`}
      aria-keyshortcuts={IS_APPLE ? 'Meta+K' : 'Control+K'}
      onClick={onOpen}
      className={cn('mr-2 flex h-9 w-52 max-w-full min-w-0 shrink-0 cursor-pointer items-center gap-2 rounded-pill border-0 bg-surface-subtle pr-2 pl-4 text-caption text-fg-subtle hover:text-fg coarse:h-11', COLORS, RING)}
    >
      <Search aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-left">Cari…</span>
      <Kbd keys={SHORTCUT} />
    </button>
  )
}

// Tema: Terang, Gelap, Sistem. Ikon dan nama mode dipakai menu avatar dan lembar Menu lain.
const THEME_ORDER: ThemeMode[] = ['light', 'dark', 'system']
const THEME_ICON = { system: Monitor, light: Sun, dark: Moon } as const
const THEME_NAME: Record<ThemeMode, string> = { system: 'Sistem', light: 'Terang', dark: 'Gelap' }

// Desktop: satu tombol ikon di kiri avatar. Ikonnya mode tujuan: bulan di mode terang, matahari di mode gelap. Sistem ada di menu avatar.
function ThemeToggle() {
  const dark = useTheme((s) => s.dark)
  const setMode = useTheme((s) => s.setMode)
  const label = dark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'
  const I = dark ? Sun : Moon
  return <IconButton label={label} variant="ghost" size="md" icon={<I aria-hidden="true" className="size-5 text-fg-muted" />} onClick={() => setMode(dark ? 'light' : 'dark')} />
}

function ThemeSwitch({ withLabels }: { withLabels: boolean }) {
  const mode = useTheme((s) => s.mode)
  const setMode = useTheme((s) => s.setMode)
  return (
    <SegmentedControl label="Tema" value={mode} onChange={(m) => setMode(m as ThemeMode)} size={withLabels ? 'md' : 'sm'} layout={withLabels ? 'fill' : 'hug'}>
      {THEME_ORDER.map((m) => {
        const I = THEME_ICON[m]
        return <SegmentedControlItem key={m} value={m} label={THEME_NAME[m]} isLabelHidden={!withLabels} icon={<I aria-hidden="true" className="size-4" />} />
      })}
    </SegmentedControl>
  )
}

// Inisial akun dalam lingkaran isian netral (topbar 32, kepala menu 40)
function Initials({ name, big }: { name: string; big?: boolean }) {
  return (
    <span aria-hidden="true" className={cn('flex shrink-0 items-center justify-center rounded-full bg-surface-subtle font-emphasis text-fg-muted select-none', big ? 'size-10 text-caption' : 'size-8 text-caption')}>
      {initials(name) || <UserRound className="size-4" />}
    </span>
  )
}

const MENU_ITEM = cn('flex h-9 items-center gap-3 rounded-inset px-3 text-body text-fg no-underline nm-hover-muted coarse:h-11', 'outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive')
const MENU_ICO = 'size-4 shrink-0 text-fg-subtle'
const MENU_RULE = 'm-0 my-1 border-0 border-t border-line'

function useAccount() {
  const { name, role } = useMe()
  const roleLabel = role ? ROLE[role].label : ''
  return { name, role, label: `Menu akun: ${name}${roleLabel ? ` (${roleLabel})` : ''}`, sub: [roleLabel, CAMPUS.short].filter(Boolean).join(', ') }
}

function AccountHead({ name, sub, end }: { name: string; sub: string; end?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 p-3">
      <Initials name={name} big />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body font-emphasis text-fg">{name}</span>
        {sub && <span className="truncate text-caption text-fg-muted">{sub}</span>}
      </span>
      {end}
    </div>
  )
}

// Keluar: satu tautan dokumen penuh ke /logout (server menghapus sesi), dipakai menu avatar desktop dan lembar ponsel
function LogoutLink({ className, iconClass }: { className: string; iconClass: string }) {
  return <a href="/logout" className={className}><LogOut aria-hidden="true" className={cn('shrink-0', iconClass)} />Keluar</a>
}

// Pemicu avatar: lingkaran 32 dalam target 36 (44 di layar sentuh); menu terbuka = cincin aksen
const AVATAR_BTN = cn('inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 coarse:size-11', 'aria-expanded:ring-2 aria-expanded:ring-interactive', COLORS, RING)

// Desktop: menu avatar (popover 288, mockup avatar-light-1440): kepala nama dan peran, Profil saya, Tema, Keluar.
// Akses ada di sidebar, tidak diulang di sini. Tema tetap ada karena hanya di sini mode Sistem bisa dipilih di desktop.
function UserMenu() {
  const { name, label, sub } = useAccount()
  const [open, setOpen] = useState(false)
  const link = (href: string, text: string, icon: ReactNode) => (
    <a href={href} className={MENU_ITEM} onClick={(e) => { setOpen(false); onLinkClick(e) }}>{icon}{text}</a>
  )
  return (
    <Popover
      label="Menu akun"
      placement="below"
      alignment="end"
      width={288}
      isOpen={open}
      onOpenChange={setOpen}
      className="p-1"
      // Isi hanya dirender saat terbuka: tautan di menu tertutup tidak boleh ikut ada di DOM
      content={open && (
        <div className="flex flex-col">
          <AccountHead name={name} sub={sub} />
          <hr className={MENU_RULE} />
          {link('/akun', 'Profil saya', <UserRound aria-hidden="true" className={MENU_ICO} />)}
          <div className="flex h-11 items-center justify-between gap-3 px-3">
            <span className="text-body text-fg">Tema</span>
            <ThemeSwitch withLabels={false} />
          </div>
          <hr className={MENU_RULE} />
          <LogoutLink className={cn(MENU_ITEM, 'text-status-danger')} iconClass="size-4" />
        </div>
      )}
    >
      <button
        // native: pemicu popover berbentuk avatar bulat
        type="button"
        aria-label={label}
        className={AVATAR_BTN}
      >
        <Initials name={name} />
      </button>
    </Popover>
  )
}

// Baris lembar Menu lain (ponsel): tinggi 48; garis rambut hanya di antara baris (mockup lainnya-light-390)
const SHEET_ROW = cn('flex min-h-12 items-center gap-4 px-4 text-body text-fg no-underline nm-hover-muted', 'outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive')

// Ponsel: avatar membuka lembar "Menu lain" berisi menu yang tidak ada di navbar bawah: Alarm, Laporan, Akses, Tema, Keluar.
function PhoneUserSheet() {
  const { name, role, label, sub } = useAccount()
  const openAlarms = useAlarms((s) => s.active.filter(isOpen).length)
  const [open, setOpen] = useState(false)
  const go = (e: ReactMouseEvent<HTMLAnchorElement>) => { setOpen(false); onLinkClick(e) }
  const row = (href: string, text: string, Icon: typeof LayoutGrid, end: ReactNode, aria?: string) => (
    <a href={href} onClick={go} aria-label={aria} className={SHEET_ROW}>
      <Icon aria-hidden="true" className="size-6 shrink-0 text-fg-muted" />
      <span className="min-w-0 flex-1 truncate">{text}</span>
      {end}
    </a>
  )
  const chev = <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-fg-subtle" />
  return (
    <>
      <button
        // native: pemicu lembar berbentuk avatar bulat
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={AVATAR_BTN}
      >
        <Initials name={name} />
      </button>
      <BottomSheet label="Menu lain" isOpen={open} onOpenChange={setOpen} height="auto">
        <div className="-mx-4 -mt-2 flex flex-col">
          <div className="px-1">
            <AccountHead
              name={name}
              sub={sub}
              end={<Button size="md" variant="secondary" label="Profil" href="/akun" onClick={(e: ReactMouseEvent) => go(e as ReactMouseEvent<HTMLAnchorElement>)} />}
            />
          </div>
          <span className="px-4 pt-3 pb-2 text-caption text-fg-muted">Menu lain</span>
          <div className="divide-y divide-line">
            {row('/alarm', 'Alarm', TriangleAlert, openAlarms > 0 ? <AlarmCount n={openAlarms} /> : chev, openAlarms > 0 ? `Alarm, ${openAlarms} terbuka` : undefined)}
            {row('/laporan', 'Laporan', FileText, chev)}
            {role === 'admin' && row('/akses', 'Akses', Users, chev)}
          </div>
          <span className="px-4 pt-4 pb-2 text-caption text-fg-muted">Tema</span>
          <div className="px-4 pb-4"><ThemeSwitch withLabels /></div>
          <LogoutLink className={cn(SHEET_ROW, 'border-t border-line text-status-danger')} iconClass="size-6" />
        </div>
      </BottomSheet>
    </>
  )
}

const DOT_TONE = { success: 'bg-status-ok-dot', warning: 'bg-status-warn-dot', error: 'bg-status-danger-dot', neutral: 'bg-line-strong' } as const
// Jam sinkron terakhir, format Indonesia 15.05
const hhmm = (t: number) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false }).replace(':', '.')

// Status sinkron: kaki sidebar "Polines · tersinkron 15.05" dengan titik (12/16, .side-foot); klik membuka rincian koneksi (status
// perangkat, metrik, sinkronisasi tim, muat ulang). Rail dan ponsel: hanya saat koneksi bermasalah (mockup rail: kaki hanya tombol
// lebarkan; peta twin menulis status sinkron di kaki panelnya sendiri).
function SyncStatus({ variant }: { variant: 'foot' | 'rail' | 'phone' }) {
  const [open, setOpen] = useState(false)
  const [reloading, setReloading] = useState(false)
  const conn = useConnection()
  const at = useMetrics((s) => s.at)
  const metricsErr = useMetrics((s) => s.error)
  const pollSec = useMetrics((s) => s.summary?.pollSec ?? 30)
  const syncAge = useSyncAge()
  const liveOk = useLive((s) => s.ok)
  const liveEnabled = useLive((s) => s.enabled)
  const liveStale = useLive((s) => s.stale)
  const liveSource = useLive((s) => s.source)
  const liveSeen = useLive((s) => s.seen)
  const collabStatus = useSync((s) => s.status)

  const { label, tone } = conn
  const synced = conn.key === 'live' || conn.key === 'demo'
  const state = synced ? (at ? `tersinkron ${hhmm(at)}` : 'menyinkronkan') : label.toLowerCase()
  const text = `${CAMPUS.short}, ${state}`
  const dot = <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', DOT_TONE[tone])} />

  // Pemilik: tidak ada keterangan "Data contoh" di UI. Mode data contoh: kaki tetap menulis waktu sinkron, tanpa rincian
  if (conn.key === 'demo') {
    if (variant !== 'foot') return null
    return <div className="flex h-8 items-center gap-2 px-2 text-caption text-fg-muted tabular-nums slashed-zero">{dot}<span className="truncate">{text}</span></div>
  }
  if (variant !== 'foot' && tone !== 'error' && tone !== 'warning') return null

  const liveDetail = !liveEnabled
    ? `${SOURCE_NAME[liveSource]} (dimatikan)`
    : !liveOk
      ? `${SOURCE_NAME[liveSource]} (terputus)`
      : liveStale
        ? `${SOURCE_NAME[liveSource]} (tertunda)`
        : `${SOURCE_NAME[liveSource]} (${liveSeen ? `${fmtAgo(liveSeen)} lalu` : 'aktif'})`
  const metricsDetail = metricsErr ? 'Gagal sinkron, mencoba lagi' : syncAge === null ? 'Menyinkronkan…' : `${fmtAge(syncAge)} lalu (tiap ${pollSec} dtk)`
  const collabDetail = collabStatus === 'online' ? 'Tersambung' : collabStatus === 'connecting' ? 'Menyambung…' : 'Terputus'

  const handleReload = async () => {
    setReloading(true)
    try {
      await Promise.all([refreshMetrics(), refreshAlarms(), refreshLive(true)])
    } finally {
      setReloading(false)
    }
  }

  // Nama aksesibel memuat teks yang terlihat (WCAG 2.5.3)
  const aria = `Status koneksi: ${label}, ${text}. Klik untuk rincian`
  const trigger = variant === 'foot'
    ? (
      <button type="button" aria-label={aria} data-pill className={cn('flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-inset border-0 bg-transparent px-2 text-left text-caption text-fg-muted tabular-nums slashed-zero hover:bg-surface-active hover:text-fg coarse:h-11', COLORS, RING)}>
        {dot}<span className="truncate">{text}</span>
      </button>
    )
    : variant === 'rail'
      ? <button type="button" aria-label={aria} data-pill className={cn('flex size-10 cursor-pointer items-center justify-center rounded-inset border-0 bg-transparent hover:bg-surface-active coarse:size-11', COLORS, RING)}>{dot}</button>
      : (
        <button type="button" aria-label={aria} data-pill className={cn('inline-flex h-11 cursor-pointer items-center gap-2 rounded-pill border-0 bg-transparent px-2 text-caption', tone === 'error' ? 'text-status-danger' : 'text-status-warn', COLORS, RING)}>
          {dot}<span aria-hidden="true">{conn.short}</span>
        </button>
      )

  const content = (
    <div className="flex flex-col gap-3 p-1 text-body text-fg">
      <div className="flex items-center justify-between gap-2">
        <span className="font-emphasis">Status koneksi</span>
        <span className="inline-flex items-center gap-2 text-caption text-fg-muted">{dot}{label}</span>
      </div>
      <p className="m-0 text-caption text-fg-muted">{conn.description}</p>
      <dl className="m-0 flex flex-col gap-2 text-caption">
        <div className="flex items-start justify-between gap-3">
          <dt className="shrink-0 text-fg-muted">Status perangkat</dt>
          <dd className="m-0 min-w-0 text-right text-fg">{liveDetail}</dd>
        </div>
        <div className="flex items-start justify-between gap-3">
          <dt className="shrink-0 text-fg-muted">Metrik</dt>
          <dd className={cn('m-0 min-w-0 text-right tabular-nums slashed-zero', metricsErr ? 'text-status-danger' : 'text-fg')}>{metricsDetail}</dd>
        </div>
        <div className="flex items-start justify-between gap-3">
          <dt className="shrink-0 text-fg-muted">Sinkronisasi tim</dt>
          <dd className={cn('m-0 min-w-0 text-right', collabStatus === 'offline' ? 'text-status-danger' : 'text-fg')}>{collabDetail}</dd>
        </div>
      </dl>
      <Button label="Muat ulang sekarang" variant="secondary" size="sm" isLoading={reloading} width="100%" onClick={() => void handleReload()} />
    </div>
  )
  const pop = (
    <Popover label="Rincian status koneksi" placement={variant === 'phone' ? 'below' : variant === 'rail' ? 'end' : 'above'} alignment={variant === 'phone' ? 'end' : 'start'} width={288} isOpen={open} onOpenChange={setOpen} content={content}>
      {trigger}
    </Popover>
  )
  return variant === 'rail' ? <Tooltip content={text}><span className="inline-flex">{pop}</span></Tooltip> : pop
}

// Kaki sidebar (.side-foot): garis rambut selebar menu, status sinkron 4 px di bawahnya; teks berpusat 24 px dari tepi bawah.
// Rail: titik status hanya saat koneksi bermasalah (tombol lebarkan ada di balik logo di atas).
function SidebarFoot({ railed }: { railed: boolean }) {
  if (railed) {
    return (
      <div className="flex shrink-0 flex-col items-center gap-1 pb-2">
        <SyncStatus variant="rail" />
      </div>
    )
  }
  return <div className="mx-3 shrink-0 pt-1"><SyncStatus variant="foot" /></div>
}

export interface Crumb { label: string; href?: string }

// Kunci pintasan sesuai OS: ⌘K di Mac/iOS, Ctrl K di lainnya
const IS_APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
const SHORTCUT = IS_APPLE ? '⌘K' : 'Ctrl K'
const TOGGLE_KEY = IS_APPLE ? '⌘B' : 'Ctrl B'

type Bleed = boolean | 'split' // isi memenuhi area tanpa padding dan tanpa gulir halaman: true = peta penuh, 'split' = panel terbelah
/** Kiri bilah atas ponsel: 'logo' (Ringkasan dan halaman berkop) atau 'title' = judul halaman dari remah terakhir (Digital twin). */
export type PhoneHeader = 'logo' | 'title'
type PageChrome = { crumbs: Crumb[]; bleed?: Bleed; phoneHeader?: PhoneHeader; hasMobileActions?: boolean }
/** Bilah kembali ponsel: label tujuan (mis. Perangkat), href tujuan, onBack opsional (klik biasa), aksi kanan (mis. menu ...). */
export interface PhoneBackProps { label: string; href: string; onBack?: () => void; actions?: ReactNode }
type BackState = { label: string; href: string }
type Frame = {
  setPage: (p: PageChrome) => void; actions: HTMLElement | null; mobileActions: HTMLElement | null
  setBack: (b: BackState | null) => void; backFn: MutableRefObject<(() => void) | undefined>; backActions: HTMLElement | null
}
const FrameCtx = createContext<Frame | null>(null)

/**
 * Ponsel (< lg): bilah kembali menggantikan header aplikasi selama komponen ini terpasang. Logo, cari, lonceng, dan avatar hilang;
 * kiri tombol kembali, kanan `actions` (dipasang lewat portal). Toast alarm kritis dan navbar bawah tetap. Desktop: tidak merender apa pun.
 * Dipakai lewat prop Shell `phoneBack` atau langsung di dalam isi halaman (detail yang memegang menunya sendiri).
 */
export function PhoneBack({ label, href, onBack, actions }: PhoneBackProps) {
  const frame = useContext(FrameCtx)
  const phone = usePhone()
  const on = !!frame && phone
  // setBack dan backFn stabil sepanjang umur frame; host aksi yang berganti tidak memasang ulang bilah
  const setBack = frame?.setBack
  const backFn = frame?.backFn
  useLayoutEffect(() => {
    if (!on || !setBack) return
    setBack({ label, href })
    return () => setBack(null)
  }, [on, setBack, label, href])
  useLayoutEffect(() => { if (on && backFn) backFn.current = onBack })
  useLayoutEffect(() => { if (on && backFn) return () => { backFn.current = undefined } }, [on, backFn])
  return on && actions && frame.backActions ? createPortal(actions, frame.backActions) : null
}

// Props chrome per halaman. Di dalam ShellFrame (App) hanya menyetel crumbs/bleed dan memasang actions lewat portal, sehingga sidebar,
// topbar, dan palette tetap terpasang saat pindah halaman (dulu dibongkar dan dibangun ulang tiap rute: ~60 ms removeChild + render).
// Tanpa ShellFrame (halaman dirender sendiri, mis. di tes) Shell membungkus dirinya dengan frame.
// actions: desktop (>= lg) dirender DI DALAM topbar 56, kanan kapsul cari sebelum lonceng (mockup twin-light-1440).
// phoneHeader: kiri bilah atas ponsel; bawaan 'title' untuk peta penuh (bleed true), 'logo' untuk halaman lain.
// phoneBack: ponsel, bilah kembali menggantikan header aplikasi (lihat PhoneBack).
export default function Shell({ crumbs, actions, mobileActions, children, bleed, phoneHeader, phoneBack }: {
  crumbs: Crumb[]; actions?: ReactNode; mobileActions?: ReactNode; children: ReactNode; bleed?: Bleed; phoneHeader?: PhoneHeader; phoneBack?: PhoneBackProps
}) {
  const frame = useContext(FrameCtx)
  const key = JSON.stringify(crumbs)
  const hasMobileActions = !!mobileActions
  // Layout effect: frame sudah berganti crumbs/padding sebelum lukisan pertama halaman baru (juga di dalam flushSync view transition)
  useLayoutEffect(() => { frame?.setPage({ crumbs, bleed, phoneHeader, hasMobileActions }) }, [frame, key, bleed, phoneHeader, hasMobileActions]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!frame) return <ShellFrame><Shell crumbs={crumbs} actions={actions} mobileActions={mobileActions} bleed={bleed} phoneHeader={phoneHeader} phoneBack={phoneBack}>{children}</Shell></ShellFrame>
  return (
    <>
      {children}
      {phoneBack && <PhoneBack {...phoneBack} />}
      {actions && frame.actions && createPortal(actions, frame.actions)}
      {mobileActions && frame.mobileActions && createPortal(mobileActions, frame.mobileActions)}
    </>
  )
}

// Frame Campus NetMap, dipasang sekali di App untuk semua halaman ber-Shell
export function ShellFrame({ children }: { children: ReactNode }) {
  const [{ crumbs, bleed, phoneHeader, hasMobileActions }, setPage] = useState<PageChrome>({ crumbs: [{ label: 'Jaringan kampus' }] })
  const [actionsEl, setActionsEl] = useState<HTMLElement | null>(null)
  const [mobileActionsEl, setMobileActionsEl] = useState<HTMLElement | null>(null)
  // Bilah kembali ponsel (PhoneBack): label dan href di state (header dirender ulang), onBack di ref, aksi lewat portal
  const [back, setBack] = useState<BackState | null>(null)
  const backFn = useRef<(() => void) | undefined>(undefined)
  const [backActionsEl, setBackActionsEl] = useState<HTMLElement | null>(null)
  const frame = useMemo(() => ({ setPage, actions: actionsEl, mobileActions: mobileActionsEl, setBack, backFn, backActions: backActionsEl }), [actionsEl, mobileActionsEl, backActionsEl])
  // Wadah gulir bertahan antarhalaman: pindah seksi mulai dari atas seperti saat frame masih dipasang ulang; item dalam seksi yang sama tidak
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

  // Lebar konten berubah seketika (lebar rail tidak di-tween): MapLibre cukup diberi tahu sekali
  useEffect(() => {
    const id = requestAnimationFrame(refitMap)
    return () => cancelAnimationFrame(id)
  }, [railed])

  // Ctrl B / Cmd B membuka dan menciutkan sidebar (desktop). Tidak di kolom isian (tebal di editor teks) dan tidak saat mengedit.
  const phone = usePhone()
  // Mode edit di twin: bilah editor menggantikan isi topbar (mockup edit-light-1440: judul Edit peta, lantai, simpan, undo, Selesai;
  // kanan hanya tema dan avatar) dan header ponsel (edit-light-390). EditorPanel memasang bilahnya ke slot ini lewat portal.
  const deskEditBar = editing && onTwin && !phone
  const phoneEditBar = phoneEditing && onTwin && phone
  const setDeskHost = (el: HTMLElement | null) => { if (useEditorBarHost.getState().desk !== el) useEditorBarHost.setState({ desk: el }) }
  const toastH = useCriticalFloat((s) => (s.on ? s.h : 0))
  useEffect(() => {
    const pad = !phone && toastH ? `${toastH + 48}px` : '0px'
    document.documentElement.style.setProperty('--nm-toast-pad', pad)
    // Kaki menempel (nm-sticky-foot) jadi biasa selama toast melayang: kaki menempel selalu di dasar panel, tepat di bawah toast
    if (pad === '0px') delete document.documentElement.dataset.toastFloat
    else document.documentElement.dataset.toastFloat = ''
  }, [phone, toastH])
  const setCriticalSlot = (el: HTMLElement | null) => { if (useCriticalSlot.getState().el !== el) useCriticalSlot.setState({ el }) }
  const setPhoneHost = (el: HTMLElement | null) => { if (useEditorBarHost.getState().phone !== el) useEditorBarHost.setState({ phone: el }) }
  const tiny = useMedia('(max-width: 359.98px)')
  // Ponsel sempit: aksi halaman (mis. Tambah perangkat) menggantikan tombol cari di bilah atas (mockup perangkat list-light-390);
  // halaman itu punya kolom cari sendiri. 700 sampai 1023 tetap memakai keduanya.
  const narrowPhone = useMedia('(max-width: 699.98px)')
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
  const search = useRoute((s) => s.search)
  const onTopo = onTwin && new URLSearchParams(search).get('view') === 'topologi'
  const tabPage = onTopo ? 'Topologi' : page
  // L4: judul tab memakai pola "<Halaman> - Campus NetMap" (beranda cukup nama produk)
  useEffect(() => {
    document.title = tabPage && tabPage !== PRODUCT_NAME && tabPage !== 'Ringkasan' ? `${tabPage} - ${PRODUCT_NAME}` : PRODUCT_NAME
  }, [tabPage])

  const [scrolled, setScrolled] = useState(false)
  useEffect(() => { setScrolled((s) => (s ? false : s)) }, [path])

  const openPalette = () => setPaletteOpen(true)
  const fillTop = !!bleed && !phone
  // Topbar kiri: semua halaman desktop (termasuk Digital twin) menampilkan breadcrumb datar konsisten (Polines > Halaman, atau Halaman > Detail).
  const title = bleed === true ? (editing && onTwin ? 'Edit peta' : onTopo ? 'Topologi' : page) : undefined
  const baseCrumbs: Crumb[] = title
    ? [{ label: CAMPUS.short, href: '/' }, { label: title }]
    : normalizedCrumbs.length > 1
      ? normalizedCrumbs
      : normalizedCrumbs.length === 1
        ? [{ label: CAMPUS.short, href: path === '/' ? undefined : '/' }, ...normalizedCrumbs]
        : []
  const displayLast = baseCrumbs.length - 1
  // Ponsel: judul halaman di kiri bilah atas bila halaman memilihnya (bawaan peta penuh), selain itu logo
  const phoneTitle = (phoneHeader ?? (bleed === true ? 'title' : 'logo')) === 'title' ? (title ?? page) : undefined
  // Ponsel, halaman detail: bilah kembali menggantikan logo, cari, lonceng, dan avatar (keputusan 19 Des). Editor ponsel menang.
  const phoneBackBar = phone && !phoneEditBar && back ? back : null
  const pageContext = baseCrumbs.length > 0
    ? (
      <Breadcrumbs label="Breadcrumb" separator={<ChevronRight aria-hidden="true" className="size-4 shrink-0 text-fg-subtle" />}>
        {baseCrumbs.map((c, i) => (
          <BreadcrumbItem key={i} href={c.href && i < displayLast ? c.href : undefined} isCurrent={i === displayLast} onClick={c.href && i < displayLast ? spa : undefined}>
            {c.label}
          </BreadcrumbItem>
        ))}
      </Breadcrumbs>
    )
    : undefined
  return (
    <>
      {/* Navbar bawah dalam alur normal: AppShell mengisi sisa tinggi, bukan 100dvh penuh */}
      <div className="flex h-dvh flex-col">
        <div className="min-h-0 flex-1">
          <AppShell
            mobile={phone}
            onScrolledChange={phone ? undefined : setScrolled}
            // Ponsel: slot toast alarm kritis di bawah header 52 (mockup notif-toast-light-390), ikut alur sehingga tidak menutupi isi
            bannerExtra={phone ? <div ref={setCriticalSlot} data-critical-slot className="empty:hidden" /> : undefined}
            // Desktop: toast melayang kanan bawah; area gulir (main dan panel terbelah bertanda nm-toast-pad) mendapat ruang di
            // ujung setinggi toast + 48, jadi isi terbawah (Pusat ekspor, Nonaktifkan akun, Kirim) bisa digulir keluar dari bawahnya
            mainClassName={bleed ? undefined : 'nm-toast-pad'}
            topNav={(
              <TopNav
                label="Navigasi utama"
                mobile={phone}
                bordered={bleed === true || deskEditBar || scrolled}
                // Desktop: pekat satu warna dengan latar (sidebar dan main sama), padding kiri 20 di peta penuh ber-rail, 32 di halaman lain.
                // Ponsel: vibrancy (isi bergulir di bawah bilah); judul halaman memberi garis rambut bawah seperti mockup twin-light-390.
                tall={phoneEditBar}
                className={phone ? cn(phoneEditBar ? 'bg-canvas border-b border-line' : cn('nm-material', tiny ? 'pr-2 pl-3' : 'px-4', (phoneTitle || phoneBackBar) && 'border-b border-line')) : cn('bg-canvas', deskEditBar ? 'pl-0' : 'pl-8 lg:pl-10')}
                style={phone ? (phoneEditBar ? { height: 'calc(60px + env(safe-area-inset-top))', minHeight: 'calc(60px + env(safe-area-inset-top))', paddingTop: 'env(safe-area-inset-top)' } : { height: 'calc(52px + env(safe-area-inset-top))', minHeight: 'calc(52px + env(safe-area-inset-top))', paddingTop: 'env(safe-area-inset-top)' }) : undefined}
                heading={phone ? (phoneEditBar ? <div ref={setPhoneHost} data-editor-bar="phone" className="flex min-w-0 flex-1 items-center" /> : phoneBackBar ? <PhoneBackLink label={phoneBackBar.label} href={phoneBackBar.href} fn={backFn} /> : phoneTitle ? <PhoneTitle text={phoneTitle} /> : <PhoneBrand />) : undefined}
                fillStart={deskEditBar}
                startContent={phone ? undefined : deskEditBar ? <div ref={setDeskHost} data-editor-bar="desk" className="flex min-w-0 flex-1 items-center" /> : pageContext}
                endContent={phoneEditBar ? <div className="hidden"><CriticalAlarm /></div> /* toast kritis tetap tampil lewat portal */ : (
                  <div className="flex shrink-0 items-center gap-1">
                    {/* Bilah kembali: aksi kanan halaman detail (PhoneBack actions) */}
                    {phoneBackBar && <span ref={setBackActionsEl} data-back-actions className="flex items-center gap-2 empty:hidden" />}
                    {phone && !phoneBackBar && !(narrowPhone && hasMobileActions) && (
                      <IconButton label={`Cari cepat (${SHORTCUT})`} variant="ghost" size="md" icon={<Search aria-hidden="true" className="size-5 text-fg" />} onClick={openPalette} />
                    )}
                    {/* Ponsel: status koneksi hanya saat bermasalah (desktop: kaki sidebar) */}
                    {phone && <SyncStatus variant="phone" />}
                    {/* Aksi halaman (Shell actions): desktop di kiri garis pemisah; pil cari selalu terkunci di kanan sebelum lonceng */}
                    <span ref={setActionsEl} data-actions className={phone || deskEditBar ? 'hidden' : 'peer flex items-center gap-2 empty:hidden print:hidden'} />
                    {!phone && !deskEditBar && <span aria-hidden="true" className="mx-2 h-5 w-px shrink-0 bg-line peer-empty:hidden print:hidden" />}
                    {!phone && !deskEditBar && <TopSearch onOpen={openPalette} />}
                    <span ref={setMobileActionsEl} className={cn('flex items-center gap-2 empty:hidden lg:hidden', phoneBackBar && 'hidden')} />
                    {/* Alarm kritis: di ponsel toast di slot bawah header (portal), di sini hanya status pembaca layar. Posisinya tetap
                        di pohon (juga dengan bilah kembali) supaya toast yang ditutup tidak muncul lagi karena dipasang ulang. */}
                    <CriticalAlarm />
                    {!deskEditBar && !phoneBackBar && <NotificationBell />}
                    {!phone && <ThemeToggle />}
                    {phone ? !phoneBackBar && <PhoneUserSheet /> : <UserMenu />}
                  </div>
                )}
              />
            )}
            sideNav={(
              <SideNav
                width={railed ? SIDE_RAIL : SIDE_OPEN}
                collapsible={{ isCollapsed: railed }}
                head={<SidebarHead railed={railed} disabled={editing} onToggle={toggleRail} />}
                foot={<SidebarFoot railed={railed} />}
              >
                <NavSections />
              </SideNav>
            )}
          >
            {/* Peta penuh dan panel terbelah: isi mengisi area main tanpa padding. Halaman lain: kotak luar maks 1520 (isi 1440 + padding 40/sisi); ponsel judul 4 px di bawah bilah (.ptitle) */}
            {/* data-vt-page: area yang bersilang-pudar saat pindah halaman (M1, tokens.css) */}
            <div ref={slot} data-vt-page className={cn('min-h-0 min-w-0', sub && 'max-lg:flex max-lg:flex-col', fillTop && 'flex flex-col', bleed ? 'h-full print:h-auto print:p-0' : 'mx-auto w-full max-w-380 px-split pt-1 pb-12 sm:pt-4 lg:px-10 lg:pt-8 print:h-auto print:p-0')}>
              {/* Pembungkus flex: di ponsel saat ada sub-menu; di desktop untuk halaman penuh supaya peta mengisi sisa tinggi */}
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
