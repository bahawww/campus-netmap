import { Avatar as UiAvatar, initials } from '../ui'
import { UserRound } from '../icons'

// Inisial dan warna dari src/ui; seed tidak dipakai lagi karena warna per akun akan jadi dekorasi tambahan.
// xl 56 (kop detail pengguna di ponsel, mockup pengguna-detail-m .av.s56): primitif src/ui berhenti di 48, jadi kelasnya disalin di sini.
export function Avatar({ name, size = 'md', className }: { name: string; seed?: string; size?: 'sm' | 'md' | 'lg' | 'xl'; className?: string }) {
  if (size === 'xl') {
    return (
      <span className={className}>
        <span role="img" aria-label={name} className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-subtle text-heading font-emphasis text-fg-muted">
          {initials(name) ? <span aria-hidden="true" className="select-none">{initials(name)}</span> : <UserRound aria-hidden="true" className="size-1/2 text-line-strong" />}
        </span>
      </span>
    )
  }
  return (
    <span className={className}>
      <UiAvatar name={name} size={size} />
    </span>
  )
}
