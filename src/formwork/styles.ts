// Kelas Tailwind bersama komponen Formwork (warna nada tetap satu sumber).
import type { CSSProperties } from 'react'

export type Tone = 'success' | 'warning' | 'error' | 'neutral' | 'accent'

// Animasi masuk bertahap: className={enterCls} style={enterDelay(i)} (utilitas `enter` di tokens.css, mati di reduced-motion).
export const enterCls = 'enter'
export const enterDelay = (i: number) => ({ '--i': i }) as CSSProperties
