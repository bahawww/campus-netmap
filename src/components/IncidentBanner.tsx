// IncidentBanner (redesign 2026-12): hanya tampil bila ada insiden Kritis terbuka. Latar error lembut, kotak ikon merah 32,
// judul + "Mulai X lalu. N perangkat lain ikut terdampak.", tombol Buka insiden. role="alert".
import { Button } from '@astryxdesign/core/Button'
import { AlertOctagon } from '../icons'
import { RouterLink } from './Panel'
import { cx } from '../ui'

export function IncidentBanner({ title, since, impacted, href, more = 0, className }: {
  title: string; since: string; impacted: number; href: string; more?: number; className?: string
}) {
  const tail = impacted > 0 ? ` ${impacted} perangkat lain ikut terdampak.` : ''
  const extra = more > 0 ? ` Ada ${more} insiden kritis lain.` : ''
  return (
    <div role="alert" className={cx('flex flex-wrap items-center gap-3 rounded-card border border-(--color-error)/30 bg-(--color-surface-error) px-4 py-3 text-(--color-fg)', className)}>
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-ctl bg-(--color-error-fill) text-(--color-on-fill)">
        <AlertOctagon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-[1_1_14rem] flex-col">
        <b className="truncate text-body font-title" title={title}>{title}</b>
        <p className="text-caption text-(--color-muted)">Mulai {since} lalu.{tail}{extra}</p>
      </div>
      <Button label="Buka insiden" variant="secondary" size="sm" href={href} as={RouterLink} />
    </div>
  )
}
