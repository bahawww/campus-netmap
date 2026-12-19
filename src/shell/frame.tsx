// Rangka aplikasi (sistem desain 18 Des, components.css .side/.rail/.top): kolom sidebar setinggi layar di kiri (padding atas 16,
// merek 32, jarak 20 ke menu, kaki status), lalu kolom kanan berisi topbar 56 dan main. Sidebar, topbar, dan main satu warna latar
// (mockup terang dan gelap). Rail 56 menyisakan ikon dengan tooltip. Di bawah lg (`mobile`) sidebar tidak dirender dan bilah atas
// jadi bilah ponsel 52: heading di kiri, endContent di kanan.
import { createContext, useContext, useId, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { Tooltip } from '../ui'
import { cn } from '../ui/cn'

const Collapse = createContext({ isCollapsed: false })
export const useSideNavCollapse = () => useContext(Collapse)

const MAIN_ID = 'app-shell-main'

export function AppShell({ topNav, sideNav, mobile, children, bannerExtra, mainClassName }: { topNav: ReactNode; sideNav: ReactNode; mobile: boolean; children: ReactNode; bannerExtra?: ReactNode; mainClassName?: string }) {
  return (
    <div data-app-shell className="relative flex h-full flex-col overflow-clip bg-bg text-body">
      <a
        href={`#${MAIN_ID}`}
        data-testid="skip-to-content"
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2 focus-visible:left-2 focus-visible:z-toast focus-visible:rounded-ctl focus-visible:bg-surface focus-visible:px-3 focus-visible:py-2 focus-visible:font-title focus-visible:text-accent"
        onClick={(e) => { e.preventDefault(); document.getElementById(MAIN_ID)?.focus() }}
      >
        Lewati ke konten
      </a>
      <div className="flex h-full min-h-0">
        {!mobile && sideNav}
        <div className="flex min-w-0 flex-1 basis-0 flex-col">
          <div role="banner" className="shrink-0 bg-bg">{topNav}{bannerExtra}</div>
          <div role="main" id={MAIN_ID} tabIndex={mobile ? 0 : -1} className={cn('isolate min-h-0 min-w-0 flex-1 basis-0 overflow-auto bg-bg', mainClassName)}>{children}</div>
        </div>
      </div>
    </div>
  )
}

export function TopNav({ label, mobile, className, style, heading, startContent, centerContent, endContent, fillStart, tall }: {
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
}) {
  if (mobile) {
    return (
      <nav aria-label={label} data-mode="mobile-bar" style={style} className={cn('box-border flex items-center', tall ? 'h-15 min-h-15' : 'h-13 min-h-13', className)}>
        <div className="flex min-w-0 flex-1 items-center">{heading}</div>
        {endContent && <div className="ml-auto flex max-w-full shrink-0 items-center gap-1">{endContent}</div>}
      </nav>
    )
  }
  // Desktop: kiri judul/remah (bila ada) lalu cari; kanan aksi halaman, lonceng, tema, avatar. Garis bawah hanya selebar kolom kanan.
  // Padding kiri 32 (halaman biasa) atau 20 (peta penuh dengan rail) diberikan Shell lewat className.
  return (
    <nav aria-label={label} style={style} className={cn('box-border flex h-14 min-h-14 items-center gap-4 border-b border-hairline pr-6', className)}>
      {startContent && <div className={cn('flex min-w-0 items-center gap-4', fillStart ? 'flex-1' : 'shrink')}>{startContent}</div>}
      {centerContent && <div className="flex min-w-0 shrink items-center">{centerContent}</div>}
      <div className={cn('flex min-w-fit items-center justify-end gap-1', fillStart ? 'shrink-0' : 'grow basis-0')}>{endContent}</div>
    </nav>
  )
}

/** Kolom sidebar: kepala (merek), menu, kaki. `nav` hanya memuat tautan menu; tombol ciut dan status ada di kepala/kaki. */
export function SideNav({ width, collapsible, className, head, foot, children }: {
  width: number
  collapsible: { isCollapsed: boolean }
  className?: string
  head?: ReactNode
  foot?: ReactNode
  children: ReactNode
}) {
  const { isCollapsed } = collapsible
  return (
    <Collapse.Provider value={{ isCollapsed }}>
      {/* .side: padding atas 16, merek 32 (pusat y 32), jarak 20 ke grup pertama; kaki menempel di bawah */}
      <div data-sidebar className={cn('box-border flex h-full shrink-0 flex-col gap-5 border-r border-hairline bg-bg pt-4 pb-2', className)} style={{ width }}>
        {head}
        <nav aria-label="Navigasi samping" style={{ width }} className="box-border flex min-h-0 max-w-full flex-1 basis-0 flex-col overflow-hidden">
          <div className={cn('flex min-h-0 flex-1 basis-0 flex-col overflow-x-hidden overflow-y-auto', isCollapsed ? 'items-center gap-1 px-2' : 'gap-5 px-3')}>{children}</div>
        </nav>
        {foot}
      </div>
    </Collapse.Provider>
  )
}

export function SideNavSection({ title, separator, children }: { title: string; separator?: boolean; children: ReactNode }) {
  const { isCollapsed } = useSideNavCollapse()
  const id = useId()
  return (
    <div role="group" aria-labelledby={id} className={cn('flex flex-col', isCollapsed && 'items-center gap-1')}>
      {/* Rail: judul grup tetap dibaca pembaca layar; antargrup garis 24 px (.rsep: jarak 4 + 8 di kedua sisi) */}
      {isCollapsed && separator && <div aria-hidden="true" className="my-2 h-px w-6 bg-hairline" />}
      <div className={isCollapsed ? 'sr-only' : 'flex px-2 pb-2 select-none'}>
        <span id={id} className="min-w-0 truncate text-hint font-title text-text-tertiary">{title}</span>
      </div>
      {/* .nav: baris 36 rapat tanpa celah (mockup: Ringkasan, Digital twin, Pemantauan berjarak 36) */}
      <div className={cn('flex flex-col', isCollapsed && 'items-center gap-1')}>{children}</div>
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
        'relative box-border flex items-center rounded-inset text-body no-underline transition-colors duration-fast ease-out hover:bg-nav-ind',
        'outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
        isCollapsed ? 'size-10 justify-center coarse:size-11' : 'h-9 gap-3 px-2 coarse:h-11',
        isSelected ? 'bg-nav-ind font-title text-fg' : 'text-muted hover:text-fg',
      )}
    >
      <span className={cn('relative flex size-5 shrink-0 items-center justify-center', isSelected ? 'text-fg' : 'text-text-tertiary')}>{icon}</span>
      <span className={isCollapsed ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{label}</span>
      {!isCollapsed && endContent && <span className="flex shrink-0 items-center">{endContent}</span>}
      {isCollapsed && railBadge}
    </a>
  )
  return <div className="flex flex-col">{isCollapsed ? <Tooltip content={label}>{link}</Tooltip> : link}</div>
}
