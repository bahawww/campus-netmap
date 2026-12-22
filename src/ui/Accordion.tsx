import { Accordion as AccordionPrimitive } from '@base-ui/react/accordion'
import { ChevronDown } from '../icons'
import { cn, type Cls } from './cn'
import { FOCUS } from './control'

// Padanan shadcn `accordion` (Base UI) dengan token proyek.
export function Accordion({ className, ...props }: Cls<AccordionPrimitive.Root.Props>) {
  return <AccordionPrimitive.Root data-slot="accordion" className={cn('flex w-full flex-col', className)} {...props} />
}

export function AccordionItem({ className, ...props }: Cls<AccordionPrimitive.Item.Props>) {
  return <AccordionPrimitive.Item data-slot="accordion-item" className={cn('not-last:border-b not-last:border-line', className)} {...props} />
}

export function AccordionTrigger({ className, children, ...props }: Cls<AccordionPrimitive.Trigger.Props>) {
  return (
    <AccordionPrimitive.Header className="flex">
      <AccordionPrimitive.Trigger
        data-slot="accordion-trigger"
        className={cn('group flex flex-1 cursor-pointer items-center justify-between gap-2 rounded-control py-3 text-left text-body font-emphasis text-fg aria-disabled:pointer-events-none aria-disabled:opacity-40', FOCUS, className)}
        {...props}
      >
        {children}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-fg-subtle transition-transform duration-base ease-out group-aria-expanded:rotate-180 motion-reduce:transition-none" />
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  )
}

export function AccordionContent({ className, children, ...props }: Cls<AccordionPrimitive.Panel.Props>) {
  return (
    <AccordionPrimitive.Panel data-slot="accordion-content" className="overflow-hidden text-body text-fg-muted ui-accordion-panel" {...props}>
      <div className={cn('pb-3', className)}>{children}</div>
    </AccordionPrimitive.Panel>
  )
}
