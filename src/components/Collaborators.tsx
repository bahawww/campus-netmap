import { Marker } from 'react-map-gl/maplibre'
import { usePeers } from '../collab'
import { useMapStore } from '../store'
import { textOn } from '../ui'

// Kursor orang lain yang sedang mengedit gedung + lantai yang sama
export default function Collaborators() {
  const peers = usePeers((s) => s.peers)
  const buildingId = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  return (
    <>
      {peers.filter((p) => p.cursor && p.bid === buildingId && p.level === level).map((p) => (
        <Marker key={p.id} longitude={p.cursor![0]} latitude={p.cursor![1]} anchor="top-left" style={{ pointerEvents: 'none' }}>
          <div className="flex items-start gap-0.5" style={{ color: p.user.color }}>
            <svg width="16" height="16" viewBox="0 0 16 16"><path d="M1 1l5 13 2-5 5-2z" fill="currentColor" stroke="var(--color-background-surface)" strokeWidth="1" /></svg>
            <span className="mt-2.5 rounded-full px-1.5 py-px text-micro font-body whitespace-nowrap shadow-float" style={{ background: p.user.color, color: textOn(p.user.color) }}>{p.user.name}</span>
          </div>
        </Marker>
      ))}
    </>
  )
}
