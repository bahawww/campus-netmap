// Tampilan Topologi: hanya pohon (TopologyTree). Dimuat lazy oleh halaman Digital twin.
import type { ReactNode } from 'react'
import type { Data } from '../dataStore'
import TopologyTree from './TopologyTree'

export default function Topology({ data, overlay, panelWidth, panelHidden, onClosePanel, onOpenPanel }: { data: Data; overlay?: ReactNode; panelWidth?: number; panelHidden?: boolean; onClosePanel?: () => void; onOpenPanel?: () => void }) {
  return (
    <div className="absolute inset-0 z-5 box-border flex flex-col bg-canvas">
      <TopologyTree data={data} overlay={overlay} panelWidth={panelWidth} panelHidden={panelHidden} onClosePanel={onClosePanel} onOpenPanel={onOpenPanel} />
    </div>
  )
}
