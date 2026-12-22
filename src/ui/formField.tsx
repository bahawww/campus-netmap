import type { CSSProperties, ReactNode } from 'react'
import { CircleAlert } from '../icons'
import { cn } from './cn'

export type FieldStatus = { type: 'error'; message: string }

// Token B (sistem desain 18 Des, forms.html §3): label 13/20 medium, bantuan/error 12/16 di bawah kontrol, jarak 8.
export const LABEL = 'flex items-center gap-1 text-caption font-emphasis text-fg'
export const HINT = 'text-caption text-fg-muted'

// Ukuran isian sm 32 / md 40 / lg 48 (layar sentuh 44). Diindeks string, bukan ControlSize, supaya tetap sah
// sebelum dan sesudah ControlSize mendapat 'lg'. Kunci yang tidak dikenal jatuh ke md.
const H: Record<string, string> = { sm: 'h-8 coarse:h-11', md: 'h-10 coarse:h-11', lg: 'h-12' }
// cn() tidak menggabungkan kelas yang bertabrakan, jadi padding kiri dan kanan dipisah (pl/pr), bukan px + penimpa.
const PL: Record<string, string> = { sm: 'pl-3', md: 'pl-4', lg: 'pl-5' }
/** Padding kiri bila ada ikon depan (padding dikurangi 4). */
const PL_ICON: Record<string, string> = { sm: 'pl-2', md: 'pl-3', lg: 'pl-4' }
const PR: Record<string, string> = { sm: 'pr-3', md: 'pr-4', lg: 'pr-5' }
const TEXT: Record<string, string> = { sm: 'text-caption', md: 'text-body', lg: 'text-body' }
/** aria-describedby isian: bantuan lalu error, yang ada saja. */
export const describedBy = (descId: string | false | undefined, errId: string | false | undefined) => [descId, errId].filter(Boolean).join(' ') || undefined
/** Kunci ukuran yang dikenal (sm/md/lg); selain itu md. */
export const sizeKey = (size?: string) => (size && size in H ? size : 'md')
/** Kelas tinggi, padding, dan teks isian untuk satu ukuran. `pr` menggantikan padding kanan (tombol di ujung kanan). */
export function fieldSize(size: string | undefined, o: { icon?: boolean; pr?: string | false } = {}) {
  const k = sizeKey(size)
  return { h: H[k], pad: cn(o.icon ? PL_ICON[k] : PL[k], o.pr || PR[k]), text: TEXT[k] }
}

export function FieldLabel({ id, htmlFor, as: Tag = 'label', hidden, required, children }: { id?: string; htmlFor?: string; as?: 'label' | 'span'; hidden?: boolean; required?: boolean; children: ReactNode }) {
  return (
    <Tag id={id} {...(Tag === 'label' ? { htmlFor } : {})} className={cn(LABEL, hidden && 'sr-only')}>
      {children}
      {required && <span className="ms-1 font-body text-fg-subtle">(Wajib)</span>}
    </Tag>
  )
}

/** Pesan error di bawah kontrol: 12/16 merah dengan ikon 16, dibacakan sebagai alert. */
export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={id} role="alert" className="flex items-start gap-1 text-caption text-status-danger">
      <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0">{children}</span>
    </div>
  )
}

/** Rangka Field: label di atas, kontrol, lalu bantuan dan error di bawah (keduanya terhubung lewat aria-describedby). */
export function Field({ label, labelId, htmlFor, labelAs, isLabelHidden, isRequired, description, descId, status, errId, width, dataExpanded, className, children }: {
  label: string
  labelId?: string
  htmlFor?: string
  labelAs?: 'label' | 'span'
  isLabelHidden?: boolean
  isRequired?: boolean
  description?: ReactNode
  descId?: string
  status?: FieldStatus
  errId: string
  width?: string | number
  dataExpanded?: boolean
  className?: string
  children: ReactNode
}) {
  const style: CSSProperties | undefined = width === undefined ? undefined : { width }
  return (
    <div data-expanded={dataExpanded ? '' : undefined} className={cn('flex min-w-0 flex-col gap-2', className)} style={style}>
      <FieldLabel id={labelId} htmlFor={htmlFor} as={labelAs} hidden={isLabelHidden} required={isRequired}>{label}</FieldLabel>
      {children}
      {description && <span id={descId} className={cn(HINT, isLabelHidden && 'sr-only')}>{description}</span>}
      {status && <FieldError id={errId}>{status.message}</FieldError>}
    </div>
  )
}

/** Kulit isian: kapsul, garis 1 px. Warna dan fokus dari fieldState() atau SEARCH_STATE. */
export const FIELD_SKIN = 'relative flex min-w-0 items-center gap-2 rounded-pill border text-fg transition-colors motion-reduce:transition-none'

/**
 * Garis, isi, dan fokus menurut keadaan: garis field-border (hover tertiary), fokus = garis aksen + cincin lembut 3 px,
 * error = garis merah (cincin merah 20% saat fokus), nonaktif = isi abu + teks nonaktif.
 * `within`: fokus dibaca dari anak (wadah <input>); tanpa itu dari elemen sendiri (tombol pemicu).
 */
export function fieldState(o: { error?: boolean; disabled?: boolean; within?: boolean }): string {
  if (o.disabled) return 'cursor-not-allowed border-line bg-surface-subtle text-fg-disabled'
  const focus = o.within
    ? (o.error ? 'focus-within:ring-3 focus-within:ring-status-danger/20' : 'focus-within:border-interactive focus-within:shadow-focus')
    : (o.error ? 'focus-visible:ring-3 focus-visible:ring-status-danger/20' : 'focus-visible:border-interactive focus-visible:shadow-focus')
  return cn('bg-surface', o.error ? 'border-status-danger' : 'border-line-input hover:border-fg-subtle', focus)
}
/** Kolom cari: isian abu tanpa garis; garis tampil saat hover; fokus = permukaan + garis aksen + cincin 3 px. */
export const SEARCH_STATE = 'border-transparent bg-surface-subtle hover:border-line-strong focus-within:border-interactive focus-within:bg-surface focus-within:shadow-focus'
/** Elemen <input> di dalam kulit isian. */
export const FIELD_INPUT = 'h-full min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-subtle disabled:cursor-not-allowed disabled:text-fg-disabled coarse:text-body'
/** Tombol hapus 24 di dalam isian. */
export const CLEAR_BTN = 'flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-surface-active text-fg-subtle hover:text-fg'
