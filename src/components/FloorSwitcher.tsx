import { useMapStore } from '../store'
import type { Floor } from '../types'
import { cx, floating } from '../ui'
import { webmcpFormProps, webmcpParamProps } from '../webmcp'

// Tombol ganti lantai, lantai tertinggi di atas (pola umum peta indoor)
export default function FloorSwitcher({ floors }: { floors: Floor[] }) {
  const level = useMapStore((s) => s.level)
  const setLevel = useMapStore((s) => s.setLevel)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        const val = Number(fd.get('level'))
        if (Number.isFinite(val)) setLevel(val)
      }}
      {...webmcpFormProps({
        name: 'switch_floor',
        description: 'Switch the active building floor level on the indoor campus map.',
        autoSubmit: true,
      })}
      className={cx(floating, 'absolute top-1/2 right-3 z-2 flex max-h-[70%] -translate-y-1/2 flex-col gap-0.5 overflow-y-auto p-1')}
    >
      <select
        name="level"
        value={level}
        onChange={(e) => setLevel(Number(e.target.value))}
        aria-label="Pilih lantai"
        className="sr-only"
        {...webmcpParamProps('Zero-based floor level index (0 = floor 1, 1 = floor 2, etc.).')}
      >
        {floors.map((f) => (
          <option key={f.level} value={f.level}>
            {f.level + 1} - {f.name}
          </option>
        ))}
      </select>
      {[...floors].reverse().map((f) => (
        <button
          key={f.level}
          type="button"
          aria-label={`Lantai ${f.level + 1}: ${f.name}`}
          aria-pressed={f.level === level}
          className={cx(
            'size-9 shrink-0 cursor-pointer rounded-lg text-sm font-semibold tabular-nums transition-colors pointer-coarse:size-11',
            f.level === level ? 'bg-primary-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100',
          )}
          onClick={() => setLevel(f.level)}
          title={f.name}
        >
          {f.level + 1}
        </button>
      ))}
    </form>
  )
}
