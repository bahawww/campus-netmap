import { Footprints, MoveHorizontal, Square, SquareX, type LucideIcon } from 'lucide-react'
import type { RoomProps } from '../../types'
import { MAP } from '../../mapPalette'

export const DEF = { building: MAP.light.bld.fill, floor: MAP.light.floor.fill, room: MAP.light.room.roomFill, corridor: MAP.light.room.corridorFill }
export const KINDS: [RoomProps['kind'], LucideIcon, string][] = [['room', Square, 'Ruang'], ['corridor', MoveHorizontal, 'Koridor'], ['void', SquareX, 'Void'], ['stair', Footprints, 'Tangga']]
