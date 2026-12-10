import { Suspense, useState, type ReactNode } from 'react'
import { type Icon } from '../../../icons'
import { ActionRow } from './ActionRow'

export interface FoldProps {
  icon: Icon
  label: string
  children: ReactNode
  /** keadaan awal bila tidak dikendalikan */
  defaultOpen?: boolean
  /** dikendalikan pemakai (mis. dibuka dari menu/palette) */
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

// Satu-satunya primitif lipat di Properti: baris aksi + chevron kanan, isi menjorok sama di semua bagian.
// Isi boleh React.lazy: Suspense di sini, fallback setinggi satu baris supaya tidak melompat.
export function Fold({ icon, label, children, defaultOpen = false, open, onOpenChange }: FoldProps) {
  const [own, setOwn] = useState(defaultOpen)
  const isOpen = open ?? own
  return (
    <div>
      <ActionRow icon={icon} label={label} expanded={isOpen} onClick={() => { setOwn(!isOpen); onOpenChange?.(!isOpen) }} />
      {isOpen && (
        <div className="flex flex-col gap-1.5 pt-1 pb-2 pl-2">
          <Suspense fallback={<p className="flex h-8 items-center text-caption text-(--color-muted)">Memuat…</p>}>{children}</Suspense>
        </div>
      )}
    </div>
  )
}
