import { createContext, useContext, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from '../../icons'
import { cx } from './cx'
import { fieldCls } from './fieldStyles'

export type TableDensity = 'compact' | 'default'
export type SortDir = 'asc' | 'desc' | null

const DensityCtx = createContext<TableDensity>('default')

export function Table({
  caption,
  density = 'default',
  minWidth,
  stickyHeader = false,
  className,
  wrapperClassName,
  children,
}: {
  caption: string
  density?: TableDensity
  minWidth?: string
  stickyHeader?: boolean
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
          stickyHeader && 'max-h-[60vh] overflow-y-auto',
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
    <thead className={cx(sticky && 'sticky top-0 z-1 bg-(--table-head-bg,var(--fw-surface))')}>
      <tr className="border-b border-(--color-border)">{children}</tr>
    </thead>
  )
}

export function TableBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>
}

export function TableRow({
  selected = false,
  className,
  children,
}: {
  selected?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <tr
      className={cx(
        'border-b border-(--color-border) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none last:border-b-0',
        selected ? 'bg-(--color-surface-accent)' : 'hover:bg-(--color-surface-2)/60',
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
            'inline-flex cursor-pointer items-center gap-1 rounded-chip transition-[color,transform] duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none enabled:hover:text-(--color-fg) enabled:active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2',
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
  truncate = false,
  title,
  className,
  children,
}: {
  as?: 'td' | 'th'
  scope?: 'row' | 'col'
  align?: 'left' | 'right'
  numeric?: boolean
  muted?: boolean
  mono?: boolean
  truncate?: boolean
  title?: string
  className?: string
  children: ReactNode
}) {
  const density = useContext(DensityCtx)
  const resolvedAlign = align ?? (numeric ? 'right' : 'left')
  const cls = cx(
    density === 'compact' ? 'py-2' : 'py-2.5',
    'pr-3 last:pr-0',
    numeric && 'tabular-nums',
    resolvedAlign === 'right' ? 'text-right' : 'text-left',
    muted ? 'text-(--color-muted)' : 'text-(--color-fg)',
    mono && 'font-mono text-caption',
    truncate && 'max-w-0 truncate',
    className,
  )
  if (as === 'th') return <th scope={scope} title={title} className={cls}>{children}</th>
  return <td title={title} className={cls}>{children}</td>
}

export interface DataColumn<T> {
  key: string
  header: ReactNode
  align?: 'left' | 'right'
  numeric?: boolean
  muted?: boolean
  mono?: boolean
  truncate?: boolean
  sortable?: boolean
  cell: (row: T) => ReactNode
}

// stickyHeader: latar header mengikuti permukaan induk (kartu plain = surface); kartu outline menimpa lewat [--table-head-bg:var(--fw-bg)].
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
  stickyHeader = false,
  mobileCard,
  empty,
}: {
  caption: string
  columns: readonly DataColumn<T>[]
  rows: readonly T[]
  rowKey: (row: T) => string
  density?: TableDensity
  minWidth?: string
  stickyHeader?: boolean
  sortBy?: string | null
  sortDir?: SortDir
  onSort?: (key: string) => void
  mobileCard?: (row: T) => ReactNode
  empty?: ReactNode
}) {
  if (!rows.length && empty) return <>{empty}</>
  return (
    <>
      <Table caption={caption} density={density} minWidth={minWidth} stickyHeader={stickyHeader} wrapperClassName="max-sm:hidden">
        <TableHead sticky={stickyHeader}>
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
            <TableRow key={rowKey(r)}>
              {columns.map((c) => {
                const content = c.cell(r)
                return (
                  <TableTd
                    key={c.key}
                    align={c.align ?? (c.numeric ? 'right' : 'left')}
                    numeric={c.numeric}
                    muted={c.muted}
                    mono={c.mono}
                    truncate={c.truncate}
                    title={c.truncate && typeof content === 'string' ? content : undefined}
                  >
                    {content}
                  </TableTd>
                )
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {/* < sm: kartu bertumpuk (label: nilai). Sort lewat select karena header tabel tersembunyi. */}
      <div className="hidden flex-col gap-2 max-sm:flex">
        {onSort && columns.some((c) => c.sortable) && (
          <label className="flex items-center gap-2 text-caption text-(--color-muted)">
            <span>Urutkan</span>
            <select
              value={sortBy ?? ''}
              onChange={(e) => onSort(e.target.value)}
              className={cx(fieldCls({ size: 'sm' }), 'flex-1 enabled:cursor-pointer')}
            >
              <option value="" disabled>Pilih kolom</option>
              {columns.filter((c) => c.sortable).map((c) => (
                <option key={c.key} value={c.key}>{typeof c.header === 'string' ? c.header : c.key}</option>
              ))}
            </select>
          </label>
        )}
        <ul aria-label={caption} className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={rowKey(r)} className="rounded-card bg-(--color-bg) p-3">
              {mobileCard ? mobileCard(r) : (
                <dl className="flex flex-col gap-1.5 text-body">
                  {columns.map((c) => (
                    <div key={c.key} className="flex min-w-0 items-baseline justify-between gap-3">
                      <dt className="shrink-0 text-caption text-(--color-muted)">{c.header}</dt>
                      <dd className={cx('min-w-0 text-right break-words', c.mono && 'font-mono text-caption', c.numeric && 'tabular-nums')}>{c.cell(r)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}
