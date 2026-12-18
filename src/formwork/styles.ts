// Tipe nada bersama dan indeks animasi masuk bertahap komponen Formwork.
import type { CSSProperties } from 'react'

export type Tone = 'success' | 'warning' | 'error' | 'neutral' | 'accent'

// Animasi masuk bertahap: style={enterDelay(i)} bersama kelas enter (@utility di app/globals.css), mati di reduced-motion.
export const enterDelay = (i: number) => ({ '--i': i }) as CSSProperties
