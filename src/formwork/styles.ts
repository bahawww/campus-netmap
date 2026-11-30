// Kelas Tailwind bersama komponen Formwork (tombol dibangun di atas primitif Button, warna nada tetap satu sumber).
import type { CSSProperties } from 'react'
import { buttonCls, iconButtonCls } from '../components/ui/buttonStyles'

export const solidBtn = buttonCls({ variant: 'primary', size: 'md' })
export const outlineBtn = buttonCls({ variant: 'secondary', size: 'md' })
export const smallBtn = buttonCls({ variant: 'secondary', size: 'sm' })
export const iconBtn = iconButtonCls({ variant: 'secondary', size: 'md' })
export const linkCls = 'inline-flex cursor-pointer items-center gap-1 rounded-chip text-caption text-(--color-accent) hover:underline focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2'

export type Tone = 'success' | 'warning' | 'error' | 'neutral' | 'accent'
export const TONE_BG: Record<Tone, string> = { success: 'bg-(--color-success)', warning: 'bg-(--color-warning)', error: 'bg-(--color-error)', neutral: 'bg-(--color-neutral)', accent: 'bg-(--color-accent)' }
export const TONE_TEXT: Record<Tone, string> = { success: 'text-(--color-success)', warning: 'text-(--color-warning)', error: 'text-(--color-error)', neutral: 'text-(--color-muted)', accent: 'text-(--color-accent)' }
export const TONE_SURFACE: Record<Tone, string> = { success: 'bg-(--color-surface-success)', warning: 'bg-(--color-surface-warning)', error: 'bg-(--color-surface-error)', neutral: 'bg-(--color-surface-2)', accent: 'bg-(--color-surface-accent)' }

// Animasi masuk bertahap: className={enterCls} style={enterDelay(i)} (utilitas `enter` di tokens.css, mati di reduced-motion).
export const enterCls = 'enter'
export const enterDelay = (i: number) => ({ '--i': i }) as CSSProperties
