import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from '../icons'
import { cn } from './cn'
import { FOCUS } from './control'
import { Icon } from './Icon'

// Table (props yang dipakai app): data, idKey, columns, density, emptyState, plugins.sort.
// <table> tata letak tetap (table-fixed) dengan <colgroup>: kolom pixel() lebar tetap, proportional() berbagi sisa lebar menurut bobot,
// kolom tanpa width = proportional(1). Tanpa sticky header, zebra, atau sorot baris.

export type TableColumnWidth =
  | { type: 'pixel'; value: number }
  | { type: 'proportional'; value: number; minWidth?: number }
export const pixel = (value: number): TableColumnWidth => ({ type: 'pixel', value })
// minWidth bawaan = 120 px per bobot (proportional(2) selebar >= 240); kolom tanpa width tidak punya minimum
export const proportional = (value: number, opts?: { minWidth?: number }): TableColumnWidth => ({ type: 'proportional', value, minWidth: opts?.minWidth ?? 120 * value })

export interface TableColumn<T> {
  key: string
  header: ReactNode
  width?: TableColumnWidth
  align?: 'start' | 'end'
  /** Header jadi tombol urut (butuh plugins.sort). */
  sortable?: boolean
  /** Kunci urut; bawaan = key. */
  sortKey?: string
  renderCell: (row: T, index: number) => ReactNode
}

export type SortDirection = 'ascending' | 'descending'
export interface SortState<K extends string = string> { sortKey: K; direction: SortDirection }
export interface TableSortPlugin<T, K extends string = string> {
  sort: SortState<K>[]
  onSortChange: (next: SortState<K>[]) => void
  /** true: klik ketiga pada kolom yang sama mengosongkan urutan. */
  allowUnsortedState?: boolean
  /** Penanda tipe baris, tidak dipakai saat jalan. */
  readonly _row?: T
}
/** Induk yang mengurutkan datanya; plugin hanya menggambar indikator dan melapor klik header. */
export function useTableSortable<T, K extends string = string>(o: TableSortPlugin<T, K>): TableSortPlugin<T, K> {
  return o
}

function nextSort<K extends string>(p: TableSortPlugin<unknown, K>, key: K): SortState<K>[] {
  const cur = p.sort.find((s) => s.sortKey === key)
  if (!cur) return [{ sortKey: key, direction: 'ascending' }]
  if (cur.direction === 'ascending') return [{ sortKey: key, direction: 'descending' }]
  return p.allowUnsortedState ? [] : [{ sortKey: key, direction: 'ascending' }]
}

/** Lebar tiap kolom (px) untuk lebar tabel `total`: pixel tetap, proportional berbagi sisanya menurut bobot dan tidak lebih sempit dari minWidth. */
export function columnWidths(widths: TableColumnWidth[], total: number): number[] {
  const out = widths.map((w) => (w.type === 'pixel' ? w.value : 0))
  let left = total - out.reduce((n, w) => n + w, 0)
  let open = widths.flatMap((w, i) => (w.type === 'proportional' ? [i] : []))
  for (;;) {
    const share = open.reduce((n, i) => n + (widths[i] as { value: number }).value, 0)
    const small = open.find((i) => {
      const w = widths[i] as { value: number; minWidth?: number }
      return w.minWidth != null && (left * w.value) / share < w.minWidth
    })
    if (small == null) {
      for (const i of open) out[i] = (left * (widths[i] as { value: number }).value) / share
      return out
    }
    out[small] = (widths[small] as { minWidth: number }).minWidth
    left -= out[small]
    open = open.filter((i) => i !== small)
    if (!open.length) return out
  }
}

// Token B (layout.html §tabel): kepala 40 (12/16 medium tersier), baris 52 (13/20), padding 16, kolom pertama 24, terakhir 16.
// Ringkas untuk panel: kepala 32, baris 40, padding 8. Tinggi pada sel tabel = tinggi minimum baris.
const DENSITY = {
  default: { head: 'h-10 px-4 py-2', cell: 'h-13 px-4 py-2', edge: 'first:pl-6 last:pr-4' },
  compact: { head: 'h-8 px-2 py-1', cell: 'h-10 px-2 py-1', edge: 'first:pl-4 last:pr-4' },
} as const

