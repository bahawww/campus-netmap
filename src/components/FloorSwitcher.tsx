import { useMapStore } from '../store'
import type { Floor } from '../types'
import { cx, floating } from '../ui'
import { webmcpFormProps, webmcpParamProps } from '../webmcp'

// Tombol ganti lantai, lantai tertinggi di atas (pola umum peta indoor).
// `right` (px): editor desktop menggeser rail ke kiri kolom Properti, satu kolom dengan kontrol kamera; 156 px atas/bawah bebas untuk kontrol & dok.
// `below` (px): tanpa panel Properti kontrol kamera turun di bawah bilah atas, rail mulai di bawahnya.
// `mobileEdit`: editor ponsel, di bawah bilah atas (52 + 12 + jarak) dan menyisakan ruang untuk dok alat di bawah.
export default function FloorSwitcher({ floors, right, below, mobileEdit }: { floors: Floor[]; right?: number; below?: number; mobileEdit?: boolean }) {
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
      style={mobileEdit ? { top: 76, translate: 'none', maxHeight: 'max(calc(100% - 76px - 13rem), 5.75rem)' } : right === undefined ? undefined : below ? { right, top: below, translate: 'none', maxHeight: `max(calc(100% - ${below + 156}px), 5.75rem)` } : { right, maxHeight: 'calc(100% - 312px)' }}
      className={cx(floating, 'absolute top-1/2 right-3 z-6 flex max-h-[70%] -translate-y-1/2 flex-col overflow-hidden max-[700px]:top-39 max-[700px]:max-h-[calc(100%-10.5rem)] max-[700px]:translate-y-0')}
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
      <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto p-1">
      {[...floors].reverse().map((f) => (
        <button
          key={f.level}
          type="button"
          aria-label={`Lantai ${f.level + 1}: ${f.name}`}
          aria-pressed={f.level === level}
          className={cx(
            'size-9 shrink-0 cursor-pointer rounded-ctl text-body font-title tabular-nums transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:size-11',
            f.level === level
              ? 'bg-(--color-accent-fill) text-(--color-on-fill)'
              : 'text-(--color-muted) hover:bg-(--color-surface) hover:text-(--color-fg)',
          )}
          onClick={() => setLevel(f.level)}
          title={f.name}
        >
          {f.level + 1}
        </button>
      ))}
      </div>
    </form>
  )
}
