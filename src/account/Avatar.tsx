import { Avatar as UiAvatar } from '../ui'

// Inisial dan warna dari src/ui; seed tidak dipakai lagi karena warna per akun akan jadi dekorasi tambahan
export function Avatar({ name, size = 'md', className }: { name: string; seed?: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return (
    <span className={className}>
      <UiAvatar name={name} size={size} />
    </span>
  )
}
