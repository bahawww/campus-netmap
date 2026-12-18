import type { ReactNode } from 'react'
import { Button, type ButtonProps } from './Button'

// `label` wajib: jadi aria-label dan tooltip (design-rules §2).
export type IconButtonProps = Omit<ButtonProps, 'isIconOnly' | 'icon' | 'endContent' | 'as' | 'href'> & { icon: ReactNode }

export function IconButton(props: IconButtonProps) {
  return <Button {...props} isIconOnly />
}
