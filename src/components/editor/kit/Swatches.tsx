import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../../../styles/app.stylex'
import { t } from '../../../styles/ui'
import { k } from './base'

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
    <div role="group" aria-label={label} {...stylex.props(s.wrap)}>
      {colors.map((col) => (
        <button key={col} type="button" aria-label={col} aria-pressed={col === value} onClick={() => onChange(col)} {...stylex.props(s.box, k.ring, col === value && s.sel)} style={{ background: col }} />
      ))}
      <label {...stylex.props(s.box, k.ring, s.custom, custom && s.sel)} title="Warna kustom">
        <input type="color" aria-label="Warna kustom" key={custom ? value : 'none'} defaultValue={custom ? value : undefined} onChange={(e) => onChange(e.target.value)} {...stylex.props(s.picker)} />
        <span aria-hidden {...stylex.props(s.plus, t.micro)} style={custom ? { background: value } : undefined}>{custom ? '' : '+'}</span>
      </label>
    </div>
  )
}

const s = stylex.create({
  wrap: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.25rem' },
  box: {
    width: { default: 22, [bp.coarse]: '2.75rem' }, height: { default: 22, [bp.coarse]: '2.75rem' }, flexShrink: 0, cursor: 'pointer', borderRadius: r.chip,
    borderWidth: 1, borderStyle: 'solid', borderColor: 'color-mix(in oklab, var(--color-border-strong) 40%, transparent)',
  },
  sel: { outlineStyle: 'solid', outlineWidth: 2, outlineOffset: 2, outlineColor: c.accent },
  custom: { position: 'relative', overflow: 'hidden', backgroundColor: c.surface },
  picker: { position: 'absolute', inset: 0, width: '100%', height: '100%', cursor: 'pointer', opacity: 0 },
  plus: { display: 'grid', width: '100%', height: '100%', placeItems: 'center', color: c.muted },
})
