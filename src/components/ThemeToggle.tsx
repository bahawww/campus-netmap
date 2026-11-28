import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme, type ThemeMode } from '../theme'

const ICON = { system: Monitor, light: Sun, dark: Moon } as const
const NAME: Record<ThemeMode, string> = { system: 'Sistem', light: 'Terang', dark: 'Gelap' }

// Satu tombol yang berputar: Sistem, Terang, Gelap. className menentukan ukuran dan warnanya mengikuti tempatnya.
export default function ThemeToggle({ className, iconClass = 'size-4' }: { className: string; iconClass?: string }) {
  const mode = useTheme((s) => s.mode)
  const cycle = useTheme((s) => s.cycle)
  const I = ICON[mode]
  return (
    <button type="button" className={className} onClick={cycle} title={`Tema: ${NAME[mode]} (klik untuk ganti)`} aria-label={`Tema: ${NAME[mode]}. Klik untuk ganti`}>
      <I aria-hidden="true" className={iconClass} />
    </button>
  )
}
