import { useState } from 'react'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { ROLE, ROLES, type Role } from './roles'

// Pilihan peran sebagai radio group (htmlName="role"): terbaca FormData dan form WebMCP seperti <select> sebelumnya.
export function RolePicker({ defaultValue, label }: { defaultValue: Role; label: string }) {
  const [value, setValue] = useState<Role>(defaultValue)
  return (
    <RadioList label={label} value={value} onChange={(v) => setValue(v as Role)} htmlName="role">
      {ROLES.map((r) => (
        <RadioListItem key={r} value={r} label={ROLE[r].label} description={ROLE[r].desc} />
      ))}
    </RadioList>
  )
}
