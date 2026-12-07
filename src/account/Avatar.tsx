import { Avatar as AstryxAvatar } from '@astryxdesign/core/Avatar'

// Inisial dan warna dari Astryx; seed tidak dipakai lagi karena warna per akun akan jadi dekorasi tambahan
export function Avatar({ name, size = 'md', className }: { name: string; seed?: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return (
    <span className={className}>
      <AstryxAvatar name={name} size={size} tooltip={false} />
    </span>
  )
}
