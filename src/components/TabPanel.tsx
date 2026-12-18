import type { ReactNode } from 'react'

// Isi tab untuk TabList (src/ui): panelId Tab harus sama dengan `${idPrefix}-panel-${id}`
export function TabPanel<T extends string>({
  id,
  value,
  idPrefix,
  className,
  children,
}: {
  id: T
  value: T | null
  idPrefix?: string
  className?: string
  children: ReactNode
}) {
  if (id !== value) return null
  return (
    <div role="tabpanel" id={idPrefix ? `${idPrefix}-panel-${id}` : undefined} className={className}>
      {children}
    </div>
  )
}
