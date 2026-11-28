// DashboardShell NetTwin: rail kiri 224px (bisa diciutkan ke 60px) + header padat dengan breadcrumb.
// Diadaptasi dari formwork-ui patterns/dashboard/DashboardShell.tsx; di bawah lg rail menjadi drawer.
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { Activity, ChevronRight, FileText, Gauge, LayoutGrid, LogOut, Map as MapIcon, Menu, PanelLeft, Server, TriangleAlert, UserCog, Users, X } from 'lucide-react'
import ThemeToggle from '../components/ThemeToggle'
import { me, useMe } from '../collab'
import { isOpen, useAlarms } from '../alarms'
import { useLive } from '../live'
import { fmtAge, useMetrics, useSyncAge } from '../metrics/client'
import { onLinkClick, useRoute } from '../router'
import { cx, textOn } from '../ui'
import { BadgeDot } from '../formwork/ui'
import { iconBtn } from '../formwork/styles'

const NAV = [
  { href: '/', label: 'Ringkasan', icon: LayoutGrid },
  { href: '/digital-twin', label: 'Digital twin', icon: MapIcon },
  { href: '/perangkat', label: 'Perangkat', icon: Server },
  { href: '/pemantauan', label: 'Pemantauan', icon: Gauge },
  { href: '/alarm', label: 'Alarm', icon: TriangleAlert },
  { href: '/laporan', label: 'Laporan', icon: FileText },
  { href: '/anomali', label: 'Anomali AI', icon: Activity },
  { href: '/akses', label: 'Akses', icon: Users },
] as const

const lsGet = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* abaikan */ } }
const refitMap = () => window.dispatchEvent(new Event('resize')) // MapLibre perlu tahu kontainernya berubah lebar

