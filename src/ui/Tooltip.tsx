import type { ReactElement, ReactNode } from 'react'
import * as RT from '@radix-ui/react-tooltip'

// Provider per tooltip: primitif tidak butuh provider global di root.
// `content` (ReactNode) = nama Astryx; `text` tetap diterima untuk pemanggil src/ui yang ada.
export function Tooltip({ text, content, children }: { text?: string; content?: ReactNode; children: ReactElement }) {
  return (
    <RT.Provider delayDuration={400}>
      <RT.Root>
        <RT.Trigger asChild>{children}</RT.Trigger>
        <RT.Portal>
          <RT.Content sideOffset={6} className="z-60 rounded-ctl bg-ink px-2 py-1 text-caption text-on-ink">{content ?? text}</RT.Content>
        </RT.Portal>
      </RT.Root>
    </RT.Provider>
  )
}
