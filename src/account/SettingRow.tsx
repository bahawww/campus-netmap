import type { ReactNode } from 'react'
import { cn } from '../ui/cn'

// Baris setelan gaya halaman pengaturan: judul + keterangan di kolom label 16rem, kontrol di kanan.
// Kolom dipicu lebar wadah (@container), bukan viewport, jadi tetap rapi di panel detail Akses yang sempit.
export function SettingRow({ title, desc, danger = false, className, children }: { title: string; desc?: ReactNode; danger?: boolean; className?: string; children: ReactNode }) {
  return (
    <section className={cn('@container py-5 first:pt-0 last:pb-0', className)}>
      <div className="flex flex-col gap-3 @2xl:flex-row @2xl:gap-8">
        <div className="flex flex-col gap-1 @2xl:w-64 @2xl:shrink-0">
          <h3 className={cn('text-body font-emphasis', danger ? 'text-status-danger' : 'text-fg')}>{title}</h3>
          {desc && <p className="text-caption text-fg-muted">{desc}</p>}
        </div>
        <div className="min-w-0 @2xl:flex-1">{children}</div>
      </div>
    </section>
  )
}
