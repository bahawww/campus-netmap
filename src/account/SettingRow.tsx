import type { ReactNode } from 'react'
import { cn } from '../ui/cn'

// 'nth-last-1:', bukan 'last:': pb-0 pada :last-child dulu ikut menggeser tumpukan Toast (7px); pilihan ini tetap dipertahankan.
// Baris setelan gaya halaman pengaturan: judul + keterangan di kolom label 16rem (w-64), kontrol di kanan.
// Kolom dipicu lebar wadah (@container, @2xl = 42rem), bukan viewport, jadi tetap rapi di panel detail Akses yang sempit.
export function SettingRow({ title, desc, danger = false, className, children }: { title: string; desc?: ReactNode; danger?: boolean; className?: string; children: ReactNode }) {
  return (
    <section className={cn('@container py-5 first:pt-0 nth-last-1:pb-0', className)}>
      <div className="flex flex-col gap-3 @2xl:flex-row @2xl:gap-8">
        <div className="flex flex-col gap-1 @2xl:w-64 @2xl:shrink-0">
          <h3 className={cn('text-body font-title', danger ? 'text-status-down' : 'text-fg')}>{title}</h3>
          {desc && <p className="text-caption text-muted">{desc}</p>}
        </div>
        <div className="min-w-0 @2xl:grow">{children}</div>
      </div>
    </section>
  )
}
