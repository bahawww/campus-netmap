import { useContext } from 'react'
import { KbdToneContext } from './kbdTone'
import { cn } from './cn'

const mac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

// Cap tombol dan nama bacaan: mod = ⌘ di Apple, Ctrl di lainnya. Enter dan Esc ditulis sebagai kata (mockup: "Enter", "Esc").
function cap(k: string): [glyph: string, name: string] {
  const l = k.toLowerCase()
  if (l === 'mod') return mac() ? ['⌘', 'Command'] : ['Ctrl', 'Control']
  if (l === 'shift') return mac() ? ['⇧', 'Shift'] : ['Shift', 'Shift']
  if (l === 'enter') return ['Enter', 'Enter']
  if (l === 'esc') return ['Esc', 'Escape']
  if (k.length === 1) return [k.toUpperCase(), k.toUpperCase()]
  // Nama tombol lain berhuruf depan kapital: ctrl -> Ctrl, delete -> Delete
  const name = k[0].toUpperCase() + k.slice(1)
  return [name, name]
}

// Token B (forms.html §kbd, layout.html topbar "Ctrl K"): satu cap untuk seluruh kombinasi, tinggi 20, padding 4, radius 4,
// garis tegas, teks 11/16 medium abu. onInk: cap di dalam Tooltip tinta (tinggi 16, garis on-ink 25%, teks on-ink 70%).
const TONE = {
  default: 'h-5 min-w-5 border border-line-strong bg-surface text-fg-subtle',
  onInk: 'h-4 min-w-4 bg-transparent text-on-action/70 ring-1 ring-inset ring-on-action/25',
} as const

/** Nada bawaan Kbd di subpohon; Tooltip memasang 'onInk' supaya cap di dalamnya ikut latar tinta. */

/** Pintasan, mis. `mod+k` (cap "Ctrl K"), `Shift+Enter`, `j`. Satu cap per kombinasi; nama bacaan dipisah " + ". */
export function Kbd({ keys, tone: toneProp, className }: {
  keys: string
  /** onInk: cap di atas latar tinta. Bawaan dari KbdToneContext (onInk di dalam Tooltip, selain itu default). */
  tone?: keyof typeof TONE
  className?: string
}) {
  const ctxTone = useContext(KbdToneContext)
  const tone = toneProp ?? ctxTone
  const parts = keys.length > 1 && keys.includes('+') ? keys.split('+') : [keys]
  const caps = parts.map(cap)
  // Apple menulis simbol berdempet (⌘K); lainnya dipisah spasi (Ctrl K)
  const glyph = caps.map((c) => c[0]).join(mac() ? '' : ' ')
  return (
    <span role="img" aria-label={caps.map((c) => c[1]).join(' + ')} className={cn('inline-flex items-center', className)}>
      <kbd aria-hidden="true" className={cn('flex items-center justify-center rounded-badge px-1 font-sans text-caption font-emphasis whitespace-nowrap', TONE[tone])}>{glyph}</kbd>
    </span>
  )
}
