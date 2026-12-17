import type { ReactElement, ReactNode } from 'react'
import * as RP from '@radix-ui/react-popover'
import { cn } from './cn'

export type Placement = 'below' | 'above' | 'start' | 'end'
export type Alignment = 'start' | 'center' | 'end'
export const SIDE = { below: 'bottom', above: 'top', start: 'left', end: 'right' } as const

/** Kelas permukaan melayang bersama (popover, menu, palet): padat, garis rambut, bayangan modal. Tanpa blur (design-rules). */
export const SURFACE = 'rounded-card border border-hairline bg-surface text-fg shadow-modal'
/** Animasi masuk/keluar: berhenti bila prefers-reduced-motion (utilitas ui-in/ui-out di app/globals.css). */
export const MOTION = 'ui-motion'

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
  /** Angka = px, string = lebar CSS. Dibatasi lebar layar dikurangi talang 16 px. */
  width?: number | string
  /** Bawaan true: aria-modal. Tidak ada jebakan fokus (sama dengan Astryx). */
  isModal?: boolean
  /** Diterima demi kompatibilitas; Radix tidak memakai tombol tutup tersembunyi. */
  hasCloseButton?: boolean
  /** Bawaan true; false = fokus tidak pindah ke dalam saat dibuka. */
  hasAutoFocus?: boolean
  className?: string
}

export function Popover({ label, children, content, placement = 'below', alignment = 'start', isOpen, onOpenChange, width, isModal = true, hasAutoFocus = true, className }: PopoverProps) {
  return (
    <RP.Root open={isOpen} onOpenChange={onOpenChange}>
      <RP.Trigger asChild>{children}</RP.Trigger>
      <RP.Portal>
        <RP.Content
          aria-label={label}
          aria-modal={isModal}
          side={SIDE[placement]}
          align={alignment}
          sideOffset={4}
          collisionPadding={16}
          onOpenAutoFocus={hasAutoFocus ? undefined : (e) => e.preventDefault()}
          style={{ width, maxWidth: 'calc(100vw - 32px)' }}
          className={cn('z-popover p-3 outline-none ui-origin-popover', SURFACE, MOTION, className)}
        >
          {content}
        </RP.Content>
      </RP.Portal>
    </RP.Root>
  )
}
