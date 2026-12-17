// Rangka aplikasi: AppShell, TopNav, SideNav, SideNavSection, SideNavItem dan useSideNavCollapse (pengganti Astryx, ukuran diukur dari
// Astryx 0.7.17). Di bawah lg (`mobile`) sidebar tidak dirender dan bilah atas jadi bilah ponsel: heading di kiri, endContent di kanan.
import { createContext, useContext, useId, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { Tooltip } from '../ui'
import { cn } from '../ui/cn'

const Collapse = createContext({ isCollapsed: false })
export const useSideNavCollapse = () => useContext(Collapse)

const MAIN_ID = 'app-shell-main'

export function AppShell({ topNav, sideNav, mobile, children }: { topNav: ReactNode; sideNav: ReactNode; mobile: boolean; children: ReactNode }) {
  return (
    <div data-app-shell className="relative flex h-full flex-col overflow-clip bg-bar text-body">
      <a
        href={`#${MAIN_ID}`}
        data-testid="skip-to-content"
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2 focus-visible:left-2 focus-visible:z-toast focus-visible:rounded-ctl focus-visible:bg-surface focus-visible:px-3 focus-visible:py-2 focus-visible:font-title focus-visible:text-cta"
        onClick={(e) => { e.preventDefault(); document.getElementById(MAIN_ID)?.focus() }}
      >
        Lewati ke konten
      </a>
      <div className="flex h-full min-h-0 flex-col">
        <div role="banner" className={mobile ? "shrink-0" : "shrink-0 bg-bar"}>{topNav}</div>
        <div className="flex min-h-0 flex-1 basis-0">
          {!mobile && sideNav}
          <div className="flex min-w-0 flex-1 basis-0">
            <div role="main" id={MAIN_ID} tabIndex={mobile ? 0 : -1} className="isolate min-w-0 flex-1 basis-0 overflow-auto bg-bg">{children}</div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function TopNav({ label, mobile, className, style, heading, centerContent, startContent, endContent }: {
  label: string
  mobile: boolean
  className?: string
  style?: CSSProperties
  heading?: ReactNode
  centerContent?: ReactNode
  startContent?: ReactNode
  endContent?: ReactNode
}) {
  if (mobile) {
    return (
      <nav aria-label={label} data-mode="mobile-bar" style={style} className={cn('box-border flex h-14 min-h-14 items-center border-b border-hairline px-4', className)}>
        <div className="flex min-w-0 items-center">{heading}</div>
        <div className="ml-auto flex max-w-full shrink-0 items-center gap-1">{endContent}</div>
      </nav>
    )
  }
  return (
    <nav aria-label={label} style={style} className={cn('box-content flex h-13 flex-wrap items-center border-b border-hairline', className)}>
      <div className="flex h-13 min-w-fit grow basis-0 flex-wrap items-center gap-4">
        <div className="flex items-center">{heading}</div>
        {startContent && <div className="flex flex-wrap items-center gap-1">{startContent}</div>}
      </div>
      {centerContent && <div className="flex basis-min max-w-max items-center justify-center gap-1" style={{ flexGrow: 1000 }}>{centerContent}</div>}
      <div className="flex min-w-fit grow basis-0 flex-wrap items-center justify-end gap-1">{endContent}</div>
    </nav>
  )
}

export function SideNav({ width, collapsible, className, children }: { width: number; collapsible: { isCollapsed: boolean }; className?: string; children: ReactNode }) {
  const { isCollapsed } = collapsible
  return (
    <Collapse.Provider value={{ isCollapsed }}>
      <div className="h-full shrink-0 overflow-auto bg-bar">
        <nav aria-label="Navigasi samping" style={{ width }} className={cn('box-border flex h-full flex-col overflow-hidden border-r border-hairline', className)}>
          <div className={cn('min-h-0 flex-1 basis-0 overflow-x-hidden overflow-y-auto p-2', isCollapsed && 'flex flex-col items-center')}>{children}</div>
        </nav>
      </div>
    </Collapse.Provider>
  )
}

export function SideNavSection({ title, children }: { title: string; children: ReactNode }) {
  const { isCollapsed } = useSideNavCollapse()
  const id = useId()
  return (
    <div role="group" aria-labelledby={id} className={cn('flex flex-col py-1', isCollapsed && 'w-8')}>
      <div className={isCollapsed ? 'sr-only' : 'box-border flex h-7 items-center gap-2 px-2 py-1 select-none'}>
        <span id={id} className="min-w-0 truncate text-hint font-title text-muted">{title}</span>
      </div>
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  )
}

export function SideNavItem({ href, label, icon, selectedIcon, isSelected, endContent, onClick, ...rest }: {
  href: string
  label: string
  icon: ReactNode
  selectedIcon?: ReactNode
  isSelected?: boolean
  endContent?: ReactNode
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
        'box-border flex h-ctl min-h-ctl items-center gap-2 rounded-ctl text-fg no-underline transition-colors duration-fast ease-out hover:bg-fill-tertiary focus-visible:bg-fill-tertiary focus-visible:outline-none',
        isCollapsed ? 'w-8 justify-center' : 'px-2',
        isSelected && 'bg-fill-tertiary font-ctl',
      )}
    >
      <span className={cn('relative flex size-5 shrink-0', isSelected && 'text-cta')}>{isSelected && selectedIcon ? selectedIcon : icon}</span>
      <span className={isCollapsed ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{label}</span>
      {!isCollapsed && endContent && <span className="flex shrink-0 items-center">{endContent}</span>}
    </a>
  )
  return <div className="flex flex-col">{isCollapsed ? <Tooltip content={label}>{link}</Tooltip> : link}</div>
}
