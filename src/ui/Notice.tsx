import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, CircleAlert, CircleHelp } from '../icons'
import { cn } from './cn'

// Pemberitahuan inline (design-rules §3): isi netral + garis rambut, hanya ikon berwarna status.
// Aksi di kanan; saat sempit turun di bawah teks, sejajar tepi teks (pl-8 = lebar ikon 20 + jarak 12).
export type NoticeStatus = 'warning' | 'error' | 'info' | 'success'
const ICON = { warning: AlertTriangle, error: CircleAlert, info: CircleHelp, success: CheckCircle2 } as const
const TONE: Record<NoticeStatus, string> = { warning: 'text-status-warning', error: 'text-status-down', info: 'text-cta', success: 'text-status-normal' }

export function Notice({ status, title, description, action, className }: {
  status: NoticeStatus
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  const Icon = ICON[status]
  return (
    <div role={status === 'error' ? 'alert' : 'status'} className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-tile border border-hairline bg-fill-tertiary px-4 py-3', className)}>
      <Icon aria-hidden="true" className={cn('mt-px size-5 shrink-0 self-start', TONE[status])} />
      <div className="flex min-w-0 flex-1 basis-0 flex-col gap-0.5">
        <p className="text-body font-title text-fg">{title}</p>
        {description && <p className="text-body text-muted">{description}</p>}
      </div>
      {action && <div className="flex w-full flex-wrap gap-2 pl-8 sm:w-auto sm:pl-0">{action}</div>}
    </div>
  )
}
