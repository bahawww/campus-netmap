import { Switch } from '@astryxdesign/core/Switch'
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
    {kbd && <kbd className="rounded-chip border border-(--color-border) bg-(--color-surface) px-1 font-mono text-micro text-(--color-muted)">{kbd}</kbd>}
    <Switch label={label} isLabelHidden value={value} onChange={onChange} isDisabled={disabled} size="sm" className="pointer-coarse:min-h-11 pointer-coarse:min-w-11" />
  </PropRow>
)
