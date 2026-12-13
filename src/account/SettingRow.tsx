import type { ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { c } from '../styles/app.stylex'
import { fw, t, withClass } from '../styles/ui'

const wide = '@container (width >= 42rem)'
// ':nth-last-child(1)', bukan ':last-child': rule padding-bottom pada :last-child ikut mengubah tumpukan Toast Astryx (bergeser 7px)
const styles = stylex.create({
  root: { containerType: 'inline-size', paddingTop: { default: '1.25rem', ':first-child': 0 }, paddingBottom: { default: '1.25rem', ':nth-last-child(1)': 0 } },
  grid: { display: 'grid', gap: { default: '0.75rem', [wide]: '2rem' }, gridTemplateColumns: { default: null, [wide]: '16rem minmax(0,1fr)' } },
  head: { display: 'flex', flexDirection: 'column', gap: '0.25rem' },
  title: { color: c.fg },
  danger: { color: c.error },
  desc: { color: c.muted },
  body: { minWidth: 0 },
})

// Baris setelan gaya halaman pengaturan: judul + keterangan di kolom label 16rem, kontrol di kanan.
// Kolom dipicu lebar wadah (@container), bukan viewport, jadi tetap rapi di panel detail Akses yang sempit.
export function SettingRow({ title, desc, danger = false, className, xstyle, children }: { title: string; desc?: ReactNode; danger?: boolean; className?: string; xstyle?: stylex.StyleXStyles; children: ReactNode }) {
  return (
    <section {...withClass(className, stylex.props(styles.root, xstyle))}>
      <div {...stylex.props(styles.grid)}>
        <div {...stylex.props(styles.head)}>
          <h3 {...stylex.props(t.body, fw.title, danger ? styles.danger : styles.title)}>{title}</h3>
          {desc && <p {...stylex.props(t.caption, styles.desc)}>{desc}</p>}
        </div>
        <div {...stylex.props(styles.body)}>{children}</div>
      </div>
    </section>
  )
}
