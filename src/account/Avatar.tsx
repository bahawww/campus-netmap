import * as stylex from '@stylexjs/stylex'
import { withClass } from '../styles/ui'
import { Avatar as AstryxAvatar } from '@astryxdesign/core/Avatar'

// Inisial dan warna dari Astryx; seed tidak dipakai lagi karena warna per akun akan jadi dekorasi tambahan
export function Avatar({ name, size = 'md', className, xstyle }: { name: string; seed?: string; size?: 'sm' | 'md' | 'lg'; className?: string; xstyle?: stylex.StyleXStyles }) {
  return (
    <span {...withClass(className, stylex.props(xstyle))}>
      <AstryxAvatar name={name} size={size} tooltip={false} />
    </span>
  )
}
