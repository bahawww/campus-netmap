import { cx } from './cx'

export type FieldSize = 'sm' | 'md'

const BASE =
  'min-w-0 w-full rounded-full border bg-(--color-bg) text-(--color-fg) placeholder:text-(--color-subtle) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 disabled:bg-(--color-surface) disabled:text-(--color-subtle) pointer-coarse:min-h-11'

const SIZE: Record<FieldSize, string> = {
  sm: 'h-7 px-3 text-caption',
  md: 'h-8 px-4 text-body',
}

export function fieldCls({ size = 'md', invalid = false }: { size?: FieldSize; invalid?: boolean } = {}) {
  return cx(BASE, invalid ? 'border-(--color-error)' : 'border-(--color-border-strong)', SIZE[size])
}
