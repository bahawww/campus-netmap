import { cx } from '../../../ui'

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
  const box = 'size-[22px] shrink-0 cursor-pointer rounded-chip border border-(--color-border-strong)/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) pointer-coarse:size-11'
  const sel = 'outline-2 outline-offset-2 outline-(--color-accent)'
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {colors.map((c) => (
        <button key={c} type="button" aria-label={c} aria-pressed={c === value} onClick={() => onChange(c)} className={cx(box, c === value && sel)} style={{ background: c }} />
      ))}
      <label className={cx(box, 'relative overflow-hidden bg-(--color-surface)', custom && sel)} title="Warna kustom">
        <input type="color" aria-label="Warna kustom" key={custom ? value : 'none'} defaultValue={custom ? value : undefined} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
        <span aria-hidden className="grid size-full place-items-center text-micro text-(--color-muted)" style={custom ? { background: value } : undefined}>{custom ? '' : '+'}</span>
      </label>
    </div>
  )
}
