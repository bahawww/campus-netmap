import { createContext, useContext, type ReactNode } from 'react'
import * as TG from '@radix-ui/react-toggle-group'
import { cn } from './cn'
import { FOCUS, HEIGHT, type ControlSize } from './control'

type Ctx = { size: ControlSize; fill: boolean }
const SegCtx = createContext<Ctx>({ size: 'sm', fill: false })

// Item = tinggi akar - 4 (padding 2 + 2); 44 px sentuh: akar 44, item 40.
const ITEM: Record<ControlSize, string> = { md: 'h-7 coarse:h-10 px-3 text-secondary max-lg:coarse:text-touch', sm: 'h-6 coarse:h-10 px-2 text-hint max-lg:coarse:text-secondary' }

export function SegmentedControl({ label, size, value, onChange, layout = 'hug', isDisabled, className, children }: {
  /** aria-label grup. */
  label: string
  size: ControlSize
  value: string
  onChange: (value: string) => void
  layout?: 'hug' | 'fill'
  isDisabled?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <SegCtx.Provider value={{ size, fill: layout === 'fill' }}>
      <TG.Root
        type="single"
        aria-label={label}
        value={value}
        // Radix mengirim '' saat segmen aktif diklik lagi; segmen selalu punya satu pilihan.
        onValueChange={(v) => { if (v) onChange(v) }}
        disabled={isDisabled}
        data-size={size}
        className={cn('items-center gap-0.5 rounded-pill bg-fill-ctl p-0.5', HEIGHT[size], layout === 'fill' ? 'flex w-full' : 'inline-flex', isDisabled && 'opacity-50', className)}
      >
        {children}
      </TG.Root>
    </SegCtx.Provider>
  )
}

export function SegmentedControlItem({ value, label, icon, isLabelHidden, isDisabled, ...aria }: {
  value: string
  label: string
  icon?: ReactNode
  isLabelHidden?: boolean
  isDisabled?: boolean
  'aria-label'?: string
}) {
  const { size, fill } = useContext(SegCtx)
  return (
    <TG.Item
      value={value}
      disabled={isDisabled}
      aria-label={aria['aria-label'] ?? (isLabelHidden ? label : undefined)}
      className={cn(
        'inline-flex min-w-0 cursor-pointer items-center justify-center gap-1 rounded-pill font-ctl whitespace-nowrap text-seg-fg select-none',
        'ctl-motion aria-checked:bg-seg-thumb aria-checked:font-title aria-checked:text-fg disabled:cursor-default disabled:text-disabled aria-checked:disabled:text-disabled',
        ITEM[size],
        fill && 'grow',
        FOCUS,
      )}
    >
      {icon && <span className={cn('inline-flex shrink-0 items-center justify-center', size === 'sm' ? 'size-3.5' : 'size-4')}>{icon}</span>}
      {!isLabelHidden && <span className="truncate">{label}</span>}
    </TG.Item>
  )
}
