// Navbar bawah ponsel (di bawah lg), redesign 2026-12: Ringkasan, Peta, Alarm, Perangkat, Lainnya.
// Lainnya membuka sheet modal berisi halaman lain (Anomali AI, Pemantauan, Laporan SLA, Akses, Akun saya), Tema, dan Keluar.
// Di desktop navbar disembunyikan; sidebar tetap jadi navigasi.
import { useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { BottomSheet } from '@astryxdesign/core/BottomSheet'
import { Activity, Check, FileText, Gauge, LayoutGrid, LogOut, Map as MapIcon, MoreHorizontal, Server, TriangleAlert, UserRound, Users, type Icon } from '../icons'
import { isOpen, useAlarms, type Alarm } from '../alarms'
import { cachedRole, useMe } from '../collab'
import { onLinkClick, useRoute } from '../router'
import { severities } from '../severity'
import { useTheme, type ThemeMode } from '../theme'
import { cx } from '../ui'

export const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`))

const ITEMS: { href: string; label: string; icon: Icon }[] = [
  { href: '/', label: 'Ringkasan', icon: LayoutGrid },
  { href: '/digital-twin', label: 'Peta', icon: MapIcon },
  { href: '/alarm', label: 'Alarm', icon: TriangleAlert },
  { href: '/perangkat', label: 'Perangkat', icon: Server },
]

// Halaman di sheet Lainnya; Akses hanya untuk admin
export const MORE_ITEMS: { href: string; label: string; icon: Icon; admin?: boolean }[] = [
  { href: '/anomali', label: 'Anomali AI', icon: Activity },
  { href: '/pemantauan', label: 'Pemantauan', icon: Gauge },
  { href: '/laporan', label: 'Laporan SLA', icon: FileText },
  { href: '/akses', label: 'Akses', icon: Users, admin: true },
  { href: '/akun', label: 'Akun saya', icon: UserRound },
]
export const isMoreActive = (path: string) => MORE_ITEMS.some((i) => isActive(path, i.href))

/** Jumlah alarm terbuka berkeparahan Kritis: satu-satunya angka di navbar ponsel (pola badge Apple HIG). */
export function criticalOpen(active: readonly Alarm[]): number {
  const sev = severities(active)
  return active.filter((a) => isOpen(a) && sev.get(a.id) === 'krit').length
}

const THEME_ORDER: ThemeMode[] = ['system', 'light', 'dark']
const THEME_NAME: Record<ThemeMode, string> = { system: 'Sistem', light: 'Terang', dark: 'Gelap' }

const itemCls = (active: boolean) => cx(
  'group relative flex flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-micro font-title transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) select-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-(--color-accent)',
  active ? 'text-(--color-accent-text)' : 'text-(--color-muted) active:text-(--color-fg)',
)
const pillCls = (active: boolean) => cx('grid h-7.5 w-14 place-items-center rounded-full transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) [@media(max-height:500px)]:h-6', active && 'bg-(--color-surface-accent)')

export function BottomNav() {
  const path = useRoute((s) => s.path)
  const krit = useAlarms((s) => criticalOpen(s.active))
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false) // sheet dipasang saat pertama dibuka
  const moreRef = useRef<HTMLButtonElement>(null)
  const moreActive = isMoreActive(path)
  return (
    <nav aria-label="Navigasi utama ponsel" className="relative z-7 flex-none border-t border-(--color-border) bg-(--color-card) pb-[env(safe-area-inset-bottom)] lg:hidden">
      {/* Layar pendek (ponsel miring): ringkas tanpa label, sama dengan predikat max-height:500px editor */}
      <ul className="grid h-15 grid-cols-5 [@media(max-height:500px)]:h-11">
        {ITEMS.map(({ href, label, icon: Ic }) => {
          const active = isActive(path, href)
          const n = href === '/alarm' ? krit : 0
          return (
            <li key={href} className="flex">
              <a
                href={href}
                onClick={(e) => onLinkClick(e)}
                aria-current={active ? 'page' : undefined}
                aria-label={n > 0 ? `${label}, ${n} kritis` : undefined}
                className={itemCls(active)}
              >
                <span className={pillCls(active)}><Ic aria-hidden="true" className="size-5.5 [@media(max-height:500px)]:size-5" /></span>
                <span className="[@media(max-height:500px)]:sr-only">{label}</span>
                {n > 0 && (
                  <span aria-hidden="true" className="absolute top-1 left-[calc(50%+8px)] min-w-4 rounded-full bg-(--color-error-fill) px-1 text-center text-micro leading-4 text-(--color-on-fill) tabular-nums">{n > 99 ? '99+' : n}</span>
                )}
              </a>
            </li>
          )
        })}
        <li className="flex">
          <button
            ref={moreRef}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-current={moreActive ? 'page' : undefined}
            onClick={() => { setMounted(true); setOpen(true) }}
            className={itemCls(moreActive)}
          >
            <span className={pillCls(moreActive)}><MoreHorizontal aria-hidden="true" className="size-5.5 [@media(max-height:500px)]:size-5" /></span>
            <span className="[@media(max-height:500px)]:sr-only">Lainnya</span>
          </button>
        </li>
      </ul>
      {mounted && (
        <BottomSheet label="Lainnya" isOpen={open} onOpenChange={setOpen} finalFocusRef={moreRef} padding={0}>
          <MoreSheet path={path} onClose={() => setOpen(false)} />
        </BottomSheet>
      )}
    </nav>
  )
}

const rowCls = 'flex h-13 w-full items-center gap-3 px-5 text-body-lg transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) active:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--color-accent)'

export function MoreSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const role = useMe((s) => s.role) ?? cachedRole()
  const mode = useTheme((s) => s.mode)
  const setMode = useTheme((s) => s.setMode)
  const go = (e: ReactMouseEvent<HTMLAnchorElement>) => { onLinkClick(e); onClose() }
  return (
    <div className="pb-[calc(env(safe-area-inset-bottom)+8px)]">
      <p className="px-5 pt-1 pb-2 font-title text-title text-(--color-fg)">Lainnya</p>
      <ul>
        {MORE_ITEMS.filter((i) => !i.admin || role === 'admin').map(({ href, label, icon: Ic }) => {
          const active = isActive(path, href)
          return (
            <li key={href}>
              <a href={href} onClick={go} aria-current={active ? 'page' : undefined} className={cx(rowCls, active ? 'font-title text-(--color-accent-text)' : 'text-(--color-fg)')}>
                <Ic aria-hidden="true" className="size-5 shrink-0 text-(--color-muted)" />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {active && <Check aria-hidden="true" className="size-4 shrink-0" />}
              </a>
            </li>
          )
        })}
      </ul>
      <div className="mx-5 my-1 h-px bg-(--color-border)" />
      <div className="flex h-13 items-center gap-3 px-5">
        <span className="flex-1 text-body-lg text-(--color-fg)">Tema</span>
        <div role="group" aria-label="Tema" className="inline-flex rounded-ctl border border-(--color-border) bg-(--color-surface) p-0.5">
          {THEME_ORDER.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={cx('h-9 cursor-pointer rounded-inset px-3 text-caption font-title focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--color-accent)', mode === m ? 'bg-(--color-card) text-(--color-fg)' : 'text-(--color-muted)')}
            >
              {THEME_NAME[m]}
            </button>
          ))}
        </div>
      </div>
      <a href="/logout" className={cx(rowCls, 'text-(--color-error)')}>
        <LogOut aria-hidden="true" className="size-5 shrink-0" />
        <span>Keluar</span>
      </a>
    </div>
  )
}
