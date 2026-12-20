import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, CircleAlert, CircleHelp } from '../icons'
import { cn } from './cn'

// Pemberitahuan inline token B: isi netral + garis hairline, radius 12, padding 12/16, hanya ikon 16 berwarna status.
// Judul 14/20 medium, deskripsi 13/20. Aksi di kanan; saat sempit turun di bawah teks, sejajar tepi teks (pl-7 = ikon 16 + jarak 12).
export type NoticeStatus = 'warning' | 'error' | 'info' | 'success'
const ICON = { warning: AlertTriangle, error: CircleAlert, info: CircleHelp, success: CheckCircle2 } as const
const TONE: Record<NoticeStatus, string> = { warning: 'text-status-warn', error: 'text-status-danger', info: 'text-interactive', success: 'text-status-ok' }

export function Notice({ status, title, description, action, className }: {
  status: NoticeStatus
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  const Icon = ICON[status]
  return (
    <div role={status === 'error' ? 'alert' : 'status'} className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-panel border border-line bg-surface-hover px-4 py-3', className)}>
      <span aria-hidden="true" className="flex h-5 shrink-0 items-center self-start"><Icon className={cn('size-4 shrink-0', TONE[status])} /></span>
      <div className="flex min-w-0 flex-1 basis-0 flex-col gap-1">
        <p className="text-body font-emphasis text-fg">{title}</p>
        {description && <p className="text-caption text-fg-muted">{description}</p>}
      </div>
      {action && <div className="flex w-full flex-wrap gap-2 pl-7 wide:w-auto wide:pl-0">{action}</div>}
    </div>
  )
}
