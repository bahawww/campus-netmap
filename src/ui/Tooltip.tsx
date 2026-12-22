import type { ReactElement, ReactNode } from 'react'
import { Tooltip as RT } from '@base-ui/react/tooltip'
import { KbdToneContext } from './kbdTone'

// Provider per tooltip: primitif tidak butuh provider global di root.
// `content` (ReactNode) = isi utama; `text` tetap diterima untuk pemanggil src/ui yang ada.
// Token B (forms.html §tooltip): kotak tinta radius 8, teks 12/16 medium on-ink, tinggi 28, lebar maks 240, jarak 8 dari pemicu,
// muncul setelah 500 ms, tanpa panah dan tanpa bayangan. Isi panjang turun ke baris berikut. Kbd di dalamnya otomatis bernada onInk.
export function Tooltip({ text, content, children }: { text?: string; content?: ReactNode; children: ReactElement }) {
  return (
    <RT.Provider delay={500}>
      <RT.Root>
        <RT.Trigger render={children} />
        <RT.Portal>
          <RT.Positioner sideOffset={8} className="z-60">
            <RT.Popup className="flex min-h-7 max-w-60 items-center gap-2 rounded-inset bg-action px-3 py-1 text-caption font-emphasis text-on-action ui-origin-tooltip ui-tooltip-motion">
              <KbdToneContext.Provider value="onInk">{content ?? text}</KbdToneContext.Provider>
            </RT.Popup>
          </RT.Positioner>
        </RT.Portal>
      </RT.Root>
    </RT.Provider>
  )
}
