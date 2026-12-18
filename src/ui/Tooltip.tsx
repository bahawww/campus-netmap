import type { ReactElement, ReactNode } from 'react'
import * as RT from '@radix-ui/react-tooltip'

// Provider per tooltip: primitif tidak butuh provider global di root.
// `content` (ReactNode) = isi utama; `text` tetap diterima untuk pemanggil src/ui yang ada.
// Token B: kotak tinta radius 8, teks 12/16 medium on-ink, tinggi 28, lebar maks 240, jarak 8 dari pemicu, muncul setelah 500 ms,
// tanpa panah dan tanpa bayangan. Isi panjang turun ke baris berikut.
export function Tooltip({ text, content, children }: { text?: string; content?: ReactNode; children: ReactElement }) {
  return (
    <RT.Provider delayDuration={500}>
      <RT.Root>
        <RT.Trigger asChild>{children}</RT.Trigger>
        <RT.Portal>
          <RT.Content sideOffset={8} className="z-60 flex min-h-7 max-w-60 items-center gap-2 rounded-inset bg-ink px-3 py-1 text-hint font-ctl text-on-ink">{content ?? text}</RT.Content>
        </RT.Portal>
      </RT.Root>
    </RT.Provider>
  )
}
