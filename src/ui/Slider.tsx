import { Slider as SliderPrimitive } from '@base-ui/react/slider'
import { cn, type Cls } from './cn'

// Padanan shadcn `slider` (Base UI) dengan token proyek.
export function Slider({ className, defaultValue, value, min = 0, max = 100, ...props }: Cls<SliderPrimitive.Root.Props>) {
  const thumbs = Array.isArray(value) ? value.length : Array.isArray(defaultValue) ? defaultValue.length : 1
  return (
    <SliderPrimitive.Root data-slot="slider" className={cn('data-horizontal:w-full data-vertical:h-full', className)} defaultValue={defaultValue} value={value} min={min} max={max} thumbAlignment="edge" {...props}>
      <SliderPrimitive.Control className="relative flex w-full touch-none items-center select-none data-disabled:opacity-40 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col">
        <SliderPrimitive.Track data-slot="slider-track" className="relative grow overflow-hidden rounded-pill bg-surface-subtle select-none data-horizontal:h-1 data-horizontal:w-full data-vertical:h-full data-vertical:w-1">
          <SliderPrimitive.Indicator data-slot="slider-range" className="bg-action select-none data-horizontal:h-full data-vertical:w-full" />
        </SliderPrimitive.Track>
        {Array.from({ length: thumbs }, (_, i) => (
          <SliderPrimitive.Thumb key={i} data-slot="slider-thumb" className="relative block size-4 shrink-0 rounded-pill border border-line-strong bg-surface select-none after:absolute after:-inset-2 focus-visible:ring-2 focus-visible:ring-interactive focus-visible:outline-hidden data-disabled:pointer-events-none" />
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}
