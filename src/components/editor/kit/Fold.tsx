import { Suspense, useState, type ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { c } from '../../../styles/app.stylex'
import { t } from '../../../styles/ui'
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
        <div {...stylex.props(s.body)}>
          <Suspense fallback={<p {...stylex.props(s.wait, t.caption)}>Memuat…</p>}>{children}</Suspense>
        </div>
      )}
    </div>
  )
}

const s = stylex.create({
  body: { display: 'flex', flexDirection: 'column', gap: '0.375rem', paddingTop: '0.25rem', paddingBottom: '0.5rem', paddingLeft: '0.5rem' },
  wait: { display: 'flex', height: '2rem', alignItems: 'center', color: c.muted },
})
