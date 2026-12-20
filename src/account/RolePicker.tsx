import { useId, useState } from 'react'
import { cn } from '../ui/cn'
import { usePhone } from '../shell/phone'
import { ROLE, ROLES, type Role } from './roles'
import { ownPerms, ROLE_STEP } from './rolePerms'

// Pilihan peran sebagai kartu radio (Tambah pengguna, Ubah peran). Radio asli name="role": terbaca FormData dan form WebMCP.
// Tak terkontrol (defaultValue) atau terkontrol (value + onChange) untuk dialog dampak ganti peran.
// Hi-fi 18 Des: wadah radius 16 garis emphasized, baris terpilih isi nav; desktop = deskripsi + jumlah izin di kanan,
// ponsel = ringkas "+ ..." tanpa kolom kanan.
export function RolePicker({ defaultValue = 'viewer', value, onChange, label }: { defaultValue?: Role; value?: Role; onChange?: (r: Role) => void; label: string }) {
  const id = useId()
  const phone = usePhone()
  const [own, setOwn] = useState<Role>(defaultValue)
  const cur = value ?? own
  const pick = (r: Role) => { setOwn(r); onChange?.(r) }
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col overflow-hidden rounded-card border border-line-strong">
      {ROLES.map((r, i) => {
        const on = cur === r
        return (
          <label key={r} className={cn('flex cursor-pointer items-start gap-3 px-4 py-3', i > 0 && 'rule-t', on && 'bg-surface-active')}>
            <span className="relative flex h-5 w-4 shrink-0 items-center justify-center">
              <input
                type="radio"
                name="role"
                value={r}
                checked={on}
                onChange={() => pick(r)}
                aria-labelledby={`${id}-${r}`}
                aria-describedby={`${id}-${r}-d`}
                className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0"
              />
              <span aria-hidden="true" className={cn('flex size-4 items-center justify-center rounded-full border peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-interactive', on ? 'border-action bg-action' : 'border-line-strong bg-surface')}>
                {on && <span className="size-1.5 rounded-full bg-on-action" />}
              </span>
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span id={`${id}-${r}`} className="text-body font-emphasis text-fg">{ROLE[r].label}</span>
              <span id={`${id}-${r}-d`} className="text-caption text-fg-muted">{phone ? ROLE_STEP[r] : ROLE[r].desc}</span>
            </span>
            {!phone && <span className="flex h-5 shrink-0 items-center text-caption text-fg-muted tabular-nums">{i === 0 ? 'Dasar' : `+ ${ownPerms(r).length} izin`}</span>}
          </label>
        )
      })}
    </div>
  )
}
