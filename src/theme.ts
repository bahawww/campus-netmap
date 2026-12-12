import { create } from 'zustand'
import { paletteCssVars } from './mapPalette'

for (const [k, v] of Object.entries(paletteCssVars())) document.documentElement.style?.setProperty(k, v)

// Tema: 'system' mengikuti OS. Pilihan disimpan di localStorage; skrip kecil di index.html memasang kelas .dark
// sebelum React jalan supaya tidak ada kedipan terang.
export type ThemeMode = 'system' | 'light' | 'dark'
const KEY = 'netmap-theme'
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
const stored = (): ThemeMode => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system' } catch { return 'system' } }
const resolve = (m: ThemeMode) => (m === 'system' ? !!mq?.matches : m === 'dark')

interface ThemeState { mode: ThemeMode; dark: boolean; setMode: (m: ThemeMode) => void; cycle: () => void }
export const useTheme = create<ThemeState>((set, get) => {
  const apply = (mode: ThemeMode) => {
    const dark = resolve(mode)
    document.documentElement.classList.toggle('dark', dark)
    set({ mode, dark })
  }
  mq?.addEventListener('change', () => { if (get().mode === 'system') apply('system') })
  const mode = stored()
  const dark = resolve(mode)
  document.documentElement.classList.toggle('dark', dark)
  return {
    mode, dark,
    setMode: (m) => { try { m === 'system' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, m) } catch { /* penyimpanan diblokir */ } apply(m) },
    cycle: () => get().setMode(get().mode === 'system' ? 'light' : get().mode === 'light' ? 'dark' : 'system'),
  }
})
