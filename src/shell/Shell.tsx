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
import { colorVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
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
import { useConnection } from '../connection'
import { isSectionChange, onLinkClick, useRoute } from '../router'
import { CAMPUS, PRODUCT_NAME } from '../labels'
import { useDataStore } from '../dataStore'
import { createPortal } from 'react-dom'
import { bp, c, motion, r } from '../styles/app.stylex'
import { fw, t, u, withClass } from '../styles/ui'
import { brandMarker, mat } from './shell.stylex'
import { Avatar } from '../account/Avatar'
import { ROLE } from '../account/roles'
import { useTheme, type ThemeMode } from '../theme'
import { useEditRail } from './editRail'
import { usePhone } from './phone'
import { NotificationBell } from './NotificationBell'
import { BottomNav, isActive, subGroupFor, SubSwitch } from './BottomNav'
import { CriticalAlarm } from './CriticalAlarm'

// CommandPalette menarik yjs/editorStore: dimuat malas, di-prefetch saat idle dan saat Ctrl/Cmd+K pertama
const loadPalette = () => import('../components/CommandPalette')
const CommandPalette = lazy(loadPalette)
// Selama chunk palette dimuat: kolom isian ringan berfokus, supaya ketikan tidak bocor ke pintasan peta/editor
function PaletteFallback({ onText, onClose }: { onText: (t: string) => void; onClose: () => void }) {
  return (
    <div {...stylex.props(sh.overlay)}>
      <div {...withClass('nm-material', stylex.props(sh.palBox))}>
        <input
          // native: kolom isian fallback sementara, harus ringan selama chunk palette dimuat
          autoFocus
          type="search"
          aria-label="Cari perangkat, gedung, ruangan, alarm, halaman, atau aksi"
          placeholder="Cari perangkat, IP, gedung, ruang, alarm, halaman..."
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}
          {...stylex.props(t.body, sh.palInput, sh.ring)}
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
                  <span {...stylex.props(sh.rel, sh.inlineFlex)}>
                    <Icon aria-hidden="true" {...stylex.props(sh.sz18)} />
                    {isCollapsed && n > 0 && (
                      <span aria-hidden="true" {...stylex.props(t.micro, sh.railBadge)}>{badge}</span>
                    )}
                  </span>
                )}
                selectedIcon={(
                  <span {...stylex.props(sh.rel, sh.inlineFlex, sh.accent)}>
                    <Icon aria-hidden="true" {...stylex.props(sh.sz18)} />
                    {isCollapsed && n > 0 && (
                      <span aria-hidden="true" {...stylex.props(t.micro, sh.railBadge)}>{badge}</span>
                    )}
                  </span>
                )}
                isSelected={isActive(path, item.href)}
                aria-label={n > 0 ? `${item.label}, ${n} terbuka` : count > 0 ? `${item.label}, ${count}` : undefined}
                endContent={n > 0
                  ? <span {...stylex.props(sh.capsule)}>{badge}</span>
                  : count > 0 ? <span {...stylex.props(t.caption, sh.count)}>{count}</span> : undefined}
                onClick={spa}
              />
            )
          })}
          {gi === NAV_GROUPS.length - 1 && role === 'admin' && (
            <SideNavItem href="/akses" label="Akses" icon={<Users aria-hidden="true" {...stylex.props(sh.sz18)} />} selectedIcon={<Users aria-hidden="true" {...stylex.props(sh.sz18, sh.accent)} />} isSelected={isActive(path, '/akses')} onClick={spa} />
          )}
          {gi === NAV_GROUPS.length - 1 && role === null && (
            <div aria-hidden="true" inert {...stylex.props(sh.hidden)}>
              <SideNavItem href="/akses" label="Akses" icon={<Users aria-hidden="true" {...stylex.props(sh.sz18)} />} />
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
    <div {...stylex.props(sh.brandBar)} style={{ width: railed ? SIDE_RAIL : SIDE_OPEN }}>
      <Tooltip content={`${act} (${TOGGLE_KEY})`}>
        <button
          // native: tombol logo berpindah ikon saat hover (marker grup), bukan tombol aksi biasa
          type="button"
          aria-label={`${PRODUCT_NAME} ${CAMPUS.short}, ${act.toLowerCase()}`}
          aria-keyshortcuts={IS_APPLE ? 'Meta+B' : 'Control+B'}
          aria-expanded={!railed}
          disabled={disabled}
          onClick={onToggle}
          {...stylex.props(brandMarker, sh.brandBtn, sh.colorsFast, sh.ring, disabled ? sh.brandDisabled : sh.brandHover, railed ? sh.brandRail : sh.brandOpen)}
        >
          <span {...stylex.props(sh.logoBox)}>
            <LogoMark xstyle={[sh.logo, !disabled && sh.logoHide]} />
            {!disabled && <Panel aria-hidden="true" {...stylex.props(sh.panelIcon)} />}
          </span>
          {!railed && (
            <span {...stylex.props(sh.brandText)}>
              <span {...stylex.props(sh.brandName)}>{PRODUCT_NAME}</span>
              <span {...stylex.props(sh.brandSub)}>{CAMPUS.short}</span>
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
      // native: pemicu berbentuk kolom cari, bukan tombol aksi biasa
      type="button"
      aria-label={`Cari atau lompat (${SHORTCUT})`}
      title={`Cari halaman, perangkat, atau alarm (${SHORTCUT})`}
      onClick={onOpen}
      {...stylex.props(sh.topSearch, sh.colorsFast, sh.ring)}
    >
      <Search aria-hidden="true" {...stylex.props(sh.icon16)} />
      <span {...stylex.props(sh.searchText)}>Cari halaman, perangkat, atau alarm</span>
      <Kbd keys="mod+k" />
    </button>
  )
}

// Logo NetTwin "Cermin Kembar": segi enam dibelah dua, kiri padat (gedung nyata), kanan garis (kembaran digital). Bentuknya sama dengan public/favicon.svg.
function LogoMark({ xstyle }: { xstyle?: stylex.StyleXStyles }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" {...stylex.props(xstyle)} fill="currentColor">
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
  user: { fontSize: 'var(--text-caption)', lineHeight: 'var(--text-caption--line-height)', color: colorVars['--color-text-secondary'] },
  item: {
    display: 'flex',
    alignItems: 'center',
    gap: spacingVars['--spacing-2'],
    minHeight: { default: 32, '@media (pointer: coarse)': 44 },
    paddingInline: spacingVars['--spacing-2'],
    borderRadius: r.ctl,
    color: colorVars['--color-text-primary'],
    textDecoration: 'none',
    backgroundColor: { default: null, ':hover': colorVars['--color-background-muted'] },
    outlineColor: colorVars['--color-accent'],
  },
  theme: { justifyContent: 'space-between', backgroundColor: 'transparent' },
  rule: { borderWidth: 0, borderTopWidth: 1, borderTopStyle: 'solid', borderColor: colorVars['--color-border'], marginBlock: spacingVars['--spacing-1'], marginInline: 0 },
})

// Menu akun (Dropdown R): popover tertambat (juga di ponsel), bukan menu, supaya baris tema bisa berupa tiga tombol ikon.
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
          {link('/akun', 'Akun saya', <UserRound aria-hidden="true" {...stylex.props(sh.sz16)} />)}
          {role === 'admin' && link('/akses', 'Akses', <Users aria-hidden="true" {...stylex.props(sh.sz16)} />)}
          <div {...stylex.props(menu.item, menu.theme)}>
            <span>Tema</span>
            <SegmentedControl label="Tema" value={mode} onChange={(m) => setMode(m as ThemeMode)} size="sm">
              {THEME_ORDER.map((m) => {
                const I = THEME_ICON[m]
                return <SegmentedControlItem key={m} value={m} label={THEME_NAME[m]} isLabelHidden icon={<I aria-hidden="true" {...stylex.props(sh.sz16)} />} />
              })}
            </SegmentedControl>
          </div>
          <hr {...stylex.props(menu.rule)} />
          <a href="/logout" {...stylex.props(menu.item)}><LogOut aria-hidden="true" {...stylex.props(sh.sz16)} />Keluar</a>
        </div>
      )}
    >
      <button
        // native: pemicu popover berbentuk avatar bulat dengan cincin aktif
        type="button"
        aria-label={label}
        title={label}
        {...stylex.props(sh.avatarBtn, sh.colorsFast, sh.ring, active ? sh.avatarOn : sh.avatarOff)}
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
    <div ref={wrapRef} data-pill {...stylex.props(sh.rel)}>
      <button
        // native: pemicu popover status, jangkarnya triggerRef untuk fokus
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Status koneksi: ${label}. Klik untuk rincian`}
        title={`Status: ${label}`}
        onClick={() => setOpen((v) => !v)}
        {...stylex.props(t.caption, sh.pill, sh.colorsFast, sh.ring, tone === 'error' && sh.pillErr)}
      >
        <span {...stylex.props(sh.inlineFlex, pending && sh.hidden)}><StatusDot variant={tone} label={label} /></span>
        {/* Selama sumber belum diketahui, lebar dicadangkan untuk label kunjungan terakhir (::after tanpa teks DOM), jadi topbar tidak bergeser dan tidak ada celah sesudahnya */}
        <span {...stylex.props(sh.rsv)} style={{ '--rsv-label': JSON.stringify(pending ? lastLabel : label) } as CSSProperties}>
          <span {...stylex.props(sh.cell, sh.hideSm, pending && sh.hidden)}>{label}</span>
          {/* M6: di ponsel titik tetap diberi teks pendek (Live, Offline), bukan titik saja */}
          <span aria-hidden="true" {...stylex.props(sh.cell, sh.showSmOnly, pending && sh.hidden)}>{conn.short}</span>
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Rincian status koneksi"
          {...stylex.props(u.pop, t.body, sh.pop)}
        >
          <div {...stylex.props(sh.popHead, u.ruleB)}>
            <span {...stylex.props(fw.title, sh.fg)}>Status koneksi</span>
            <Badge variant={tone} label={label} />
          </div>
          <p {...stylex.props(t.caption, sh.desc)}>{conn.description}</p>
          <dl {...stylex.props(t.caption, sh.dl)}>
            <div {...stylex.props(sh.dlRow)}>
              <dt {...stylex.props(sh.dt)}>Status perangkat</dt>
              <dd {...stylex.props(sh.dd, sh.fg)}>{liveDetail}</dd>
            </div>
            <div {...stylex.props(sh.dlRow)}>
              <dt {...stylex.props(sh.dt)}>Metrik</dt>
              <dd {...stylex.props(sh.dd, sh.tab, metricsErr ? sh.err : sh.fg)}>{metricsDetail}</dd>
            </div>
            <div {...stylex.props(sh.dlRow)}>
              <dt {...stylex.props(sh.dt)}>Sinkronisasi tim</dt>
              <dd {...stylex.props(sh.dd, collabStatus === 'offline' ? sh.err : sh.fg)}>{collabDetail}</dd>
            </div>
          </dl>
          <div {...stylex.props(sh.popFoot, u.ruleT)}>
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
    <span {...stylex.props(sh.hideSm)}>
      <Tooltip content={`Tema: ${THEME_NAME[mode]}. Klik untuk ganti`}>
        <IconButton
          label={`Tema: ${THEME_NAME[mode]}. Klik untuk ganti`}
          variant="ghost"
          size="lg"
          icon={<I aria-hidden="true" {...stylex.props(sh.sz16)} />}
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
      <span {...stylex.props(sh.circle)}>
        <IconButton label={label} variant="ghost" size="md" icon={<I aria-hidden="true" {...stylex.props(sh.sz18)} />} onClick={() => setMode(dark ? 'light' : 'dark')} />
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
      <div {...stylex.props(sh.root)}>
        <div {...stylex.props(sh.rootFill)}>
          <AppShell
            height="fill"
            style={{ height: '100%' }}
            contentPadding={0}
            mobileNav={{ breakpoint: 'lg', hasToggle: false }}
            topNav={(
              <TopNav
                label="Navigasi utama"
                xstyle={sh.topBar}
                className="nm-material"
                style={phone ? undefined : { padding: 0, paddingInlineEnd: 16 }}
                heading={phone
                  ? <span {...stylex.props(fw.title, t.body, sh.phoneTitle, sh.fg)}>{page ?? PRODUCT_NAME}</span>
                  : <BrandToggle railed={railed} disabled={editing} onToggle={toggleRail} />}
                centerContent={phone ? undefined : <TopSearch onOpen={openPalette} />}
                startContent={(
                  <div {...stylex.props(sh.crumbRow)}>
                    {/* Revisi: judul halaman (breadcrumb) di samping logo mulai lg; di bawahnya judul lewat heading */}
                    <div {...stylex.props(sh.crumbs, fw.title)}>
                      <Breadcrumbs label="Breadcrumb" separator={<ChevronRight aria-hidden="true" {...stylex.props(sh.icon16, sh.subtle)} />}>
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
                  <div {...stylex.props(sh.end)}>
                    {/* Desktop: cari di tengah topbar. Ponsel: tetap seperti sebelumnya */}
                    {phone && (
                      <button
                        // native: pemicu palette berbentuk kolom cari mini di topbar ponsel
                        type="button"
                        aria-label={`Cari cepat (${SHORTCUT})`}
                        title={`Cari perangkat, gedung, halaman (${SHORTCUT})`}
                        onClick={openPalette}
                        {...stylex.props(sh.phoneSearch, sh.colorsFast, sh.ring)}
                      >
                        <Search aria-hidden="true" {...stylex.props(sh.sz18)} />
                        <span {...stylex.props(sh.hideTouch)}>Cari atau tekan</span>
                        <span {...stylex.props(sh.hideTouch)}><Kbd keys="mod+k" /></span>
                      </button>
                    )}
                    {/* Status koneksi di bilah atas (desktop dan ponsel): tidak pernah menggeser judul halaman saat muncul */}
                    <StatusPill />
                    {/* Ponsel: slot actions halaman tetap terpasang tapi tersembunyi; di desktop slot ada di baris atas konten */}
                    {phone && <span ref={setActionsEl} {...stylex.props(sh.none)} />}
                    <span ref={setMobileActionsEl} {...stylex.props(sh.mobActions)} />
                    {/* Desktop: kanan atas hanya tombol tema lalu avatar; ruang di kirinya sengaja kosong */}
                    {/* Alarm kritis: kapsul status di bilah atas, popover non-modal; tidak menggeser atau menutupi isi */}
                    <CriticalAlarm />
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
                xstyle={sh.sideBar}
                collapsible={{ isCollapsed: railed, onCollapsedChange: (v) => { if (!editing) setCollapsed(v) }, hasButton: false }}
              >
                <NavSections />
              </SideNav>
            )}
          >
            {/* Peta penuh: isi mengisi area main tanpa padding; halaman lain memakai padding standar */}
            {/* data-vt-page: area yang bersilang-pudar saat pindah halaman (M1, tokens.css) */}
            <div ref={slot} data-vt-page {...stylex.props(sh.slot, sub && sh.slotSub, fillTop && sh.slotFill, bleed ? sh.slotBleed : sh.slotPad)}>
              {sub && <SubSwitch inset={!!bleed} />}
              {/* Revisi desktop: baris atas konten memegang status Live dan aksi halaman (dulu di topbar) */}
              {!phone && (
                <div data-toprow {...stylex.props(sh.topRow, bleed ? sh.topRowBleed : sh.topRowGap)}>
                  <span {...stylex.props(sh.grow)} />
                  <span ref={setActionsEl} data-actions {...stylex.props(sh.actions)} />
                </div>
              )}
              {/* Pembungkus flex: di ponsel saat ada sub-menu; di desktop untuk halaman penuh supaya peta mengisi sisa tinggi di bawah baris atas */}
              <FrameCtx.Provider value={frame}>{fillTop ? <div {...stylex.props(sh.fillWrap)}>{children}</div> : sub ? <div {...stylex.props(sh.subWrap)}>{children}</div> : children}</FrameCtx.Provider>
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

// Fokus papan ketik seragam: cincin 2px aksen, jarak 2px
const ringKeys = { outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 }, outlineColor: { default: null, ':focus-visible': c.accent }, outlineOffset: { default: null, ':focus-visible': 2 } } as const

const sh = stylex.create({
  ring: ringKeys,
  colorsFast: { transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke', transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
  rel: { position: 'relative' },
  inlineFlex: { display: 'inline-flex' },
  hidden: { visibility: 'hidden' },
  none: { display: 'none' },
  fg: { color: c.fg },
  muted: { color: c.muted },
  subtle: { color: c.subtle },
  err: { color: c.error },
  tab: { fontVariantNumeric: 'tabular-nums' },
  grow: { flex: 1 },
  sz16: { width: '1rem', height: '1rem' },
  // Ikon navigasi/kontrol bilah: 20 px (inline 16)
  sz18: { width: '1.25rem', height: '1.25rem' },
  accent: { color: c.accent },
  // Tombol ikon bundar 32 px (44 px di layar sentuh): tema, lonceng, cari ponsel
  circle: { display: 'inline-flex', borderRadius: r.pill, overflow: 'hidden' },
  // Bilah atas: pekat dengan garis rambut bawah; sidebar: permukaan pekat dengan garis rambut kanan
  topBar: { backgroundColor: mat.barBg, borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: mat.hairline },
  sideBar: { backgroundColor: mat.barBg, borderRightWidth: 1, borderRightStyle: 'solid', borderRightColor: mat.hairline },
  // Jumlah alarm: kapsul merah kecil, angka tabular
  capsule: { display: 'inline-grid', placeItems: 'center', minWidth: 18, height: 18, boxSizing: 'border-box', paddingInline: 5, borderRadius: r.pill, backgroundColor: c.errorFill, color: c.onFill, fontSize: 11, lineHeight: '18px', fontWeight: 600, fontVariantNumeric: 'tabular-nums' },
  icon16: { width: '1rem', height: '1rem', flexShrink: 0 },
  hideSm: { display: { default: null, [bp.maxSm]: 'none' } },
  // Petunjuk papan ketik: tidak di ponsel/tablet sentuh (tanpa papan ketik)
  hideTouch: { display: { default: null, [bp.maxMd]: 'none', [bp.coarse]: 'none' } },
  // Judul halaman ponsel: membungkus, tidak dipotong; sejajar talang konten
  phoneTitle: { minWidth: 0, overflowWrap: 'break-word', paddingInlineStart: '0.5rem' },
  showSmOnly: { display: { default: null, [bp.sm]: 'none' } },
  overlay: { position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', backgroundColor: 'color-mix(in srgb, black 24%, transparent)', paddingInline: '1rem', paddingTop: '15vh' },
  palBox: { width: '100%', maxWidth: '40rem', padding: '0.75rem', boxSizing: 'border-box', borderRadius: r.tile, borderWidth: 1, borderStyle: 'solid', borderColor: mat.hairline, backgroundColor: mat.card, boxShadow: mat.shadowFloat },
  palInput: {
    height: '2.5rem',
    width: '100%',
    boxSizing: 'border-box',
    borderRadius: r.ctl,
    borderWidth: 0,
    backgroundColor: mat.fieldFill,
    paddingInline: '0.75rem',
    color: c.fg,
    minHeight: { default: null, [bp.coarse]: '2.75rem' },
    '::placeholder': { color: c.subtle },
  },
  railBadge: { position: 'absolute', top: '-0.375rem', left: '0.75rem', boxShadow: '0 0 0 2px var(--color-bg)', minWidth: '1rem', borderRadius: r.pill, backgroundColor: c.errorFill, paddingInline: '0.25rem', textAlign: 'center', lineHeight: '1rem', color: c.onFill, fontVariantNumeric: 'tabular-nums' },
  count: { color: c.muted, fontVariantNumeric: 'tabular-nums' },
  brandBar: { boxSizing: 'border-box', display: 'flex', height: '3.25rem', flexShrink: 0, alignItems: 'center', paddingInline: '0.5rem' },
  brandBtn: { display: 'inline-flex', minWidth: 0, cursor: { default: 'pointer', ':disabled': 'default' }, alignItems: 'center', gap: '0.625rem', borderRadius: r.ctl, textAlign: 'left' },
  brandHover: { backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: mat.fieldFill } } },
  brandName: { fontSize: 'var(--text-body-lg)', lineHeight: '18px', fontWeight: 600, letterSpacing: '-0.01em', color: c.fg, whiteSpace: 'nowrap' },
  brandSub: { fontSize: 'var(--text-caption)', lineHeight: '16px', color: c.muted, whiteSpace: 'nowrap' },
  brandDisabled: {},
  brandRail: { width: '2.5rem', height: '2.5rem', justifyContent: 'center' },
  brandOpen: { padding: '0.25rem', paddingRight: '0.5rem' },
  logoBox: { position: 'relative', display: 'inline-flex', width: '1.75rem', height: '1.75rem', flexShrink: 0, alignItems: 'center', justifyContent: 'center', color: c.accent },
  logo: { width: '1.75rem', height: '1.75rem', transitionProperty: 'opacity', transitionDuration: motion.fast },
  logoHide: { opacity: { default: null, [stylex.when.ancestor(':hover', brandMarker)]: { default: null, [bp.hover]: 0 }, [stylex.when.ancestor(':focus-visible', brandMarker)]: 0 } },
  panelIcon: { position: 'absolute', width: '1.25rem', height: '1.25rem', opacity: { default: 0, [stylex.when.ancestor(':hover', brandMarker)]: { default: 0, [bp.hover]: 1 }, [stylex.when.ancestor(':focus-visible', brandMarker)]: 1 }, transitionProperty: 'opacity', transitionDuration: motion.fast },
  brandText: { display: 'flex', minWidth: 0, flexDirection: 'column' },
  // Kolom cari gaya iOS: isian abu lembut tanpa bingkai, sudut 10 px
  topSearch: {
    display: 'flex',
    height: '2.25rem',
    width: '26rem',
    maxWidth: '100%',
    cursor: 'pointer',
    alignItems: 'center',
    gap: '0.5rem',
    borderRadius: r.ctl,
    borderWidth: 0,
    backgroundColor: mat.fieldFill,
    paddingRight: '0.375rem',
    paddingLeft: '0.75rem',
    fontSize: 'var(--text-body)',
    color: { default: c.muted, ':hover': { default: null, [bp.hover]: c.fg } },
  },
  // Placeholder utuh satu baris (tanpa potong kata); kolom 26rem cukup untuk teks dan Kbd
  searchText: { flex: 1, textAlign: 'left', whiteSpace: 'nowrap' },
  // Ponsel: lingkaran ikon seperti lonceng dan avatar; tablet (md+): kolom cari gaya iOS
  phoneSearch: {
    display: 'inline-flex',
    height: { default: '2rem', [bp.coarse]: '2.75rem' },
    minHeight: { default: null, [bp.coarse]: '2.75rem' },
    minWidth: { default: null, [bp.coarse]: '2.75rem' },
    width: { default: null, [bp.maxMd]: '2rem' },
    cursor: 'pointer',
    alignItems: 'center',
    justifyContent: { default: null, [bp.maxMd]: 'center' },
    gap: '0.5rem',
    borderRadius: { default: r.ctl, [bp.maxMd]: r.pill },
    borderWidth: 0,
    fontSize: 'var(--text-body)',
    backgroundColor: { default: mat.fieldFill, [bp.maxMd]: { default: 'transparent', ':active': mat.fieldFill } },
    paddingRight: { default: '0.5rem', [bp.maxMd]: 0 },
    paddingLeft: { default: '0.625rem', [bp.maxMd]: 0 },
    color: { default: c.muted, ':hover': { default: null, [bp.hover]: c.fg } },
  },
  // 32 px terlihat (cincin aktif pas di avatar); di layar sentuh area ketuk 44 px lewat ::after
  avatarBtn: { position: 'relative', display: 'inline-flex', width: '2rem', height: '2rem', flexShrink: 0, cursor: 'pointer', alignItems: 'center', justifyContent: 'center', borderRadius: r.pill, marginInline: { default: null, [bp.coarse]: '0.375rem' }, '::after': { content: '""', position: 'absolute', inset: { default: 0, [bp.coarse]: '-0.375rem' } } },
  avatarOn: { boxShadow: '0 0 transparent, 0 0 transparent, 0 0 transparent, 0 0 0 2px var(--color-accent), 0 0 transparent' },
  avatarOff: { backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } } },
  pill: {
    display: 'inline-flex',
    height: { default: '2rem', [bp.coarse]: '2.75rem' },
    minHeight: { default: null, [bp.coarse]: '2.75rem' },
    minWidth: { default: null, [bp.coarse]: '2.75rem' },
    cursor: 'pointer',
    alignItems: 'center',
    justifyContent: { default: null, [bp.maxSm]: 'center' },
    gap: '0.5rem',
    borderRadius: r.ctl,
    paddingInline: '0.5rem',
    whiteSpace: 'nowrap',
    color: { default: c.muted, ':hover': { default: null, [bp.hover]: c.fg } },
  },
  pillErr: { color: { default: c.error, ':hover': { default: null, [bp.hover]: c.fg } } },
  rsv: { display: 'grid', '::after': { content: 'var(--rsv-label)', visibility: 'hidden', gridColumnStart: 1, gridRowStart: 1, display: { default: null, [bp.maxSm]: 'none' } } },
  cell: { gridColumnStart: 1, gridRowStart: 1 },
  pop: { position: 'absolute', top: '100%', right: 0, zIndex: 40, marginTop: '0.5rem', width: '18rem', maxWidth: 'calc(100vw - 24px)', borderRadius: r.tile, borderWidth: 1, borderStyle: 'solid', borderColor: c.border, backgroundColor: c.bg, padding: '1rem', color: c.fg, boxShadow: `0 0 transparent, 0 0 transparent, 0 0 transparent, 0 0 transparent, ${r.float}` },
  popHead: { marginBottom: '0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', paddingBottom: '0.5rem' },
  desc: { marginBottom: '0.75rem', color: c.muted },
  dl: { display: 'flex', flexDirection: 'column', gap: '0.5rem' },
  dlRow: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' },
  dt: { flexShrink: 0, color: c.muted },
  dd: { minWidth: 0, textAlign: 'right' },
  popFoot: { marginTop: '0.75rem', paddingTop: '0.75rem' },
  root: { display: 'flex', height: '100dvh', flexDirection: 'column' },
  rootFill: { minHeight: 0, flex: 1 },
  crumbRow: { display: 'flex', minWidth: 0, alignItems: 'center', gap: '0.5rem' },
  crumbs: { display: { default: 'none', [bp.lg]: 'block' }, minWidth: 0 },
  end: { display: 'flex', flexShrink: 0, alignItems: 'center', gap: { default: '0.25rem', [bp.sm]: '0.5rem' } },
  mobActions: { display: { default: 'flex', ':empty': 'none', [bp.lg]: 'none' }, alignItems: 'center', gap: '0.5rem' },
  slot: { minHeight: 0, minWidth: 0 },
  slotSub: { display: { default: null, [bp.maxLg]: 'flex' }, flexDirection: { default: null, [bp.maxLg]: 'column' } },
  slotFill: { display: 'flex', flexDirection: 'column' },
  slotBleed: { height: { default: '100%', [bp.print]: 'auto' }, paddingInline: { default: null, [bp.print]: 0 }, paddingTop: { default: null, [bp.print]: 0 }, paddingBottom: { default: null, [bp.print]: 0 } },
  slotPad: { height: { default: null, [bp.print]: 'auto' }, paddingInline: { default: 'var(--split-x)', [bp.print]: 0 }, paddingTop: { default: '1rem', [bp.sm]: '1.5rem', [bp.print]: 0 }, paddingBottom: { default: '3rem', [bp.lg]: '2rem', [bp.print]: 0 } },
  topRow: { display: { default: 'flex', [bp.print]: 'none' }, minHeight: '2.5rem', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' },
  topRowBleed: { flexShrink: 0, backgroundColor: 'var(--color-bg)', paddingInline: 'var(--split-x)', paddingBlock: '0.25rem' },
  topRowGap: { marginBottom: '1rem' },
  actions: { display: { default: 'flex', ':empty': 'none' }, flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' },
  fillWrap: { position: 'relative', minHeight: 0, flex: 1 },
  subWrap: { minHeight: 0, flex: 1, display: { default: null, [bp.lg]: 'contents' } },
})
