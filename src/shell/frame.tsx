// Rangka aplikasi (sistem desain 18 Des, components.css .side/.rail/.top): kolom sidebar setinggi layar di kiri (padding atas 16,
// merek 32, jarak 20 ke menu, kaki status), lalu kolom kanan berisi topbar 56 dan main. Sidebar, topbar, dan main satu warna latar
// (mockup terang dan gelap). Rail 56 menyisakan ikon dengan tooltip. Di bawah lg (`mobile`) sidebar tidak dirender dan bilah atas
// jadi bilah ponsel 52: heading di kiri, endContent di kanan.
import { ViewTransition, createContext, useContext, useEffect, useLayoutEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { Tooltip } from '../ui'
import { cn } from '../ui/cn'

const Collapse = createContext({ isCollapsed: false })
export const useSideNavCollapse = () => useContext(Collapse)

const MAIN_ID = 'app-shell-main'

// Main (kotak tetap, isinya terpotong) yang dipotret, bukan halaman di dalamnya: halaman yang tergulir tidak menimpa topbar.
// Ponsel: detail adalah layar tersendiri, jadi seluruh main bergeser; di desktop panel detail bergerak sendiri (screens/Devices.tsx).
const PAGE_MOTION = { page: 'vt-fade', morph: 'vt-fade', default: 'none' }
const PAGE_MOTION_PHONE = { ...PAGE_MOTION, 'detail-open': 'vt-push', 'detail-close': 'vt-pop' }

export function AppShell({ topNav, sideNav, mobile, children, bannerExtra, mainClassName, mainScroll = true, onScrolledChange }: { topNav: ReactNode; sideNav: ReactNode; mobile: boolean; children: ReactNode; bannerExtra?: ReactNode; mainClassName?: string; mainScroll?: boolean; onScrolledChange?: (scrolled: boolean) => void }) {
  const mainRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = mainRef.current
    if (!el || !onScrolledChange) return
    const tracked = new Set<HTMLElement>()
    const sync = () => {
      if (el.scrollTop > 0) { onScrolledChange(true); return }
      for (const n of tracked) {
        if (!el.contains(n)) tracked.delete(n)
        else if (n.scrollTop > 0) { onScrolledChange(true); return }
      }
      onScrolledChange(false)
    }
    const onScroll = (e: Event) => {
      const t = e.target
      if (t instanceof HTMLElement && t !== el && el.contains(t)) {
        if (t.scrollTop > 0) tracked.add(t)
        else tracked.delete(t)
      }
      sync()
    }
    el.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => el.removeEventListener('scroll', onScroll, { capture: true })
  }, [onScrolledChange])

  return (
    <div data-app-shell className="relative flex h-full flex-col overflow-clip bg-canvas text-body">
      <a
        href={`#${MAIN_ID}`}
        data-testid="skip-to-content"
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2 focus-visible:left-2 focus-visible:z-toast focus-visible:rounded-control focus-visible:bg-surface focus-visible:px-3 focus-visible:py-2 focus-visible:font-emphasis focus-visible:text-interactive"
        onClick={(e) => { e.preventDefault(); document.getElementById(MAIN_ID)?.focus() }}
      >
        Lewati ke konten
      </a>
      <div className="flex h-full min-h-0">
        {!mobile && sideNav}
        <div className="flex min-w-0 flex-1 basis-0 flex-col">
          <div role="banner" className="shrink-0 bg-canvas">{topNav}{bannerExtra}</div>
          <ViewTransition name="page" default={mobile ? PAGE_MOTION_PHONE : PAGE_MOTION}>
            <div ref={mainRef} role="main" id={MAIN_ID} tabIndex={mobile ? 0 : -1} className={cn('isolate min-h-0 min-w-0 flex-1 basis-0 bg-canvas', mainScroll ? 'overflow-auto scroll-stable' : 'overflow-hidden', mainClassName)}>{children}</div>
          </ViewTransition>
        </div>
      </div>
    </div>
  )
}

export function TopNav({ label, mobile, className, style, heading, startContent, centerContent, endContent, fillStart, tall, bordered = true }: {
  label: string
  mobile: boolean
  className?: string
  style?: CSSProperties
  heading?: ReactNode
  startContent?: ReactNode
  centerContent?: ReactNode
  endContent?: ReactNode
  fillStart?: boolean // startContent mengisi lebar (bilah editor di topbar)
  tall?: boolean // ponsel: bilah 60 (bilah editor, mockup edit-light-390), bukan 52
  bordered?: boolean // desktop: garis bawah tampil saat digulir atau di peta penuh/editor
}) {
  if (mobile) {
    return (
      <nav aria-label={label} data-mode="mobile-bar" style={style} className={cn('box-border flex items-center', tall ? 'h-15 min-h-15' : 'h-13 min-h-13', className)}>
        <div className="flex min-w-0 flex-1 items-center">{heading}</div>
        {endContent && <div className="ml-auto flex max-w-full shrink-0 items-center gap-1">{endContent}</div>}
      </nav>
    )
  }
  // Desktop: kiri judul/remah; kanan aksi halaman, cari, lonceng, tema, avatar. Garis bawah muncul saat bergulir (atau peta penuh/editor).
  return (
    <nav aria-label={label} style={style} className={cn('box-border flex h-14 min-h-14 items-center gap-4 border-b pr-6 transition-colors duration-fast lg:pr-10', bordered ? 'border-line' : 'border-transparent', className)}>
      {startContent && <div className={cn('flex min-w-0 items-center gap-4', fillStart ? 'flex-1' : 'shrink')}>{startContent}</div>}
      {centerContent && <div className="flex min-w-0 shrink items-center">{centerContent}</div>}
      <div className={cn('flex min-w-fit items-center justify-end gap-1', fillStart ? 'shrink-0' : 'grow basis-0')}>{endContent}</div>
    </nav>
  )
}

