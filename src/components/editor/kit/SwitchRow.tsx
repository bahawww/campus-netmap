import { Switch } from '@astryxdesign/core/Switch'
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../../../styles/app.stylex'
import { t } from '../../../styles/ui'
import { PropRow } from './PropRow'

export interface SwitchRowProps {
  label: string
  value: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  /** huruf pintasan, ditampilkan redup di sebelah sakelar */
  kbd?: string
}

export const SwitchRow = ({ label, value, onChange, disabled, kbd }: SwitchRowProps) => (
  <PropRow label={label}>
    {kbd && <kbd {...stylex.props(s.kbd, t.micro)}>{kbd}</kbd>}
    <Switch label={label} isLabelHidden value={value} onChange={onChange} isDisabled={disabled} size="sm" xstyle={s.sw} />
  </PropRow>
)

const s = stylex.create({
  kbd: { borderRadius: r.chip, borderWidth: 1, borderStyle: 'solid', borderColor: c.border, backgroundColor: c.surface, paddingInline: '0.25rem', fontFamily: 'var(--font-mono)', color: c.muted },
  sw: { minHeight: { default: null, [bp.coarse]: '2.75rem' }, minWidth: { default: null, [bp.coarse]: '2.75rem' } },
})
