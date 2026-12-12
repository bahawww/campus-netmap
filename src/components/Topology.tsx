// Tampilan Topologi: hanya pohon (TopologyTree). Dimuat lazy oleh halaman Digital twin.
import type { Data } from '../dataStore'
import TopologyTree from './TopologyTree'

export default function Topology({ data }: { data: Data }) {
  return (
    <div className="absolute inset-0 z-5 box-border flex flex-col bg-(--color-bg)">
      <TopologyTree data={data} />
    </div>
  )
}
