import { Separator as SeparatorPrimitive } from '@base-ui/react/separator'
import { cn, type Cls } from './cn'

// Padanan shadcn `separator`.
export function Separator({ className, orientation = 'horizontal', ...props }: Cls<SeparatorPrimitive.Props>) {
  return <SeparatorPrimitive data-slot="separator" orientation={orientation} className={cn('shrink-0 bg-line data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch', className)} {...props} />
}
