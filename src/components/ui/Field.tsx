import { cloneElement, isValidElement, useId, type InputHTMLAttributes, type ReactElement, type Ref, type ReactNode, type SelectHTMLAttributes } from 'react'
import { Search, X } from '../../icons'
import { cx } from './cx'
import { fieldCls, type FieldSize } from './fieldStyles'

export interface FieldControlProps {
  id: string
  'aria-describedby'?: string
  invalid?: boolean
}

export function Field({
  label,
  hint,
  error,
  required,
  htmlFor,
  className,
  children,
}: {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  required?: boolean
  htmlFor?: string
  className?: string
  children: ReactNode | ((props: FieldControlProps) => ReactNode)
}) {
  const auto = useId()
  const controlId = htmlFor ?? auto
  const errId = error ? `${controlId}-err` : undefined
  const hintId = !error && hint ? `${controlId}-hint` : undefined
  const describedBy = errId ?? hintId
  const invalid = !!error

  let content: ReactNode
  if (typeof children === 'function') {
    content = children({ id: controlId, 'aria-describedby': describedBy, invalid })
  } else if (isValidElement(children)) {
    const el = children as ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>
    const mergedDescribedBy = [el.props['aria-describedby'], describedBy].filter(Boolean).join(' ') || undefined
    content = cloneElement(el, {
      id: el.props.id ?? controlId,
      'aria-describedby': mergedDescribedBy,
      ...(invalid ? { 'aria-invalid': true } : {}),
    })
  } else {
    content = children
  }

  return (
    <div className={cx('flex min-w-0 flex-col gap-1', className)}>
      <label htmlFor={controlId} className="text-caption font-title text-(--color-muted)">
        {label}
        {required && <span aria-hidden="true" className="ml-0.5 text-(--color-error)">*</span>}
      </label>
      {content}
      {error ? (
        <p id={errId} role="alert" className="text-caption font-title text-(--color-error)">{error}</p>
      ) : hint ? (
        <p id={hintId} className="text-caption text-(--color-muted)">{hint}</p>
      ) : null}
    </div>
  )
}

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  ref?: Ref<HTMLInputElement>
  size?: FieldSize
  invalid?: boolean
}

export function Input({ size = 'md', invalid = false, className, ...rest }: InputProps) {
  return <input aria-invalid={invalid || undefined} className={cx(fieldCls({ size, invalid }), className)} {...rest} />
}

export interface SearchInputProps extends Omit<InputProps, 'type'> {
  onClear?: () => void
}

export function SearchInput({ size = 'md', invalid = false, value, onClear, className, ...rest }: SearchInputProps) {
  const hasVal = typeof value === 'string' ? value.length > 0 : false
  return (
    <div className={cx('relative flex min-w-0 items-center', className)}>
      <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 size-3.5 text-(--color-subtle)" />
      <input
        type="search"
        value={value}
        aria-invalid={invalid || undefined}
        className={cx(fieldCls({ size, invalid }), 'pl-8', hasVal && onClear && 'pr-8')}
        {...rest}
      />
      {hasVal && onClear && (
        <button
          type="button"
          aria-label="Bersihkan pencarian"
          onClick={onClear}
          className="absolute right-1.5 inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-(--color-muted) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface) hover:text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      )}
    </div>
  )
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  size?: FieldSize
  invalid?: boolean
}

export function Select({ size = 'md', invalid = false, className, ...rest }: SelectProps) {
  return <select aria-invalid={invalid || undefined} className={cx(fieldCls({ size, invalid }), 'cursor-pointer', className)} {...rest} />
}

export function Checkbox({
  label,
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode }) {
  return (
    <label className={cx('inline-flex cursor-pointer items-center gap-2 text-caption text-(--color-fg)', className)}>
      <input type="checkbox" className="size-4 shrink-0 cursor-pointer rounded-chip accent-(--color-accent) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2" {...rest} />
      {label}
    </label>
  )
}
