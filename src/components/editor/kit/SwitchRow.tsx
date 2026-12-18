import { Kbd, Switch } from '../../../ui'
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
    {kbd && <Kbd keys={kbd} />}
    <Switch label={label} isLabelHidden value={value} onChange={onChange} isDisabled={disabled} size="sm" />
  </PropRow>
)
