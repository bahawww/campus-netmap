// Kelas Tailwind bersama komponen Formwork (tombol, warna nada). Dipisah dari ui.tsx supaya file komponen hanya mengekspor komponen.
import { cx } from '../ui'

// ---- Tombol (Figma Components 2:43: Button/Solid, Button/Icon)
const BTN = 'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-ctl text-body font-title whitespace-nowrap transition-[background-color,border-color,color,transform] duration-(--motion-dur-fast) active:scale-[0.98] disabled:cursor-default disabled:opacity-50 pointer-coarse:min-h-11'
export const solidBtn = cx(BTN, 'h-8 bg-(--color-fg) px-3 text-(--color-bg) hover:opacity-90')
export const outlineBtn = cx(BTN, 'h-8 border border-(--color-border) bg-(--color-bg) px-3 text-(--color-fg) hover:bg-(--color-surface)')
export const smallBtn = cx(BTN, 'h-6 border border-(--color-border) bg-(--color-bg) px-2 text-caption text-(--color-fg) hover:bg-(--color-surface)')
export const iconBtn = 'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-ctl border border-(--color-border) bg-(--color-bg) text-(--color-fg) transition-colors duration-(--motion-dur-fast) hover:bg-(--color-surface) pointer-coarse:size-11'
export const linkCls = 'inline-flex cursor-pointer items-center gap-1 text-caption text-(--color-accent) hover:underline'

export type Tone = 'success' | 'warning' | 'error' | 'neutral' | 'accent'
export const TONE_BG: Record<Tone, string> = { success: 'bg-(--color-success)', warning: 'bg-(--color-warning)', error: 'bg-(--color-error)', neutral: 'bg-(--color-neutral)', accent: 'bg-(--color-accent)' }
export const TONE_TEXT: Record<Tone, string> = { success: 'text-(--color-success)', warning: 'text-(--color-warning)', error: 'text-(--color-error)', neutral: 'text-(--color-muted)', accent: 'text-(--color-accent)' }
export const TONE_SURFACE: Record<Tone, string> = { success: 'bg-(--color-surface-success)', warning: 'bg-(--color-surface-warning)', error: 'bg-(--color-surface-error)', neutral: 'bg-(--color-surface-2)', accent: 'bg-(--color-surface-accent)' }
