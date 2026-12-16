// Tampilan Topologi: hanya pohon (TopologyTree). Dimuat lazy oleh halaman Digital twin.
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import type { Data } from '../dataStore'
import { c } from '../styles/app.stylex'
import TopologyTree from './TopologyTree'

const styles = stylex.create({
  root: { position: 'absolute', inset: 0, zIndex: 5, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', backgroundColor: c.bg },
})

export default function Topology({ data, overlay }: { data: Data; overlay?: ReactNode }) {
  return (
    <div {...stylex.props(styles.root)}>
      <TopologyTree data={data} overlay={overlay} />
    </div>
  )
}
