import { Building2, Cable, DoorOpen, Footprints, Layers, Map, Route, Router, RotateCcw, Ruler, Server, Square, SquareDashed, Waypoints, Wifi, CircleHelp, Frame, type Icon } from '../../../icons'
import type { IconKey } from './model'

export const ICONS: Record<IconKey, Icon> = {
  room: Square, corridor: Route, void: SquareDashed, stair: Footprints, door: DoorOpen, link: Cable,
  router: Router, switch: Waypoints, ap: Wifi, server: Server, other: CircleHelp,
  route: Route, ruler: Ruler, building: Building2, dims: Frame, reset: RotateCcw, plan: Map, label: Layers,
}
