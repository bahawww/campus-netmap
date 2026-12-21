import type { ComponentProps } from 'react'
import { cn } from './cn'
import { FIELD_SKIN } from './formField'

// Padanan shadcn `textarea` (base-nova) dengan token proyek.
export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(FIELD_SKIN, 'min-h-16 w-full items-start bg-surface px-3 py-2 text-body outline-none field-sizing-content placeholder:text-fg-subtle focus-visible:border-interactive focus-visible:shadow-focus disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-fg-disabled aria-invalid:border-status-danger', className)}
      {...props}
    />
  )
}
