import { createContext, useContext, useId, type ReactNode } from 'react'
import { cn } from './cn'
import { FieldLabel } from './formField'

type Ctx = { name: string; value: string | undefined; onChange: (v: string) => void; isDisabled?: boolean }
const RadioCtx = createContext<Ctx | null>(null)

export type RadioListProps = {
  label: string
  value: string | undefined
  onChange: (value: string) => void
  children: ReactNode
  isLabelHidden?: boolean
  isDisabled?: boolean
  /** `name` HTML tiap radio (formulir native, mis. RolePicker). Bawaan: id unik. */
  htmlName?: string
  className?: string
}

// Bentuk: radiogroup vertikal, tiap butir baris min 32: lingkaran 16 (tercentang = isian tinta + titik 6 on-ink), label 14, jarak 12.
export function RadioList({ label, value, onChange, children, isLabelHidden, isDisabled, htmlName, className }: RadioListProps) {
  const id = useId()
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <FieldLabel id={`${id}-label`} as="span" hidden={isLabelHidden}>{label}</FieldLabel>
      <RadioCtx.Provider value={{ name: htmlName ?? id, value, onChange, isDisabled }}>
        <div role="radiogroup" aria-labelledby={`${id}-label`} className="flex flex-col">{children}</div>
      </RadioCtx.Provider>
    </div>
  )
}

export function RadioListItem({ value, label, description, isDisabled }: { value: string; label: string; description?: ReactNode; isDisabled?: boolean }) {
  const ctx = useContext(RadioCtx)
  if (!ctx) throw new Error('RadioListItem harus di dalam RadioList')
  const id = useId()
  const dis = isDisabled || ctx.isDisabled
  const on = ctx.value === value
  return (
    <div className={cn('relative flex min-h-8 gap-3 coarse:min-h-11', description ? 'items-start py-1' : 'items-center', dis && 'opacity-40')}>
      <div className="relative flex h-5 w-4 shrink-0 items-center justify-center">
        <input
          id={id}
          type="radio"
          name={ctx.name}
          value={value}
          checked={on}
          disabled={dis}
          aria-labelledby={`${id}-l`}
          aria-describedby={description ? `${id}-d` : undefined}
          onChange={() => ctx.onChange(value)}
          className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
        <span aria-hidden="true" className={cn(
          'flex size-4 items-center justify-center rounded-full border ctl-motion',
          'peer-focus-visible:ring-2 peer-focus-visible:ring-interactive peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-canvas',
          on ? 'border-action bg-action' : 'border-line-input bg-surface peer-hover:peer-enabled:border-fg-subtle',
        )}>
          {on && <span className="size-1.5 rounded-full bg-on-action" />}
        </span>
      </div>
      <div className="flex min-w-0 flex-col">
        <label htmlFor={id} className={cn('text-body font-body text-fg', dis ? 'cursor-not-allowed' : 'cursor-pointer')}><span id={`${id}-l`}>{label}</span></label>
        {description && <span className="text-caption text-fg-muted"><span id={`${id}-d`}>{description}</span></span>}
      </div>
    </div>
  )
}
