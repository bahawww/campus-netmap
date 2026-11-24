import { useMapStore } from '../store'
import type { Floor } from '../types'
import { cx, floating } from '../ui'

// Tombol ganti lantai, lantai tertinggi di atas (pola umum peta indoor)
export default function FloorSwitcher({ floors }: { floors: Floor[] }) {
  const { level, setLevel } = useMapStore()
  return (
    <div className={cx(floating, 'absolute top-1/2 right-3 z-2 flex max-h-[70%] -translate-y-1/2 flex-col gap-0.5 overflow-y-auto p-1')}>
      {[...floors].reverse().map((f) => (
        <button key={f.level} className={cx('size-9 shrink-0 cursor-pointer rounded-lg text-sm font-semibold tabular-nums transition-colors pointer-coarse:size-11', f.level === level ? 'bg-primary-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100')} onClick={() => setLevel(f.level)} title={f.name}>
          {f.level + 1}
        </button>
      ))}
    </div>
  )
}
