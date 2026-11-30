import { createContext, useContext, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { cx } from './cx'

export type TableDensity = 'compact' | 'default'
export type SortDir = 'asc' | 'desc' | null

const DensityCtx = createContext<TableDensity>('default')

export function Table({
  caption,
  density = 'default',
  minWidth,
  className,
  wrapperClassName,
  children,
}: {
  caption: string
  density?: TableDensity
  minWidth?: string
  className?: string
  wrapperClassName?: string
  children: ReactNode
}) {
  return (
    <DensityCtx.Provider value={density}>
      <div
        role="region"
        aria-label={caption}
        tabIndex={0}
        className={cx(
          'scroll-fade-x focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 print:overflow-visible',
          wrapperClassName,
        )}
      >
        <table className={cx('w-full border-collapse text-body', minWidth, className)}>
          {children}
        </table>
      </div>
    </DensityCtx.Provider>
  )
}

export function TableHead({ sticky = false, children }: { sticky?: boolean; children: ReactNode }) {
  return (
    <thead className={cx(sticky && 'sticky top-0 z-1 bg-(--color-bg)')}>
      <tr className="border-b border-(--color-border)">{children}</tr>
    </thead>
  )
}

export function TableBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>
}

export function TableRow({
  selected = false,
  tone,
  className,
  children,
}: {
  selected?: boolean
  tone?: 'warning' | 'error'
  className?: string
  children: ReactNode
}) {
  return (
    <tr
      className={cx(
        'border-b border-(--color-border) last:border-b-0',
        selected
          ? 'bg-(--color-surface-accent)'
          : tone === 'error'
            ? 'bg-(--color-surface-error)'
            : tone === 'warning'
              ? 'bg-(--color-surface-warning)'
              : 'hover:bg-(--color-surface-2)/60',
        className,
      )}
    >
      {children}
    </tr>
  )
}

export function TableTh({
  align = 'left',
  sort,
  onSort,
  className,
  children,
}: {
  align?: 'left' | 'right'
  sort?: SortDir
  onSort?: () => void
  className?: string
  children: ReactNode
}) {
  const ariaSort = sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : onSort ? 'none' : undefined
  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      className={cx(
        'py-2 pr-3 text-caption font-body text-(--color-muted) last:pr-0',
        align === 'right' ? 'text-right' : 'text-left',
        className,
      )}
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className={cx(
            'inline-flex cursor-pointer items-center gap-1 rounded-chip hover:text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2',
            align === 'right' && 'flex-row-reverse',
          )}
        >
          <span>{children}</span>
          {sort === 'asc' ? <ArrowUp aria-hidden="true" className="size-3 text-(--color-fg)" />
            : sort === 'desc' ? <ArrowDown aria-hidden="true" className="size-3 text-(--color-fg)" />
              : <ArrowUpDown aria-hidden="true" className="size-3 opacity-50" />}
        </button>
      ) : children}
    </th>
  )
}

export function TableTd({
  as = 'td',
  scope,
  align,
  numeric = false,
  muted = false,
  mono = false,
  className,
  children,
}: {
  as?: 'td' | 'th'
  scope?: 'row' | 'col'
  align?: 'left' | 'right'
  numeric?: boolean
  muted?: boolean
  mono?: boolean
  className?: string
  children: ReactNode
}) {
  const density = useContext(DensityCtx)
  const resolvedAlign = align ?? (numeric ? 'right' : 'left')
  const cls = cx(
    density === 'compact' ? 'py-2' : 'py-2.5',
    'pr-3 last:pr-0',
    numeric && 'font-mono tabular-nums',
    resolvedAlign === 'right' ? 'text-right' : 'text-left',
    muted ? 'text-(--color-muted)' : 'text-(--color-fg)',
    mono && 'font-mono text-caption',
    className,
  )
  if (as === 'th') return <th scope={scope} className={cls}>{children}</th>
  return <td className={cls}>{children}</td>
}

export interface DataColumn<T> {
  key: string
  header: ReactNode
  align?: 'left' | 'right'
  numeric?: boolean
  muted?: boolean
  mono?: boolean
  sortable?: boolean
  cell: (row: T) => ReactNode
}

// DataTable: tabel dengan sort, densitas, dan mode kartu opsional di < md (PLAN.md §4).
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  density = 'default',
  minWidth,
  sortBy,
  sortDir,
  onSort,
  rowTone,
  mobileCard,
  empty,
}: {
  caption: string
  columns: readonly DataColumn<T>[]
  rows: readonly T[]
  rowKey: (row: T) => string
  density?: TableDensity
  minWidth?: string
  sortBy?: string | null
  sortDir?: SortDir
  onSort?: (key: string) => void
  rowTone?: (row: T) => 'warning' | 'error' | undefined
  mobileCard?: (row: T) => ReactNode
  empty?: ReactNode
}) {
  if (!rows.length && empty) return <>{empty}</>
  return (
    <>
      <Table caption={caption} density={density} minWidth={minWidth} wrapperClassName={mobileCard ? 'max-md:hidden' : undefined}>
        <TableHead>
          {columns.map((c) => (
            <TableTh
              key={c.key}
              align={c.align ?? (c.numeric ? 'right' : 'left')}
              sort={c.sortable && sortBy === c.key ? (sortDir ?? null) : null}
              onSort={c.sortable && onSort ? () => onSort(c.key) : undefined}
            >
              {c.header}
            </TableTh>
          ))}
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={rowKey(r)} tone={rowTone?.(r)}>
              {columns.map((c) => (
                <TableTd
                  key={c.key}
                  align={c.align ?? (c.numeric ? 'right' : 'left')}
                  numeric={c.numeric}
                  muted={c.muted}
                  mono={c.mono}
                >
                  {c.cell(r)}
                </TableTd>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {mobileCard && (
        <ul aria-label={caption} className="hidden flex-col gap-2 max-md:flex">
          {rows.map((r) => (
            <li key={rowKey(r)} className="rounded-card border border-(--color-border) bg-(--color-bg) p-3">
              {mobileCard(r)}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
