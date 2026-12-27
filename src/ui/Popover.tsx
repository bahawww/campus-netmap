import type { ReactElement, ReactNode } from 'react'
import { Popover as RP } from '@base-ui/react/popover'
import { cn } from './cn'

export type Placement = 'below' | 'above' | 'start' | 'end'
export type Alignment = 'start' | 'center' | 'end'
export const SIDE = { below: 'bottom', above: 'top', start: 'left', end: 'right' } as const

/** Permukaan melayang bersama (popover, menu, daftar pilihan): padat, garis, radius 16, bayangan 2. Tanpa blur. */
export const SURFACE = 'rounded-card border border-line bg-surface text-fg shadow-popover'
/** Panel menu dan daftar pilihan: SURFACE dengan padding 4 (baris radius 12 = 16 - 4). */
export const PANEL = cn(SURFACE, 'p-1')
/** Animasi masuk/keluar: berhenti bila prefers-reduced-motion (utilitas ui-motion di app/globals.css). */
export const MOTION = 'ui-motion'
/** Animasi menu/popover sadar arah pemicu (ui-origin-motion di app/globals.css). */
export const ORIGIN_MOTION = 'ui-origin-motion'
/** Jarak panel ke pemicu. */
export const OFFSET = 8
/** Baris menu/opsi: tinggi 36 (sentuh 44), radius 12, padding 12, teks 14, sorotan nav-ind, nonaktif teks nonaktif. */
export const MENU_ROW = 'flex h-9 w-full cursor-pointer items-center gap-2 rounded-control px-3 text-body text-fg outline-none select-none transition-colors duration-fast data-highlighted:bg-surface-active data-disabled:cursor-not-allowed data-disabled:text-fg-disabled coarse:h-11 coarse:text-body'
/** Judul grup di panel: disembunyikan secara visual, tetap ada untuk aksesibilitas. */
export const MENU_CAPTION = 'sr-only'
/** Pemisah antar grup di panel. */
export const MENU_SEPARATOR = 'mx-2 my-1 h-px bg-line'

export interface PopoverProps {
  /** Nama aksesibel dialog. */
  label: string
  /** Pemicu: satu elemen yang meneruskan ref dan props (Button, button). */
  children: ReactElement
  content: ReactNode
  placement?: Placement
  alignment?: Alignment
  /** Terkendali bila diberi; tanpa itu terbuka lewat klik pemicu. */
  isOpen?: boolean
  onOpenChange?: (open: boolean) => void
  /** Angka = px, string = lebar CSS. Bawaan 240 (popover menu). Dibatasi lebar layar dikurangi talang 16 px. */
  width?: number | string
  /** Bawaan true: aria-modal. Tidak ada jebakan fokus. */
  isModal?: boolean
  /** Diterima demi kompatibilitas; Base UI tidak memakai tombol tutup tersembunyi. */
  hasCloseButton?: boolean
  /** Bawaan true; false = fokus tidak pindah ke dalam saat dibuka. */
  hasAutoFocus?: boolean
  /** Padding panel: 1 = 4 (bawaan, baris menu radius 12), 0 = isi mengatur sendiri, 3 = 12, 4 = 16 (isi formulir/teks). */
  padding?: keyof typeof POP_PAD
  className?: string
}
const POP_PAD = { 0: 'p-0', 1: 'p-1', 3: 'p-3', 4: 'p-4' } as const

// Panel radius 16, padding 4, bayangan 2, jarak 8 dari pemicu. Isi mengatur padding dalamnya sendiri.
export function Popover({ label, children, content, placement = 'below', alignment = 'start', isOpen, onOpenChange, width = 240, isModal = true, hasAutoFocus = true, padding = 1, className }: PopoverProps) {
  const nativeButton = typeof children.type === 'string' ? children.type === 'button' : true
  return (
    <RP.Root open={isOpen} onOpenChange={(o) => onOpenChange?.(o)}>
      <RP.Trigger render={children} nativeButton={nativeButton} />
      <RP.Portal>
        <RP.Positioner side={SIDE[placement]} align={alignment} sideOffset={OFFSET} collisionPadding={16} className="z-popover">
          <RP.Popup
            aria-label={label}
            aria-modal={isModal}
            initialFocus={hasAutoFocus ? undefined : false}
            style={{ width, maxWidth: 'calc(100vw - 32px)' }}
            className={cn('outline-none ui-origin-popover', SURFACE, POP_PAD[padding], ORIGIN_MOTION, className)}
          >
            {content}
          </RP.Popup>
        </RP.Positioner>
      </RP.Portal>
    </RP.Root>
  )
}
