import type { ReactNode } from 'react'
import { cx } from '../ui'

// Baris setelan gaya halaman pengaturan: judul + keterangan di kiri, kontrol di kanan; menumpuk di layar sempit.
export function SettingRow({ title, desc, danger = false, className, children }: { title: string; desc?: ReactNode; danger?: boolean; className?: string; children: ReactNode }) {
  return (
    <section className={cx('grid gap-3 py-5 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:gap-8', className)}>
      <div className="flex flex-col gap-1">
        <h3 className={cx('text-body font-title', danger ? 'text-(--color-error)' : 'text-(--color-fg)')}>{title}</h3>
        {desc && <p className="text-caption text-(--color-muted)">{desc}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}
