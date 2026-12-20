import { cn } from '../../../ui/cn'

const BOX = 'h-5.5 w-5.5 coarse:h-11 coarse:w-11 shrink-0 cursor-pointer rounded-badge border border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive'
const SEL = 'outline-2 outline-offset-2 outline-interactive'

export interface SwatchesProps {
  label: string
  /** daftar warna hex */
  colors: readonly string[]
  /** warna terpilih (hex), atau undefined */
  value?: string
  onChange: (hex: string) => void
}

// Terpilih = outline aksen 2 px offset 2; kotak terakhir "kustom" (color picker native)
export function Swatches({ label, colors, value, onChange }: SwatchesProps) {
  const custom = !!value && !colors.includes(value)
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1">
      {colors.map((col) => (
        <button key={col} type="button" aria-label={col} aria-pressed={col === value} onClick={() => onChange(col)} className={cn(BOX, col === value && SEL)} style={{ background: col }} />
      ))}
      <label className={cn(BOX, 'relative overflow-hidden bg-surface', custom && SEL)} title="Warna kustom">
        <input type="color" aria-label="Warna kustom" key={custom ? value : 'none'} defaultValue={custom ? value : undefined} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 w-full h-full cursor-pointer opacity-0" />
        <span aria-hidden className="grid w-full h-full place-items-center text-fg-muted text-caption" style={custom ? { background: value } : undefined}>{custom ? '' : '+'}</span>
      </label>
    </div>
  )
}
