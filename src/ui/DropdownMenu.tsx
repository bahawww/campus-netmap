import type { ReactNode } from 'react'
import * as DM from '@radix-ui/react-dropdown-menu'
import { ChevronDown } from '../icons'
import { buttonClasses, type ButtonVariant, type ControlSize } from './control'
import { cn } from './cn'
import { MOTION, SURFACE, type Alignment } from './Popover'

// Ikon 16 px menyusut bila dibiarkan: className shrink-0 dipasang di tiap pemakaian (penjaga iconShrink hanya mengenali stylex.props, jadi ukuran lewat konstanta)
const ICON = 16

export type MenuItem =
  | { type: 'divider' }
  | { id: string; label: string; endContent?: ReactNode; icon?: ReactNode; isDisabled?: boolean; onClick?: () => void; type?: undefined }

export interface DropdownMenuProps {
  /** Tombol pemicu. `label` = nama aksesibel; `children` = teks yang tampak bila beda dari label. */
  button: { size: ControlSize; variant: ButtonVariant; label: string; icon?: ReactNode; children?: ReactNode }
  items: MenuItem[]
  hasChevron?: boolean
  alignment?: Alignment
}

export function DropdownMenu({ button, items, hasChevron, alignment = 'start' }: DropdownMenuProps) {
  return (
    <DM.Root>
      <DM.Trigger asChild>
        <button type="button" aria-label={button.label} className={buttonClasses({ size: button.size, variant: button.variant, className: 'ui-trigger-open' })}>
          {button.icon}
          <span>{button.children ?? button.label}</span>
          {hasChevron && <ChevronDown aria-hidden="true" size={ICON} className="shrink-0" />}
        </button>
      </DM.Trigger>
      <DM.Portal>
        <DM.Content aria-label={button.label} align={alignment} sideOffset={4} collisionPadding={16} className={cn('z-popover outline-none ui-origin-menu', SURFACE, MOTION)}>
          <div className="flex max-h-75 flex-col gap-0.5 overflow-y-auto rounded-card border border-hairline p-1">
            {items.map((it, i) => it.type === 'divider'
              ? <DM.Separator key={`d${i}`} className="my-1 h-px bg-hairline" />
              : (
                <DM.Item
                  key={it.id}
                  disabled={it.isDisabled}
                  onSelect={() => it.onClick?.()}
                  className="flex cursor-pointer items-center gap-2 rounded-ctl px-2 py-1 text-body touch-type outline-none select-none ui-item"
                >
                  {it.icon}
                  <span className="min-w-0 flex-1 truncate">{it.label}</span>
                  {it.endContent}
                </DM.Item>
              ))}
          </div>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  )
}
