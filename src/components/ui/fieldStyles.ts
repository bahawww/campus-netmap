import { cx } from '../../cx'

export type FieldSize = 'sm' | 'md'

const BASE =
  'min-w-0 w-full rounded-ctl border bg-(--color-bg) text-(--color-fg) placeholder:text-(--color-subtle) transition-[background-color,border-color,color] duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:border-(--color-border) disabled:bg-(--color-surface) disabled:text-(--color-subtle) disabled:opacity-70 pointer-coarse:min-h-11'

const SIZE: Record<FieldSize, string> = {
  sm: 'h-7 px-2.5 text-caption',
  md: 'h-8 px-3 text-body',
}

export function fieldCls({ size = 'md', invalid = false }: { size?: FieldSize; invalid?: boolean } = {}) {
  return cx(
    BASE,
    invalid
      ? 'border-(--color-error) bg-(--color-surface-error)/30 enabled:hover:border-(--color-error) focus-visible:border-(--color-error) focus-visible:outline-(--color-error)'
      : 'border-(--color-border-strong) enabled:hover:border-(--color-fg)/70 focus-visible:border-(--color-accent) focus-visible:outline-(--color-accent) aria-invalid:border-(--color-error) aria-invalid:bg-(--color-surface-error)/30 aria-invalid:focus-visible:outline-(--color-error)',
    SIZE[size],
  )
}
