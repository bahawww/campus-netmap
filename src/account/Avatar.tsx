import * as stylex from '@stylexjs/stylex' // transisi Fase 4: hapus xstyle
import { withClass } from '../styles/ui'
import { Avatar as UiAvatar } from '../ui'

// Inisial dan warna dari src/ui; seed tidak dipakai lagi karena warna per akun akan jadi dekorasi tambahan
export function Avatar({ name, size = 'md', className, xstyle }: { name: string; seed?: string; size?: 'sm' | 'md' | 'lg'; className?: string; xstyle?: stylex.StyleXStyles /* transisi Fase 4: hapus xstyle */ }) {
  return (
    <span {...withClass(className, stylex.props(xstyle))}>
      <UiAvatar name={name} size={size} />
    </span>
  )
}
