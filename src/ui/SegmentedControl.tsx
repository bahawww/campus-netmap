import type { ReactNode } from 'react'
import * as TG from '@radix-ui/react-toggle-group'
import { cn } from './cn'
import { FOCUS, HEIGHT, type ControlSize } from './control'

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
    <TG.Root
      type="single"
      aria-label={label}
      value={value}
      // Radix mengirim '' saat segmen aktif diklik lagi; segmen selalu punya satu pilihan.
      onValueChange={(v) => { if (v) onChange(v) }}
      disabled={isDisabled}
      data-size={size}
      className={cn('items-center gap-0.5 rounded-pill bg-fill-tertiary p-0.5', HEIGHT[size], layout === 'fill' ? 'flex w-full' : 'inline-flex', className)}
    >
      {children}
    </TG.Root>
  )
}

export function SegmentedControlItem({ value, label, icon, isLabelHidden, isDisabled }: {
  value: string
  label: string
  icon?: ReactNode
  isLabelHidden?: boolean
  isDisabled?: boolean
}) {
  return (
    <TG.Item
      value={value}
      disabled={isDisabled}
      aria-label={isLabelHidden ? label : undefined}
      className={cn(
        'inline-flex h-full min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded-pill px-3 text-caption font-title whitespace-nowrap text-muted select-none',
        'transition-colors motion-reduce:transition-none aria-checked:bg-surface aria-checked:text-fg disabled:cursor-not-allowed disabled:opacity-50',
        FOCUS,
      )}
    >
      {icon}
      {!isLabelHidden && <span>{label}</span>}
    </TG.Item>
  )
}
