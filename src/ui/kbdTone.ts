import { createContext } from 'react'

/** Rupa cap Kbd. Tooltip mengisi 'onInk' (cap di atas latar tinta); selain itu 'default'. */
export type KbdTone = 'default' | 'onInk'
export const KbdToneContext = createContext<KbdTone>('default')
