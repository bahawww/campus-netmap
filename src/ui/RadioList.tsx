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

// Astryx: radiogroup vertikal, jarak 8, tiap butir = tombol radio 24 px di baris pertama + label/deskripsi.
export function RadioList({ label, value, onChange, children, isLabelHidden, isDisabled, htmlName, className }: RadioListProps) {
  const id = useId()
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <FieldLabel id={`${id}-label`} as="span" hidden={isLabelHidden}>{label}</FieldLabel>
      <RadioCtx.Provider value={{ name: htmlName ?? id, value, onChange, isDisabled }}>
        <div role="radiogroup" aria-labelledby={`${id}-label`} className="flex flex-col gap-2">{children}</div>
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
    <div className={cn('relative flex items-start gap-2 coarse:min-h-11', dis && 'opacity-50')}>
      <div className="relative flex h-7 w-6 shrink-0 items-center justify-center">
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
        <span aria-hidden="true" className={cn('flex size-6 items-center justify-center rounded-full border peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cta', on ? 'border-cta bg-cta' : 'border-field-border bg-surface')}>
          {on && <span className="size-2.5 rounded-full bg-on-cta" />}
        </span>
      </div>
      <div className="flex min-w-0 flex-col">
        <span className="text-secondary text-fg coarse:text-coarse"><span id={`${id}-l`}>{label}</span></span>
        {description && <span className="text-hint text-muted coarse:text-secondary"><span id={`${id}-d`}>{description}</span></span>}
      </div>
    </div>
  )
}
