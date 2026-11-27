import { Footprints, MoveHorizontal, Square, SquareX, type LucideIcon } from 'lucide-react'
import type { RoomProps } from '../../types'

export const DEF = { building: '#adb5bd', floor: '#ffec99', room: '#a5d8ff', corridor: '#f1f3f5' }
export const KINDS: [RoomProps['kind'], LucideIcon, string][] = [['room', Square, 'Ruang'], ['corridor', MoveHorizontal, 'Koridor'], ['void', SquareX, 'Void'], ['stair', Footprints, 'Tangga']]
