// Panel Astryx untuk Ringkasan dan Pemantauan: judul, subjudul, meta kecil, dan footer dalam satu bentuk.
// Juga status berupa titik + teks (bukan pill merah berulang) dan tautan router yang tetap memakai gaya Button.
import { forwardRef, useId, type AnchorHTMLAttributes, type ReactNode } from 'react'
import { Card } from '@astryxdesign/core/Card'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { onLinkClick } from '../router'
import { cx } from '../ui'

export type Tone = 'up' | 'warning' | 'down' | 'unknown' | 'neutral'
const DOT: Record<Tone, 'success' | 'warning' | 'error' | 'neutral'> = {
  up: 'success',
  warning: 'warning',
  down: 'error',
  unknown: 'neutral',
  neutral: 'neutral',
}

// Titik status + teks; warna hanya di titik, teks tetap netral agar baris tidak berteriak
export function StatusText({ tone, label }: { tone: Tone; label: string }) {
  return (
    <span className="inline-flex min-w-0 shrink-0 items-center gap-1.5">
      <StatusDot variant={DOT[tone]} label={label} />
      <Text as="span" type="supporting" color="secondary">{label}</Text>
    </span>
  )
}

// Tautan internal lewat router; dipakai sebagai Button `as` supaya gaya dan klik SPA sama-sama jalan
export const RouterLink = forwardRef<HTMLAnchorElement, AnchorHTMLAttributes<HTMLAnchorElement>>(function RouterLink(props, ref) {
  return <a ref={ref} {...props} onClick={(e) => { props.onClick?.(e); onLinkClick(e) }} />
})

// Anatomi panel (PLAN D3): kepala [judul+subjudul | meta], meta turun ke bawah judul bila panel < 28rem (@container);
// subjudul maksimal dua baris; footer berupa strip bergaris rambut dengan tautan rata kiri. Tombol ghost pertama di footer
// ditarik sebesar padding-nya (12px, ukuran sm) supaya teksnya segaris dengan tepi isi panel.
// as="section": landmark berlabel judul panel. id: jangkar (#ekspor). container={false}: panel bukan wadah @container,
// jadi kueri @ di dalamnya mengukur wadah halaman (mis. tabel Laporan yang ambangnya selebar detail, bukan isi kartu).
export function Panel({
  title,
  subtitle,
  meta,
  footer,
  className,
  children,
  id,
  as: As = 'div',
  container = true,
}: {
  title: string
  subtitle?: ReactNode
  meta?: ReactNode
  footer?: ReactNode
  className?: string
  children: ReactNode
  id?: string
  as?: 'div' | 'section'
  container?: boolean
}) {
  const titleId = useId()
  return (
    <As id={id} aria-labelledby={As === 'section' ? titleId : undefined} className={cx(container && '@container', 'flex min-w-0 flex-col', className)}>
      <Card padding={4}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 @md:flex-row @md:items-start @md:justify-between @md:gap-3">
            <div className="flex min-w-0 flex-col">
              <h2 id={titleId} className="text-title font-title text-(--color-fg)">{title}</h2>
              {subtitle && (
                <p className="line-clamp-2 text-caption text-(--color-muted)" title={typeof subtitle === 'string' ? subtitle : undefined}>{subtitle}</p>
              )}
            </div>
            {meta && <div className="flex shrink-0 flex-wrap items-center gap-2">{meta}</div>}
          </div>
          {children}
          {footer && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rule-t pt-3 [&>[data-variant=ghost][data-size=sm]:first-child]:-ms-3">{footer}</div>}
        </div>
      </Card>
    </As>
  )
}
