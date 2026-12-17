// Fixture: entri statis yang dipetakan 1:1 (token, pseudo, media, ternary, && , override terurut, shared t/fw/u/kit)
import type { ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { u } from '../../../src/styles/ui'
import { kit } from '../../../src/styles/kit'
import { cn } from '../../../src/ui/cn'

export function Static({ active, wide, children }: { active: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <div className={cn(!wide && 'flex p-4', 'flex-col gap-3 rounded-card bg-surface text-fg shadow-float text-caption', wide && 'grid grid-cols-2 p-4 phone:p-3 coarse:min-h-11')}>
      <button type="button" className={cn('flex items-center h-ctl px-3 transition-colors duration-fast ease-out cursor-pointer hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none disabled:opacity-70 disabled:cursor-not-allowed font-title', active ? 'text-accent bg-surface-accent' : 'text-fg')}>{children}</button>
      <span className={cn('flex items-center h-ctl px-3 transition-colors duration-fast ease-out cursor-pointer hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none disabled:opacity-70 disabled:cursor-not-allowed', !active && 'text-muted', active && 'text-accent bg-surface-accent')} />
      <p {...stylex.props(kit.hint, u.truncate)}>teks</p>
      <i className="bg-accent/30 border border-border" />
      <b className={cn('nm-material', 'text-fg')} />
      <em />
    </div>
  )
}
