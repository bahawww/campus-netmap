import { useMapStore } from '../store'
import type { Floor } from '../types'

// Tombol ganti lantai, lantai tertinggi di atas (pola umum peta indoor)
export default function FloorSwitcher({ floors }: { floors: Floor[] }) {
  const { level, setLevel } = useMapStore()
  return (
    <div className="floors">
      {[...floors].reverse().map((f) => (
        <button key={f.level} className={f.level === level ? 'active' : ''} onClick={() => setLevel(f.level)} title={f.name}>
          {f.level + 1}
        </button>
      ))}
    </div>
  )
}
