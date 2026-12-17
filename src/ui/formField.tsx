import type { CSSProperties, ReactNode } from 'react'
import { CircleX } from 'lucide-react' // belum ada di src/icons.ts (bukan milik W3); pindahkan ke sana saat Fase 3
import { cn } from './cn'
import type { ControlSize } from './control'

export type FieldStatus = { type: 'error'; message: string }

// Astryx: label 14/600 (16/24 di layar sentuh), deskripsi 12 (14 di sentuh), blok status menempel di bawah kontrol.
export const LABEL = 'flex items-center gap-1 text-secondary font-title text-fg coarse:text-coarse'
export const HINT = 'text-hint text-muted coarse:text-secondary'

export function FieldLabel({ id, htmlFor, as: Tag = 'label', hidden, required, children }: { id?: string; htmlFor?: string; as?: 'label' | 'span'; hidden?: boolean; required?: boolean; children: ReactNode }) {
  return (
    <Tag id={id} {...(Tag === 'label' ? { htmlFor } : {})} className={cn(LABEL, hidden && 'sr-only')}>
      {children}
      {required && <span className={cn(HINT, 'font-body')}><span aria-hidden="true"> ∙ </span>Wajib</span>}
    </Tag>
  )
}

/** Blok status menempel: menimpa separuh tinggi kontrol supaya sudut pil kontrol tampak di atasnya. */
const ATTACH: Record<ControlSize, string> = { md: '-mt-half-md pt-attach-md coarse:-mt-half-coarse coarse:pt-attach-coarse', sm: '-mt-half-sm pt-attach-sm coarse:-mt-half-coarse coarse:pt-attach-coarse' }

export function FieldStatusBlock({ id, size, children }: { id: string; size: ControlSize; children: ReactNode }) {
  return <div id={id} role="alert" className={cn('relative rounded-b-ctl bg-error-muted px-2 pb-2 text-hint text-on-error-muted coarse:text-secondary', ATTACH[size])}>{children}</div>
}

export function StatusIcon() {
  return <CircleX aria-hidden="true" className="size-5 shrink-0 text-status-down" />
}

/** Rangka Field: label (+ deskripsi) di atas, kontrol + status di bawah. */
export function Field({ size, label, labelId, htmlFor, labelAs, isLabelHidden, isRequired, description, descId, status, errId, width, className, children }: {
  size: ControlSize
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
  className?: string
  children: ReactNode
}) {
  const style: CSSProperties | undefined = width === undefined ? undefined : { width }
  const lab = <FieldLabel id={labelId} htmlFor={htmlFor} as={labelAs} hidden={isLabelHidden} required={isRequired}>{label}</FieldLabel>
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)} style={style}>
      {description && !isLabelHidden
        ? <div className="flex flex-col">{lab}<span id={descId} className={HINT}>{description}</span></div>
        : <>{lab}{description && <span id={descId} className="sr-only">{description}</span>}</>}
      <div className="flex flex-col">
        {children}
        {status && <FieldStatusBlock id={errId} size={size}>{status.message}</FieldStatusBlock>}
      </div>
    </div>
  )
}

/** Kulit kontrol bergaya isian: pil, garis 1 px, tinggi 28/32 (44 di sentuh), isi fokus = bayangan dalam tipis. */
export const FIELD_SKIN = 'relative z-1 flex items-center gap-2 rounded-pill border px-2 text-fg focus-within:shadow-field-focus'
export const fieldBorder = (error: boolean) => (error ? 'border-field-border-error' : 'border-field-border')
