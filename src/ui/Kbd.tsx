import { cn } from './cn'

const mac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

// Cap tombol dan nama bacaan: mod = ⌘ di Apple, Ctrl di lainnya; Enter = ↵.
function cap(k: string): [glyph: string, name: string] {
  const l = k.toLowerCase()
  if (l === 'mod') return mac() ? ['⌘', 'Command'] : ['Ctrl', 'Control']
  if (l === 'shift') return mac() ? ['⇧', 'Shift'] : ['Shift', 'Shift']
  if (l === 'enter') return ['↵', 'Enter']
  if (l === 'esc') return ['Esc', 'Escape']
  if (k.length === 1) return [k.toUpperCase(), k.toUpperCase()]
  // Nama tombol lain berhuruf depan kapital: ctrl -> Ctrl, delete -> Delete
  const name = k[0].toUpperCase() + k.slice(1)
  return [name, name]
}

/** Pintasan, mis. `mod+k`, `Shift+Enter`, `j`. Cap 20, radius 4, garis tegas, teks 11 abu (token B). */
export function Kbd({ keys, className }: { keys: string; className?: string }) {
  const parts = keys.length > 1 && keys.includes('+') ? keys.split('+') : [keys]
  const caps = parts.map(cap)
  return (
    <span role="img" aria-label={caps.map((c) => c[1]).join(' + ')} className={cn('inline-flex items-center gap-1', className)}>
      {caps.map(([glyph], i) => (
        <kbd key={i} aria-hidden="true" className="flex h-5 min-w-5 items-center justify-center rounded-chip border border-border-emphasized bg-surface px-1 font-sans text-micro font-ctl text-text-tertiary">{glyph}</kbd>
      ))}
    </span>
  )
}