export function Table<T, K extends string = string>({ data, idKey, columns, density = 'default', emptyState, plugins, className }: {
  data: readonly T[]
  idKey: (keyof T & string) | ((row: T) => string | number)
  columns: TableColumn<T>[]
  density?: keyof typeof DENSITY
  emptyState?: ReactNode
  plugins?: { sort?: TableSortPlugin<T, K> }
  className?: string
}) {
  const sort = plugins?.sort
  const wrap = useRef<HTMLDivElement>(null)
  const [wrapW, setWrapW] = useState(0)
  // Tepi yang masih bisa digulir (px pudar 32): pudar di tepi itu saja. null = muat tanpa gulir.
  const [fade, setFade] = useState<{ start: number; end: number } | null>(null)
  const measure = () => {
    const el = wrap.current
    if (!el) return
    setWrapW(el.clientWidth)
    const over = el.scrollWidth > el.clientWidth + 1
    const next = over ? { start: el.scrollLeft > 0 ? 32 : 0, end: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 ? 32 : 0 } : null
    setFade((f) => (f?.start === next?.start && f?.end === next?.end ? f : next))
  }
  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => ro.disconnect()
  }, [])
  const widths: TableColumnWidth[] = columns.map((c) => c.width ?? { type: 'proportional', value: 1 })
  const fixed = widths.reduce((n, w) => n + (w.type === 'pixel' ? w.value : 0), 0)
  const share = widths.reduce((n, w) => n + (w.type === 'proportional' ? w.value : 0), 0)
  const minTotal = widths.reduce((n, w) => n + (w.type === 'pixel' ? w.value : (w.minWidth ?? 0)), 0)
  // Belum terukur (SSR, happy-dom): calc() persen; dipakai browser yang mau menerimanya, selebihnya lebar sama
  const px = wrapW > 0 ? columnWidths(widths, Math.max(wrapW, minTotal)) : null
  const rowKey = (r: T): string | number => (typeof idKey === 'function' ? idKey(r) : (r[idKey] as string | number))
  const { head, cell, edge } = DENSITY[density]
  return (
    <div
      ref={wrap}
      onScroll={measure}
      tabIndex={fade ? 0 : undefined}
      className={cn('overflow-x-auto overflow-y-clip', className)}
      style={fade ? { maskImage: `linear-gradient(to right, transparent 0px, black ${fade.start}px, black calc(100% - ${fade.end}px), transparent 100%)` } : undefined}
    >
      <table className="w-full table-fixed border-collapse text-caption text-fg tabular-nums slashed-zero" style={minTotal > 0 ? { minWidth: minTotal } : undefined}>
        <colgroup>
          {widths.map((w, i) => (
            <col key={columns[i]!.key} style={{ width: px ? px[i] : w.type === 'pixel' ? w.value : `calc((100% - ${fixed}px) * ${w.value / share})` }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {columns.map((c) => {
              const key = (c.sortKey ?? c.key) as K
              const active = c.sortable && sort ? sort.sort.find((s) => s.sortKey === key) : undefined
              const end = c.align === 'end'
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? active.direction : undefined}
                  className={cn('overflow-hidden border-b border-line align-middle text-caption font-emphasis wrap-anywhere', active ? 'text-fg' : 'text-fg-subtle', head, edge, end ? 'text-end' : 'text-start')}
                >
                  {c.sortable && sort ? (
                    <button type="button" onClick={() => sort.onSortChange(nextSort(sort as TableSortPlugin<unknown, K>, key))} className={cn('group flex w-full cursor-pointer items-center gap-1 rounded-inset bg-transparent p-0 transition-colors duration-fast hover:text-fg active:text-fg', end && 'justify-end text-end', FOCUS)}>
                      <span className="truncate">{c.header}</span>
                      <span className={cn('flex shrink-0 items-center transition-opacity duration-fast', active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
                        <Icon icon={active ? (active.direction === 'ascending' ? ArrowUp : ArrowDown) : ArrowUpDown} size="xsm" color={active ? 'primary' : 'secondary'} />
                      </span>
                    </button>
                  ) : c.header}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {data.length === 0 && emptyState ? (
            <tr><td colSpan={columns.length} className="p-0">{emptyState}</td></tr>
          ) : data.map((row, ri) => (
            <tr key={rowKey(row)} className="transition-colors duration-fast hover:bg-surface-subtle">
              {columns.map((c) => (
                <td key={c.key} className={cn('overflow-hidden align-middle wrap-anywhere', cell, edge, ri < data.length - 1 && 'border-b border-line', c.align === 'end' ? 'text-end' : 'text-start')}>
                  {c.renderCell(row, ri)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
