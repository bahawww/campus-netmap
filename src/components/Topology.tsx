// Tampilan Topologi: hanya pohon (TopologyTree). Dimuat lazy oleh halaman Digital twin.
import * as stylex from '@stylexjs/stylex'
import type { Data } from '../dataStore'
import { c } from '../styles/app.stylex'
import TopologyTree from './TopologyTree'

const styles = stylex.create({
  root: { position: 'absolute', inset: 0, zIndex: 5, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', backgroundColor: c.bg },
})

export default function Topology({ data }: { data: Data }) {
  return (
    <div {...stylex.props(styles.root)}>
      <TopologyTree data={data} />
    </div>
  )
}