/** Kolom sidebar: kepala (merek), menu, kaki. `nav` hanya memuat tautan menu; tombol ciut dan status ada di kepala/kaki. */
export function SideNav({ width, collapsible, activeKey, className, head, foot, children }: {
  width: number
  collapsible: { isCollapsed: boolean }
  activeKey?: string
  className?: string
  head?: ReactNode
  foot?: ReactNode
  children: ReactNode
}) {
  const { isCollapsed } = collapsible
  const boxRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const rafRef = useRef(0)
  const placeRef = useRef<(instant?: boolean) => void>(() => {})

  placeRef.current = (instant = false) => {
    const box = boxRef.current
    const pill = pillRef.current
    if (!box || !pill) return
    const active = Array.from(box.getElementsByTagName('a')).find((a) => a.getAttribute('aria-current') === 'page')
    const boxRect = box.getBoundingClientRect()
    const linkRect = active?.getBoundingClientRect()
    if (!active || !linkRect || !boxRect.width || !linkRect.width || !linkRect.height) {
      pill.style.opacity = '0'
      delete box.dataset.sidenavReady
      delete pill.dataset.glideAnim
      return
    }
    if (instant) delete pill.dataset.glideAnim
    const x = box.scrollLeft + linkRect.left - boxRect.left
    const y = box.scrollTop + linkRect.top - boxRect.top
    pill.style.width = `${linkRect.width}px`
    pill.style.height = `${linkRect.height}px`
    pill.style.transform = `translate3d(${x}px, ${y}px, 0)`
    pill.style.opacity = '1'
    if (box.dataset.sidenavReady === undefined || instant) {
      box.dataset.sidenavReady = ''
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0
        pill.dataset.glideAnim = ''
      })
    }
  }

  useLayoutEffect(() => {
    placeRef.current(false)
  }, [activeKey, isCollapsed])

  useEffect(() => {
    const box = boxRef.current
    if (!box || typeof ResizeObserver !== 'function') return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current) }
    let lastW = box.getBoundingClientRect().width
    let lastH = box.getBoundingClientRect().height
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      const w = r ? r.width : box.getBoundingClientRect().width
      const h = r ? r.height : box.getBoundingClientRect().height
      if (Math.abs(w - lastW) < 0.5 && Math.abs(h - lastH) < 0.5) return
      lastW = w
      lastH = h
      placeRef.current(true)
    })
    ro.observe(box)
    return () => {
      ro.disconnect()
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  return (
    <Collapse.Provider value={{ isCollapsed }}>
      {/* .side: padding atas 12 + merek 32 = pusat y 28 (segaris persis dengan topbar h-14 pusat y 28); jarak 16 ke grup pertama */}
      <div data-sidebar className={cn('box-border flex h-full shrink-0 flex-col gap-4 bg-canvas pt-3 pb-2', className)} style={{ width }}>
        {head}
        <nav aria-label="Navigasi samping" style={{ width }} className="box-border flex min-h-0 max-w-full flex-1 basis-0 flex-col overflow-hidden">
          <div ref={boxRef} className="relative isolate flex min-h-0 flex-1 basis-0 flex-col gap-3 overflow-x-hidden overflow-y-auto px-2">
            <span aria-hidden="true" data-sidenav-pill="" ref={pillRef} className="ui-nav-pill pointer-events-none absolute top-0 left-0 -z-10 rounded-inset bg-surface-active opacity-0" />
            {children}
          </div>
        </nav>
        {foot}
      </div>
    </Collapse.Provider>
  )
}

export function SideNavSection({ title, separator, children }: { title: string; separator?: boolean; children: ReactNode }) {
  return (
    <div role="group" aria-label={title} className={cn('flex flex-col gap-1', separator && 'border-t border-line pt-3')}>
      <div className="flex flex-col gap-1">{children}</div>
    </div>
  )
}

export function SideNavItem({ href, label, icon, isSelected, endContent, railBadge, onClick, ...rest }: {
  href: string
  label: string
  icon: ReactNode
  isSelected?: boolean
  endContent?: ReactNode
  /** Rail: hitungan kecil di pojok ikon. */
  railBadge?: ReactNode
  'aria-label'?: string
  onClick?: (e: MouseEvent) => void
}) {
  const { isCollapsed } = useSideNavCollapse()
  const link = (
    <a
      href={href}
      onClick={onClick}
      aria-label={rest['aria-label']}
      aria-current={isSelected ? 'page' : undefined}
      className={cn(
        'relative box-border flex h-9 w-full items-center rounded-inset text-body no-underline transition-colors duration-base ease-out ui-press hover:bg-surface-hover active:bg-surface-active coarse:h-11',
        'outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive',
        !isCollapsed && 'pr-3',
        isSelected ? 'bg-surface-active font-emphasis text-fg' : 'text-fg-muted hover:text-fg',
      )}
    >
      {/* Slot ikon lebar tetap 40 px (x 8..48, pusat 28 px = pusat logo & rail 56 px) agar posisi ikon diam saat ciut/lebar */}
      <span className={cn('relative flex w-10 shrink-0 items-center justify-center', isSelected ? 'text-fg' : 'text-fg-subtle')}>{icon}</span>
      <span className={isCollapsed ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{label}</span>
      {!isCollapsed && endContent && <span className="flex shrink-0 items-center">{endContent}</span>}
      {isCollapsed && railBadge}
    </a>
  )
  return <div className="flex flex-col">{isCollapsed ? <Tooltip content={label}>{link}</Tooltip> : link}</div>
}
