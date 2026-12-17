import type { ReactElement } from 'react'
import * as RT from '@radix-ui/react-tooltip'

// Provider per tooltip: primitif tidak butuh provider global di root.
export function Tooltip({ text, children }: { text: string; children: ReactElement }) {
  return (
    <RT.Provider delayDuration={400}>
      <RT.Root>
        <RT.Trigger asChild>{children}</RT.Trigger>
        <RT.Portal>
          <RT.Content sideOffset={6} className="z-60 rounded-ctl bg-ink px-2 py-1 text-caption text-on-ink">{text}</RT.Content>
        </RT.Portal>
      </RT.Root>
    </RT.Provider>
  )
}
