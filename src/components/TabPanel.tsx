import type { ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { withClass } from '../styles/ui'

// Isi tab untuk Astryx TabList: panelId Tab harus sama dengan `${idPrefix}-panel-${id}`
export function TabPanel<T extends string>({
  id,
  value,
  idPrefix,
  className,
  xstyle,
  children,
}: {
  id: T
  value: T | null
  idPrefix?: string
  className?: string
  xstyle?: stylex.StyleXStyles
  children: ReactNode
}) {
  if (id !== value) return null
  return (
    <div role="tabpanel" id={idPrefix ? `${idPrefix}-panel-${id}` : undefined} {...withClass(className, stylex.props(xstyle))}>
      {children}
    </div>
  )
}
