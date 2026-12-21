import { useRef, type ReactNode } from 'react'
import * as RD from '@radix-ui/react-dialog'
import { cn } from './cn'

export interface DialogProps {
  label: string
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  /** Angka = px. Dibatasi lebar layar dikurangi talang 16 px. */
  width?: number
  /** Angka = px. Bawaan: tinggi layar dikurangi talang 16 px atas-bawah. */
  maxHeight?: number
  /** top = 15vh dari atas (palet); center = di tengah. */
  position?: 'top' | 'center'
  /** Ganti kelas animasi konten dialog (bawaan ui-motion). */
  motionClassName?: string
  children: ReactNode
  className?: string
}

export const SCRIM = 'fixed inset-0 z-modal ui-scrim ui-scrim-motion'

/**
 * Fokus kembali ke elemen yang aktif saat dialog dibuka. Radix hanya mengembalikan fokus ke RD.Trigger,
 * dan dialog di sini dibuka tanpa Trigger (state dari pemanggil), jadi tanpa ini fokus jatuh ke body.
 */
export function useReturnFocus() {
  const prev = useRef<HTMLElement | null>(null)
  return {
    onOpenAutoFocus: () => { prev.current = document.activeElement instanceof HTMLElement ? document.activeElement : null },
    onCloseAutoFocus: (e: Event) => {
      const el = prev.current
      prev.current = null
      if (el?.isConnected) { e.preventDefault(); el.focus() }
    },
  }
}

// Dialog modal token B: lebar 480, kartu radius 16 bergaris hairline, bayangan 3, di atas scrim (tanpa kaca/blur).
// Jebakan fokus, Esc, klik di luar, dan fokus kembali ke pemicu dari Radix.
export function Dialog({ label, isOpen, onOpenChange, width = 480, maxHeight, position = 'center', motionClassName = 'ui-motion', children, className }: DialogProps) {
  const focus = useReturnFocus()
  return (
    <RD.Root open={isOpen} onOpenChange={onOpenChange}>
      <RD.Portal>
        <RD.Overlay className={SCRIM} />
        <RD.Content
          {...focus}
          aria-label={label}
          aria-describedby={undefined}
          style={{ width, maxWidth: 'calc(100dvw - 32px)', maxHeight: maxHeight ?? 'calc(100dvh - 32px)', ...(position === 'top' ? { top: '15vh' } : { top: 0, bottom: 0 }) }}
          className={cn('fixed inset-x-0 z-modal mx-auto flex h-fit flex-col overflow-hidden outline-none', motionClassName, position === 'center' && 'my-auto', 'rounded-card border border-line bg-surface text-fg shadow-modal', className)}
        >
          <RD.Title className="sr-only">{label}</RD.Title>
          {children}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  )
}
