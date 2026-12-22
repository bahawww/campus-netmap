import { ScrollArea as ScrollAreaPrimitive } from '@base-ui/react/scroll-area'
import { cn, type Cls } from './cn'

// Padanan shadcn `scroll-area` (Base UI) dengan token proyek.
export function ScrollArea({ className, children, ...props }: Cls<ScrollAreaPrimitive.Root.Props>) {
  return (
    <ScrollAreaPrimitive.Root data-slot="scroll-area" className={cn('relative', className)} {...props}>
      <ScrollAreaPrimitive.Viewport data-slot="scroll-area-viewport" className="size-full outline-none focus-visible:ring-2 focus-visible:ring-interactive">{children}</ScrollAreaPrimitive.Viewport>
      <ScrollBar />
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}

export function ScrollBar({ className, orientation = 'vertical', ...props }: Cls<ScrollAreaPrimitive.Scrollbar.Props>) {
  return (
    <ScrollAreaPrimitive.Scrollbar data-slot="scroll-area-scrollbar" orientation={orientation} className={cn('flex touch-none p-1 select-none data-horizontal:h-3 data-horizontal:flex-col data-vertical:w-3', className)} {...props}>
      <ScrollAreaPrimitive.Thumb data-slot="scroll-area-thumb" className="relative flex-1 rounded-pill bg-line-strong" />
    </ScrollAreaPrimitive.Scrollbar>
  )
}
