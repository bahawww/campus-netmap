// Glif halaman Perangkat: ubin jenis (32/40/56, berwarna status hanya untuk Mati/Peringatan), ikon status garis 16 px,
// dan menu aksi ikon (⋯) untuk baris tabel dan kepala detail.
// Status dibedakan oleh bentuk, bukan hanya warna: Mati = lingkaran silang, Peringatan = segitiga, Terputus = lingkaran
// putus-putus abu (bukan merah), Normal = lingkaran centang, Tanpa data = lingkaran garis miring, Pemeliharaan = kunci.
import { useState, type ReactNode } from 'react'
import { MoreHorizontal, Network, Router, Server, Wifi, Wrench } from '../icons'
import { IconButton, Popover, type ControlSize } from '../ui'
import { MENU_ROW } from '../ui/Popover'
import { cn } from '../ui/cn'
import { TONE_LABEL, TYPE_LABEL, type RowTone } from './devicesModel'

const TYPE_ICON = { router: Router, switch: Network, ap: Wifi, server: Server } as const

const TILE: Record<RowTone, string> = {
  down: 'bg-surface-error text-error',
  warning: 'bg-surface-warning text-warning',
  cut: 'bg-background-muted text-muted',
  maintenance: 'bg-background-muted text-muted',
  unknown: 'bg-background-muted text-muted',
  up: 'bg-background-muted text-muted',
}

const TILE_SIZE = { sm: 'size-8', md: 'size-10', lg: 'size-14' } as const
// Mockup: ubin 32 dan 40 bersudut 8 (rounded-inset), ubin 56 bersudut ubin 12
const TILE_RADIUS = { sm: 'rounded-inset', md: 'rounded-inset', lg: 'rounded-tile' } as const
const TILE_ICON = { sm: 'size-4', md: 'size-5', lg: 'size-6' } as const

export function TypeTile({ type, tone, size = 'sm' }: { type: string; tone: RowTone; size?: 'sm' | 'md' | 'lg' }) {
  const I = TYPE_ICON[type as keyof typeof TYPE_ICON] ?? Server
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center', TILE_RADIUS[size], TILE_SIZE[size], TILE[tone])}>
      <I aria-hidden="true" className={TILE_ICON[size]} />
      <span className="sr-only">{TYPE_LABEL[type] ?? 'Perangkat'}</span>
    </span>
  )
}

const TONE_TEXT: Record<RowTone, string> = {
  down: 'text-error', warning: 'text-warning', cut: 'text-muted', maintenance: 'text-muted', unknown: 'text-muted', up: 'text-success',
}

// Ikon status memakai warna titik (mockup si-ok/si-warn: dot hijau/oranye); Terputus dan Tanpa data abu tersier
const GLYPH_TEXT: Record<RowTone, string> = {
  down: 'text-error', warning: 'text-warning-dot', cut: 'text-text-tertiary', maintenance: 'text-text-tertiary', unknown: 'text-text-tertiary', up: 'text-dot-success',
}

const STROKE = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export function StatusGlyph({ tone, className }: { tone: RowTone; className?: string }) {
  const cls = cn('inline-block size-4 shrink-0', GLYPH_TEXT[tone], className)
  if (tone === 'maintenance') return <Wrench aria-hidden="true" className={cls} />
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" data-shape={tone} className={cls}>
      {tone === 'down' && <><circle cx="8" cy="8" r="6.25" {...STROKE} /><path d="M5.75 5.75l4.5 4.5M10.25 5.75l-4.5 4.5" {...STROKE} /></>}
      {tone === 'warning' && <><path d="M7.13 2.5a1 1 0 0 1 1.74 0l5.5 9.75a1 1 0 0 1-.87 1.5H2.5a1 1 0 0 1-.87-1.5Z" {...STROKE} /><path d="M8 6.25v3M8 11.5v.01" {...STROKE} /></>}
      {tone === 'cut' && <circle cx="8" cy="8" r="6.25" {...STROKE} strokeDasharray="2.4 2.2" />}
      {tone === 'up' && <><circle cx="8" cy="8" r="6.25" {...STROKE} /><path d="M5.5 8.25l1.75 1.75 3.25-3.5" {...STROKE} /></>}
      {tone === 'unknown' && <><circle cx="8" cy="8" r="6.25" {...STROKE} /><path d="M4.25 11.75l7.5-7.5" {...STROKE} /></>}
    </svg>
  )
}

/**
 * Ikon + kata status, kata berwarna status kecuali Terputus dan Tanpa data. `after` = keterangan abu tersier ("· 14 mnt",
 * jarak 8 seperti mockup tabel). `isCompact` = daftar ponsel: jarak ikon 4, kata dan keterangan satu teks berwarna status
 * ("Mati · 14 mnt"). `word` mengganti kata status.
 */
export function StatusWord({ tone, after, word, isCompact, className }: { tone: RowTone; after?: string; word?: string; isCompact?: boolean; className?: string }) {
  const color = tone === 'up' ? 'text-fg' : TONE_TEXT[tone]
  const text = word ?? TONE_LABEL[tone]
  if (isCompact) {
    return (
      <span className={cn('inline-flex min-w-0 items-center gap-1 whitespace-nowrap', className)}>
        <StatusGlyph tone={tone} />
        <span className={cn('truncate tabular-nums slashed-zero', color)}>{after ? `${text} · ${after}` : text}</span>
      </span>
    )
  }
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2 whitespace-nowrap', className)}>
      <StatusGlyph tone={tone} />
      <span className={color}>{text}</span>
      {after && <span className="truncate text-text-tertiary tabular-nums slashed-zero">· {after}</span>}
    </span>
  )
}

export interface ActionItem { id: string; label: string; icon?: ReactNode; isDisabled?: boolean; onSelect: () => void }

/** Tombol ⋯ dengan panel aksi (popover menu 240). Dipakai di baris tabel dan kepala detail perangkat. */
export function ActionMenu({ label, items, size = 'sm', variant = 'ghost', isInTabOrder = true }: { label: string; items: ActionItem[]; size?: ControlSize; variant?: 'ghost' | 'secondary'; isInTabOrder?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover
      label={label}
      isOpen={open}
      onOpenChange={setOpen}
      placement="below"
      alignment="end"
      width={240}
      content={(
        <ul role="menu" aria-label={label} className="flex flex-col">
          {items.map((it) => (
            <li key={it.id} role="none">
              {/* native: baris menu token B (MENU_ROW) di dalam Popover; DropdownMenu src/ui belum punya pemicu ikon saja */}
              <button
                type="button"
                role="menuitem"
                disabled={it.isDisabled}
                onClick={() => { setOpen(false); it.onSelect() }}
                className={cn(MENU_ROW, 'hover:bg-nav-ind focus-visible:bg-nav-ind disabled:cursor-not-allowed disabled:text-disabled')}
              >
                {it.icon && <span aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center text-text-tertiary">{it.icon}</span>}
                <span className="min-w-0 flex-1 truncate text-start">{it.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    >
      <IconButton size={size} variant={variant} label={label} tabIndex={isInTabOrder ? undefined : -1} icon={<MoreHorizontal aria-hidden="true" size={16} />} />
    </Popover>
  )
}
