// Tampilan Topologi: hanya pohon (TopologyTree). Dimuat lazy oleh halaman Digital twin.
import type { ReactNode } from 'react'
import type { Data } from '../dataStore'
import TopologyTree from './TopologyTree'

export default function Topology({ data, overlay }: { data: Data; overlay?: ReactNode }) {
  return (
    <div className="absolute inset-0 z-5 box-border flex flex-col bg-bg">
      <TopologyTree data={data} overlay={overlay} />
    </div>
  )
}
