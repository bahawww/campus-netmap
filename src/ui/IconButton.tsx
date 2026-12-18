import type { ReactNode } from 'react'
import { Button, type ButtonProps } from './Button'

// `label` wajib: jadi aria-label dan tooltip (design-rules §2). Varian: ghost (bawaan bilah), secondary = garis, primary = tinta.
// `indicator`: titik 8 atau angka 16 di pojok (lonceng notifikasi); sebut jumlahnya di `label`.
export type IconButtonProps = Omit<ButtonProps, 'isIconOnly' | 'icon' | 'endContent' | 'as' | 'href'> & { icon: ReactNode }

export function IconButton(props: IconButtonProps) {
  return <Button {...props} isIconOnly />
}
