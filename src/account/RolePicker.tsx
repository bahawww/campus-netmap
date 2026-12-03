import { ROLE, ROLES, type Role } from './roles'

// Pilihan peran sebagai kartu radio (name="role"): terbaca FormData dan form WebMCP seperti <select> sebelumnya.
export function RolePicker({ defaultValue, label }: { defaultValue: Role; label: string }) {
  return (
    <fieldset className="grid gap-2 sm:grid-cols-3">
      <legend className="sr-only">{label}</legend>
      {ROLES.map((r) => (
        <label
          key={r}
          className="flex cursor-pointer gap-3 rounded-ctl border border-(--color-border) bg-(--color-bg) p-3 transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:border-(--color-border-strong) has-checked:border-(--color-accent) has-checked:bg-(--color-surface-accent) has-focus-visible:outline-2 has-focus-visible:outline-(--color-accent) has-focus-visible:outline-offset-2 motion-reduce:transition-none"
        >
          <input type="radio" name="role" value={r} defaultChecked={r === defaultValue} className="mt-0.5 size-4 shrink-0 cursor-pointer accent-(--color-accent) focus-visible:outline-none" />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body font-title text-(--color-fg)">{ROLE[r].label}</span>
            <span className="text-caption text-(--color-muted)">{ROLE[r].desc}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
