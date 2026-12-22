import type { ReactElement, ReactNode } from 'react'
import { Menu as DM } from '@base-ui/react/menu'
import { Check, ChevronDown } from '../icons'
import { buttonClasses, type ButtonVariant, type ControlSize } from './control'
import { cn } from './cn'
import { MENU_CAPTION, MENU_ROW, MENU_SEPARATOR, OFFSET, ORIGIN_MOTION, PANEL, type Alignment } from './Popover'

// Ikon 16 px menyusut bila dibiarkan: className shrink-0 dipasang di tiap pemakaian (ukuran lewat konstanta)
const ICON = 16

export type MenuItem =
  | { type: 'divider' }
  /** Judul grup 12/16 (mis. "Urutkan"), tidak bisa dipilih. */
  | { type: 'label'; label: string }
  | {
    id: string
    label: string
    /** Konten kanan: pintasan (Kbd), jumlah, atau teks 12 abu. */
    endContent?: ReactNode
    icon?: ReactNode
    isDisabled?: boolean
    /** Pilihan aktif: centang di kanan, teks medium. */
    isSelected?: boolean
    /** Aksi bahaya (merah), letakkan paling bawah setelah pemisah. */
    isDanger?: boolean
    onClick?: () => void
    type?: undefined
  }

export interface DropdownMenuProps {
  /** Tombol pemicu. `label` = nama aksesibel; `children` = teks yang tampak bila beda dari label. */
  button: { size: ControlSize; variant: ButtonVariant; label: string; icon?: ReactNode; children?: ReactNode }
  items: MenuItem[]
  hasChevron?: boolean
  alignment?: Alignment
  /** Pemicu sendiri (mis. IconButton atau avatar) menggantikan tombol bawaan; harus meneruskan ref dan props. `button.label` tetap nama menu. */
  trigger?: ReactElement
  /** Kepala panel tak terpilih di atas baris (mis. nama dan peran pengguna), dipisah garis. */
  header?: ReactNode
  /** Lebar panel px; bawaan 240 (popover menu token B). */
  width?: number
}

// Panel menu token B: lebar 240 (minimal selebar pemicu), radius 16, padding 4, bayangan 2, jarak 8 dari pemicu; baris 36 radius 12.
export function DropdownMenu({ button, items, hasChevron, alignment = 'start', trigger, header, width }: DropdownMenuProps) {
  return (
    <DM.Root>
      <DM.Trigger render={
        trigger ?? <button type="button" aria-label={button.label} className={buttonClasses({ size: button.size, variant: button.variant, className: 'group ui-trigger-open' })}>
          {button.icon}
          {typeof (button.children ?? button.label) === 'string'
            ? <span className="min-w-0 truncate py-1 text-left">{button.children ?? button.label}</span>
            : button.children}
          {hasChevron && <ChevronDown aria-hidden="true" size={ICON} className="shrink-0 text-fg-subtle transition-transform duration-base ease-out group-aria-expanded:rotate-180 motion-reduce:transition-none" />}
        </button>
      } />
      <DM.Portal>
        <DM.Positioner align={alignment} sideOffset={OFFSET} collisionPadding={16} className="z-popover">
        <DM.Popup aria-label={button.label} style={width === undefined ? undefined : { width }} className={cn('flex max-h-75 w-60 flex-col overflow-y-auto outline-none ui-origin-menu', PANEL, ORIGIN_MOTION)}>
          {header !== undefined && <><div className="px-3 pt-2 pb-2">{header}</div><DM.Separator className={MENU_SEPARATOR} /></>}
          {items.map((it, i) => {
            if (it.type === 'divider') return <DM.Separator key={`d${i}`} className={MENU_SEPARATOR} />
            if (it.type === 'label') return <DM.Group key={`l${i}`}><DM.GroupLabel className={MENU_CAPTION}>{it.label}</DM.GroupLabel></DM.Group>
            return (
              <DM.Item
                key={it.id}
                disabled={it.isDisabled}
                onClick={() => it.onClick?.()}
                className={cn(MENU_ROW, it.isSelected && 'font-emphasis', it.isDanger && 'text-status-danger')}
              >
                {it.icon && <span aria-hidden="true" className={cn('flex size-4 shrink-0 items-center justify-center', it.isDanger ? 'text-status-danger' : 'text-fg-subtle')}>{it.icon}</span>}
                <span className="min-w-0 flex-1 truncate py-1">{it.label}</span>
                {it.endContent && <span className="flex shrink-0 items-center text-caption text-fg-subtle">{it.endContent}</span>}
                {it.isSelected && <><span className="sr-only">, dipilih</span><Check aria-hidden="true" size={ICON} className="shrink-0 text-fg" /></>}
              </DM.Item>
            )
          })}
        </DM.Popup>
        </DM.Positioner>
      </DM.Portal>
    </DM.Root>
  )
}
