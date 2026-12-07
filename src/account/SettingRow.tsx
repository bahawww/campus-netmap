import type { ReactNode } from 'react'
import { cx } from '../ui'

// Baris setelan gaya halaman pengaturan: judul + keterangan di kolom label 16rem, kontrol di kanan.
// Kolom dipicu lebar wadah (@container), bukan viewport, jadi tetap rapi di panel detail Akses yang sempit.
export function SettingRow({ title, desc, danger = false, className, children }: { title: string; desc?: ReactNode; danger?: boolean; className?: string; children: ReactNode }) {
  return (
    <section className={cx('@container py-5 first:pt-0 last:pb-0', className)}>
      <div className="grid gap-3 @2xl:grid-cols-[16rem_minmax(0,1fr)] @2xl:gap-8">
        <div className="flex flex-col gap-1">
          <h3 className={cx('text-body font-title', danger ? 'text-(--color-error)' : 'text-(--color-fg)')}>{title}</h3>
          {desc && <p className="text-caption text-(--color-muted)">{desc}</p>}
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </section>
  )
}
