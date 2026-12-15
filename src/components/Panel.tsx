// Panel Astryx untuk Ringkasan dan Pemantauan: judul, subjudul, meta kecil, dan footer dalam satu bentuk.
// Juga status berupa titik + teks (bukan pill merah berulang) dan tautan router yang tetap memakai gaya Button.
import { forwardRef, useId, type AnchorHTMLAttributes, type ReactNode } from 'react'
import { Card } from '@astryxdesign/core/Card'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { onLinkClick } from '../router'
import * as stylex from '@stylexjs/stylex'
import { c } from '../styles/app.stylex'
import { t, fw, withClass } from '../styles/ui'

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
    <span {...stylex.props(s.status)}>
      <StatusDot variant={DOT[tone]} label={label} />
      <span aria-hidden="true" {...stylex.props(t.caption, s.muted)}>{label}</span>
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
  xstyle,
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
  xstyle?: stylex.StyleXStyles
  children: ReactNode
  id?: string
  as?: 'div' | 'section'
  container?: boolean
}) {
  const titleId = useId()
  return (
    <As id={id} aria-labelledby={As === 'section' ? titleId : undefined} {...withClass(className, stylex.props(container && s.container, s.root, xstyle))}>
      <Card padding={4} xstyle={s.fill}>
        <div {...stylex.props(s.stack)}>
          <div {...stylex.props(s.head)}>
            <div {...stylex.props(s.titles)}>
              <h2 id={titleId} {...stylex.props(t.title, fw.title, s.fg)}>{title}</h2>
              {subtitle && (
                <p {...stylex.props(s.clamp2, t.caption, s.muted)} title={typeof subtitle === 'string' ? subtitle : undefined}>{subtitle}</p>
              )}
            </div>
            {meta && <div {...stylex.props(s.meta)}>{meta}</div>}
          </div>
          {children}
          {footer && <div {...withClass('nm-panel-foot', stylex.props(s.footer))}>{footer}</div>}
        </div>
      </Card>
    </As>
  )
}

const s = stylex.create({
  status: { display: 'inline-flex', minWidth: 0, flexShrink: 0, alignItems: 'center', gap: '0.375rem' },
  container: { containerType: 'inline-size' },
  root: { display: 'flex', minWidth: 0, flexDirection: 'column' },
  // Kartu mengisi tinggi baris grid (bayangan + radius di pembungkus); footer menempel ke dasar kartu
  fill: { display: 'flex', flexDirection: 'column', flexGrow: 1 },
  stack: { display: 'flex', flexDirection: 'column', flexGrow: 1, gap: '0.75rem' },
  head: {
    display: 'flex',
    flexDirection: { default: 'column', '@container (width >= 28rem)': 'row' },
    alignItems: { default: null, '@container (width >= 28rem)': 'flex-start' },
    justifyContent: { default: null, '@container (width >= 28rem)': 'space-between' },
    gap: { default: '0.5rem', '@container (width >= 28rem)': '0.75rem' },
  },
  titles: { display: 'flex', minWidth: 0, flexDirection: 'column' },
  fg: { color: c.fg },
  muted: { color: c.muted },
  clamp2: { WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', display: '-webkit-box', overflow: 'hidden' },
  meta: { display: 'flex', flexShrink: 0, flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' },
  footer: { marginTop: 'auto', display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: '0.75rem', rowGap: '0.25rem', paddingTop: '0.75rem', borderTopWidth: 'var(--rule-w)', borderTopStyle: 'solid', borderTopColor: 'var(--rule-color)' },
})