const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`))

function Nav({ collapsed, onPicked }: { collapsed: boolean; onPicked?: () => void }) {
  const path = useRoute((s) => s.path)
  const open = useAlarms((s) => s.active.filter(isOpen).length)
  return (
    <nav aria-label="Menu utama" className="flex flex-col gap-1">
      {NAV.map(({ href, label, icon: I }) => {
        const on = isActive(path, href)
        const n = href === '/alarm' ? open : 0
        const full = n ? `${label}, ${n} terbuka` : label
        return (
          <a
            key={href} href={href} aria-current={on ? 'page' : undefined} aria-label={collapsed || n ? full : undefined} title={collapsed ? full : undefined}
            onClick={(e) => { onLinkClick(e); onPicked?.() }}
            className={cx('flex min-h-10 items-center gap-2.5 rounded-ctl px-2.5 py-2 text-body transition-colors duration-(--motion-dur-fast)', collapsed && 'justify-center px-0', on ? 'bg-(--color-surface-2) text-(--color-fg)' : 'text-(--color-muted) hover:bg-(--color-surface-2)/60 hover:text-(--color-fg)')}
          >
            <span className="relative flex shrink-0">
              <I aria-hidden className={cx('size-4', on && 'text-(--color-accent)')} />
              {n > 0 && collapsed && <span aria-hidden className="absolute -top-1 -right-1 size-2 rounded-full bg-(--color-error)" />}
            </span>
            {!collapsed && <span className="truncate">{label}</span>}
            {n > 0 && !collapsed && <span aria-hidden className="ml-auto rounded-chip bg-(--color-error-fill) px-1.5 text-micro tabular-nums text-(--color-on-fill)">{n > 99 ? '99+' : n}</span>}
          </a>
        )
      })}
    </nav>
  )
}

function SyncNote() {
  const age = useSyncAge()
  const pollSec = useMetrics((s) => s.summary?.pollSec ?? 30)
  const err = useMetrics((s) => s.error)
  return (
    <div className="flex flex-col gap-1 rounded-note border border-(--color-border) bg-(--color-bg) p-3 text-caption" aria-live="polite">
      <p className="text-(--color-fg)">Polling metrik tiap {pollSec} dtk</p>
      <p className={err ? 'text-(--color-error)' : 'text-(--color-muted)'}>{err ? 'Sinkron gagal, mencoba lagi' : age === null ? 'Menyinkronkan' : `Sinkron terakhir ${fmtAge(age)} lalu`}</p>
    </div>
  )
}

function Brand({ sub }: { sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="truncate text-body text-(--color-fg)">NetTwin Kampus</span>
      <span className="truncate text-caption text-(--color-muted)">{sub ?? 'Network monitoring'}</span>
    </div>
  )
}

// Akun di kaki rail. /account, /admin, /logout halaman server (bukan rute SPA), jadi <a> biasa tanpa onLinkClick.
function UserBlock({ collapsed }: { collapsed: boolean }) {
  const name = useMe((s) => s.name), role = useMe((s) => s.role)
  const link = 'flex size-8 shrink-0 items-center justify-center rounded-ctl text-(--color-muted) transition-colors hover:bg-(--color-surface-2) hover:text-(--color-fg) pointer-coarse:size-11'
  const avatar = (
    <a href="/account" title={`${name}: akun dan kata sandi`} aria-label={collapsed ? `Akun ${name}` : undefined} className="flex min-w-0 items-center gap-2 rounded-ctl">
      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full text-caption font-bold" style={{ background: me.color, color: textOn(me.color) }}>{(name.trim()[0] ?? '?').toUpperCase()}</span>
      {!collapsed && <span className="truncate text-body text-(--color-fg)">{name}</span>}
    </a>
  )
  const admin = role === 'admin' && <a href="/admin" className={link} title="Kelola pengguna" aria-label="Kelola pengguna"><UserCog aria-hidden className="size-4" /></a>
  const out = <a href="/logout" className={cx(link, 'hover:text-(--color-error)')} title="Keluar" aria-label="Keluar"><LogOut aria-hidden className="size-4" /></a>
  return collapsed
    ? <div className="flex flex-col items-center gap-1">{avatar}{admin}{out}</div>
    : <div className="flex items-center gap-1 px-1"><span className="min-w-0 flex-1">{avatar}</span>{admin}{out}</div>
}

// Dialog drawer (ponsel/tablet): fokus terkurung sederhana, Esc menutup, fokus kembali ke tombol pembuka
function Drawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close() }, [open])
  return (
    <dialog
      ref={ref} aria-label="Menu" onClose={onClose} onCancel={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
      className="m-0 h-full max-h-none w-64 max-w-[80vw] border-r border-(--color-border) bg-(--color-surface) p-3 text-(--color-fg) backdrop:bg-black/30 open:flex open:flex-col open:justify-between"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between px-1"><Brand /><button type="button" className={iconBtn} aria-label="Tutup menu" onClick={onClose}><X aria-hidden className="size-4" /></button></div>
        <Nav collapsed={false} onPicked={onClose} />
      </div>
      <div className="flex flex-col gap-3"><SyncNote /><UserBlock collapsed={false} /></div>
    </dialog>
  )
}

export interface Crumb { label: string; href?: string }

export default function Shell({ crumbs, actions, mobileActions, children, bleed }: {
  crumbs: Crumb[]; actions?: ReactNode; mobileActions?: ReactNode; children: ReactNode
  bleed?: boolean // isi memenuhi area tanpa padding dan tanpa gulir halaman (peta penuh)
}) {
  // Halaman peta penuh punya pilihan sendiri, bawaan ikon saja: lebar layar untuk peta dan panelnya
  const railKey = bleed ? 'fw.rail.map' : 'fw.rail'
  const [collapsed, setCollapsed] = useState(() => (lsGet(railKey) ?? (bleed ? '1' : '0')) === '1')
  const [drawer, setDrawer] = useState(false)
  const dummy = useMetrics((s) => s.summary?.source === 'dummy')
  // Live = metrik terakhir berhasil dan pemantau status server menjawab; selain itu Offline (data di layar bisa basi)
  const metricsOk = useMetrics((s) => !s.error), liveOk = useLive((s) => s.ok || !s.enabled)
  const online = metricsOk && liveOk
  useEffect(() => { lsSet(railKey, collapsed ? '1' : '0'); const id = requestAnimationFrame(refitMap); return () => cancelAnimationFrame(id) }, [collapsed, railKey])
  const page = crumbs[crumbs.length - 1]?.label

  return (
    <div className="flex h-full bg-(--color-bg) font-body text-(--color-fg) print:h-auto">
      <aside aria-label="Navigasi" className={cx('hidden shrink-0 print:hidden flex-col justify-between border-r border-(--color-border) bg-(--color-surface) p-3 lg:flex', collapsed ? 'w-15' : 'w-56')}>
        <div className="flex flex-col gap-4">
          <div className={cx('flex items-center px-1', collapsed ? 'justify-center' : 'justify-between gap-2')}>
            {!collapsed && <Brand />}
            <button type="button" className={iconBtn} aria-label={collapsed ? 'Lebarkan menu' : 'Ciutkan menu'} aria-expanded={!collapsed} onClick={() => setCollapsed((c) => !c)}><PanelLeft aria-hidden className="size-4" /></button>
          </div>
          <Nav collapsed={collapsed} />
        </div>
        <div className="flex flex-col gap-3">{!collapsed && <SyncNote />}<UserBlock collapsed={collapsed} /></div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky print:hidden top-0 z-20 flex min-h-14 items-center justify-between gap-3 border-b border-(--color-border) bg-(--color-bg) px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <button type="button" className={cx(iconBtn, 'border-transparent lg:hidden')} aria-label="Buka menu" onClick={() => setDrawer(true)}><Menu aria-hidden className="size-4" /></button>
            <span className="min-w-0 lg:hidden"><Brand sub={page} /></span>
            <nav aria-label="Breadcrumb" className="hidden min-w-0 lg:block">
              <ol className="flex items-center gap-1.5 text-body">
                {crumbs.map((c, i) => (
                  <Fragment key={i}>
                    {i > 0 && <li aria-hidden className="text-(--color-muted)"><ChevronRight className="size-3.5" /></li>}
                    <li className="min-w-0 truncate">
                      {c.href && i < crumbs.length - 1
                        ? <a href={c.href} onClick={(e) => onLinkClick(e)} className="text-(--color-muted) hover:text-(--color-fg)">{c.label}</a>
                        : <span aria-current={i === crumbs.length - 1 ? 'page' : undefined} className={i === crumbs.length - 1 ? 'text-(--color-fg)' : 'text-(--color-muted)'}>{c.label}</span>}
                    </li>
                  </Fragment>
                ))}
              </ol>
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {dummy && <span title="METRICS_SOURCE=dummy: angka metrik bukan hasil polling perangkat" className="rounded-chip border border-dashed border-(--color-border-strong) px-2 py-0.5 text-micro text-(--color-muted) max-sm:hidden">Data contoh</span>}
            <BadgeDot tone={online ? 'success' : 'error'}>{online ? 'Live' : 'Offline'}</BadgeDot>
            <span className="hidden items-center gap-2 lg:flex">{actions}</span>
            <span className="flex items-center gap-2 lg:hidden">{mobileActions}</span>
            <ThemeToggle className={iconBtn} />
          </div>
        </header>
        <main className={cx('relative min-h-0 flex-1', bleed ? 'overflow-hidden' : 'overflow-y-auto p-4 sm:p-6 print:overflow-visible print:p-0')}>{children}</main>
      </div>
      <Drawer open={drawer} onClose={() => setDrawer(false)} />
    </div>
  )
}
