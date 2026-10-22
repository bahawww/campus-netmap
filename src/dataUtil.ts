import { close, type Pt } from './geo'

export const newId = () => `r-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
export const poly = (pts: Pt[]) => ({ type: 'Polygon' as const, coordinates: [close(pts)] })
